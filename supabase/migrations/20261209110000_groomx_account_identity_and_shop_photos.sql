begin;

alter table public.partner_accounts
  add column if not exists is_verified boolean not null default false;

update public.partner_accounts
set is_verified = false
where is_verified is null;

alter table public.partner_accounts
  alter column is_verified set default false,
  alter column is_verified set not null;

alter table public.partner_shops
  add column if not exists photo_urls text[] not null default array[]::text[],
  add column if not exists submission_key text;

create unique index if not exists partner_shops_owner_submission_key_unique
  on public.partner_shops(owner_id, submission_key)
  where submission_key is not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'partner_shops_photo_urls_limit'
      and conrelid = 'public.partner_shops'::regclass
  ) then
    alter table public.partner_shops
      add constraint partner_shops_photo_urls_limit
      check (cardinality(photo_urls) <= 4);
  end if;
end;
$$;

create or replace function public.groomx_normalize_email(_email text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select regexp_replace(lower(btrim(coalesce(_email, ''))), '[[:space:]]+', '', 'g')
$$;

create or replace function public.groomx_normalize_phone(_phone text)
returns text
language plpgsql
immutable
parallel safe
set search_path = pg_catalog
as $$
declare
  digits text := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g');
begin
  if length(digits) = 14 and left(digits, 4) = '0091' then
    return substr(digits, 5);
  end if;
  if length(digits) = 12 and left(digits, 2) = '91' then
    return substr(digits, 3);
  end if;
  if length(digits) = 11 and left(digits, 1) = '0' then
    return substr(digits, 2);
  end if;
  return digits;
end;
$$;

create or replace function public.enforce_unique_groomx_account_identity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_email text := public.groomx_normalize_email(new.email);
  v_phone text := public.groomx_normalize_phone(new.phone);
  v_lock_key text;
begin
  for v_lock_key in
    select lock_key
    from unnest(array[
      case when v_email <> '' then 'email:' || v_email end,
      case when v_phone <> '' then 'phone:' || v_phone end
    ]) as lock_keys(lock_key)
    where lock_key is not null
    order by lock_key
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_lock_key, 0)
    );
  end loop;

  if exists (
    select 1
    from auth.users a
    where a.id is distinct from new.supabase_auth_user_id
      and (
        (v_email <> '' and public.groomx_normalize_email(a.email) = v_email)
        or (v_phone <> '' and public.groomx_normalize_phone(a.phone) = v_phone)
      )
  ) then
    raise exception 'This email address or phone number is already associated with a Supabase Auth account.'
      using errcode = '23505', constraint = 'groomx_account_identity_unique';
  end if;

  if exists (
    select 1 from public.users u
    where v_email <> '' and public.groomx_normalize_email(u.email) = v_email
      and not (tg_table_name = 'users' and u.id = new.id)
  ) or exists (
    select 1 from public.partner_accounts p
    where v_email <> '' and public.groomx_normalize_email(p.email) = v_email
      and not (tg_table_name = 'partner_accounts' and p.id = new.id)
  ) then
    raise exception 'This email address is already associated with a GroomX account.'
      using errcode = '23505', constraint = 'groomx_account_identity_unique';
  end if;

  if exists (
    select 1 from public.users u
    where v_phone <> '' and public.groomx_normalize_phone(u.phone) = v_phone
      and not (tg_table_name = 'users' and u.id = new.id)
  ) or exists (
    select 1 from public.partner_accounts p
    where v_phone <> '' and public.groomx_normalize_phone(p.phone) = v_phone
      and not (tg_table_name = 'partner_accounts' and p.id = new.id)
  ) then
    raise exception 'This phone number is already associated with a GroomX account.'
      using errcode = '23505', constraint = 'groomx_account_identity_unique';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_unique_groomx_account_identity() from public, anon, authenticated;

drop trigger if exists users_enforce_unique_groomx_identity on public.users;
create trigger users_enforce_unique_groomx_identity
  before insert or update of email, phone on public.users
  for each row
  execute function public.enforce_unique_groomx_account_identity();

drop trigger if exists partner_accounts_enforce_unique_groomx_identity on public.partner_accounts;
create trigger partner_accounts_enforce_unique_groomx_identity
  before insert or update of email, phone on public.partner_accounts
  for each row
  execute function public.enforce_unique_groomx_account_identity();

do $$
begin
  update storage.buckets
  set public = true,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
  where id = 'shop-photos';

  if not found then
    raise exception 'The existing shop-photos Storage bucket was not found.';
  end if;
end;
$$;

create or replace function public.can_manage_partner_shop_photo(
  _name text,
  _require_capacity boolean default false
)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  v_owner_id uuid;
  v_shop_id uuid;
  v_owner_folder text;
  v_shop_folder text;
  v_count integer;
begin
  if _name !~ '^partner-[0-9a-f-]{36}/shop-[0-9a-f-]{36}/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$' then
    return false;
  end if;

  v_owner_folder := (storage.foldername(_name))[1];
  v_shop_folder := (storage.foldername(_name))[2];

  select p.id, s.id
  into v_owner_id, v_shop_id
  from public.partner_accounts p
  join public.partner_shops s on s.owner_id = p.id
  where p.supabase_auth_user_id = (select auth.uid())
    and 'partner-' || p.id::text = v_owner_folder
    and 'shop-' || s.id::text = v_shop_folder;

  if v_shop_id is null then
    return false;
  end if;

  if _require_capacity then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('shop-photo-capacity:' || v_shop_id::text, 0)
    );
    select count(*)::integer
    into v_count
    from storage.objects
    where bucket_id = 'shop-photos'
      and name like v_owner_folder || '/' || v_shop_folder || '/%';
    return v_count < 4;
  end if;

  return true;
end;
$function$;

revoke all on function public.can_manage_partner_shop_photo(text, boolean) from public, anon;
grant execute on function public.can_manage_partner_shop_photo(text, boolean) to authenticated;

drop policy if exists "Partners upload own shop photos" on storage.objects;
create policy "Partners upload own shop photos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'shop-photos'
    and (select public.can_manage_partner_shop_photo(name, true))
  );

drop policy if exists "Partners update own shop photos" on storage.objects;
create policy "Partners update own shop photos"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'shop-photos'
    and (select public.can_manage_partner_shop_photo(name, false))
  )
  with check (
    bucket_id = 'shop-photos'
    and (select public.can_manage_partner_shop_photo(name, false))
  );

drop policy if exists "Partners delete own shop photos" on storage.objects;
create policy "Partners delete own shop photos"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'shop-photos'
    and (select public.can_manage_partner_shop_photo(name))
  );

drop policy if exists "Public read shop photos" on storage.objects;
create policy "Public read shop photos"
  on storage.objects
  for select
  to public
  using (bucket_id = 'shop-photos');

alter table public.partner_accounts enable row level security;
alter table public.partner_shops enable row level security;

create or replace function public.prevent_partner_verification_client_updates()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if tg_table_name = 'partner_accounts'
    and new.is_verified is distinct from old.is_verified
    and v_role <> 'service_role' then
    raise exception 'Partner account verification must be changed by the trusted admin service.'
      using errcode = '42501';
  end if;
  if tg_table_name = 'partner_shops'
    and new.verification_status is distinct from old.verification_status
    and v_role <> 'service_role' then
    raise exception 'Shop verification must be changed by the trusted admin service.'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

revoke all on function public.prevent_partner_verification_client_updates() from public, anon, authenticated;

drop trigger if exists partner_accounts_prevent_verification_client_updates on public.partner_accounts;
create trigger partner_accounts_prevent_verification_client_updates
  before update of is_verified on public.partner_accounts
  for each row
  execute function public.prevent_partner_verification_client_updates();

drop trigger if exists partner_shops_prevent_verification_client_updates on public.partner_shops;
create trigger partner_shops_prevent_verification_client_updates
  before update of verification_status on public.partner_shops
  for each row
  execute function public.prevent_partner_verification_client_updates();

drop policy if exists "Partners read own partner account" on public.partner_accounts;
create policy "Partners read own partner account"
  on public.partner_accounts
  for select
  to authenticated
  using (supabase_auth_user_id = (select auth.uid()));

drop policy if exists "Partners update own partner profile" on public.partner_accounts;
create policy "Partners update own partner profile"
  on public.partner_accounts
  for update
  to authenticated
  using (supabase_auth_user_id = (select auth.uid()))
  with check (supabase_auth_user_id = (select auth.uid()));

drop policy if exists "Partners read own shops" on public.partner_shops;
create policy "Partners read own shops"
  on public.partner_shops
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.partner_accounts p
      where p.id = partner_shops.owner_id
        and p.supabase_auth_user_id = (select auth.uid())
    )
  );

drop policy if exists "Partners create own shops" on public.partner_shops;
create policy "Partners create own shops"
  on public.partner_shops
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.partner_accounts p
      where p.id = partner_shops.owner_id
        and p.supabase_auth_user_id = (select auth.uid())
    )
  );

drop policy if exists "Partners update own shops" on public.partner_shops;
create policy "Partners update own shops"
  on public.partner_shops
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.partner_accounts p
      where p.id = partner_shops.owner_id
        and p.supabase_auth_user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.partner_accounts p
      where p.id = partner_shops.owner_id
        and p.supabase_auth_user_id = (select auth.uid())
    )
  );

drop policy if exists "Public read verified shops" on public.partner_shops;
create policy "Public read verified shops"
  on public.partner_shops
  for select
  to anon, authenticated
  using (verification_status = 'verified');

commit;
