begin;

alter table public.users
  add column if not exists supabase_auth_user_id uuid,
  add column if not exists google_linked_at timestamptz;

alter table public.partner_accounts
  add column if not exists supabase_auth_user_id uuid,
  add column if not exists google_linked_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'users_supabase_auth_user_id_fkey'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_supabase_auth_user_id_fkey
      foreign key (supabase_auth_user_id)
      references auth.users(id)
      on delete set null;
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'partner_accounts_supabase_auth_user_id_fkey'
      and conrelid = 'public.partner_accounts'::regclass
  ) then
    alter table public.partner_accounts
      add constraint partner_accounts_supabase_auth_user_id_fkey
      foreign key (supabase_auth_user_id)
      references auth.users(id)
      on delete set null;
  end if;
end;
$$;

create unique index if not exists users_supabase_auth_user_id_unique
  on public.users(supabase_auth_user_id)
  where supabase_auth_user_id is not null;

create unique index if not exists partner_accounts_supabase_auth_user_id_unique
  on public.partner_accounts(supabase_auth_user_id)
  where supabase_auth_user_id is not null;

create or replace function public.prevent_duplicate_groomx_google_auth_user()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.supabase_auth_user_id is null then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.supabase_auth_user_id::text, 0)
  );

  if tg_table_name = 'users' then
    if exists (
      select 1
      from public.partner_accounts
      where supabase_auth_user_id = new.supabase_auth_user_id
    ) then
      raise exception 'Supabase Auth user is already linked to a partner profile'
        using errcode = '23505', constraint = 'groomx_google_auth_user_role_unique';
    end if;
  elsif exists (
    select 1
    from public.users
    where supabase_auth_user_id = new.supabase_auth_user_id
  ) then
    raise exception 'Supabase Auth user is already linked to a customer profile'
      using errcode = '23505', constraint = 'groomx_google_auth_user_role_unique';
  end if;

  return new;
end;
$$;

drop trigger if exists users_prevent_duplicate_google_auth_user on public.users;
create trigger users_prevent_duplicate_google_auth_user
  before insert or update of supabase_auth_user_id on public.users
  for each row
  execute function public.prevent_duplicate_groomx_google_auth_user();

drop trigger if exists partner_accounts_prevent_duplicate_google_auth_user on public.partner_accounts;
create trigger partner_accounts_prevent_duplicate_google_auth_user
  before insert or update of supabase_auth_user_id on public.partner_accounts
  for each row
  execute function public.prevent_duplicate_groomx_google_auth_user();

commit;
