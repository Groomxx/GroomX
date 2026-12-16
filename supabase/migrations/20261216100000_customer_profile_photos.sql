begin;

alter table public.users
  add column if not exists profile_photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-avatars',
  'customer-avatars',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'customer-avatars'
      and public = false
      and file_size_limit = 5242880
      and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
  ) then
    raise exception 'The customer-avatars bucket exists with unexpected settings; inspect it before continuing.';
  end if;
end;
$$;

create or replace function public.can_manage_customer_avatar(_name text)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  v_customer_id uuid;
  v_customer_folder text;
begin
  if _name !~* '^customer-[0-9a-f-]{36}/avatar-[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$' then
    return false;
  end if;

  v_customer_folder := (storage.foldername(_name))[1];

  select u.id
  into v_customer_id
  from public.users u
  where u.supabase_auth_user_id = (select auth.uid())
    and 'customer-' || u.id::text = v_customer_folder;

  return v_customer_id is not null;
end;
$function$;

revoke all on function public.can_manage_customer_avatar(text) from public, anon;
grant execute on function public.can_manage_customer_avatar(text) to authenticated;

drop policy if exists "Customers upload own profile photos" on storage.objects;
create policy "Customers upload own profile photos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'customer-avatars'
    and (select public.can_manage_customer_avatar(name))
  );

drop policy if exists "Customers read own profile photos" on storage.objects;
create policy "Customers read own profile photos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'customer-avatars'
    and (select public.can_manage_customer_avatar(name))
  );

drop policy if exists "Customers delete own profile photos" on storage.objects;
create policy "Customers delete own profile photos"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'customer-avatars'
    and (select public.can_manage_customer_avatar(name))
  );

commit;
