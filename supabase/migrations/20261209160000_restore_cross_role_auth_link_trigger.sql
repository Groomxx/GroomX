begin;

create or replace function public.prevent_duplicate_groomx_google_auth_user()
returns trigger
language plpgsql
security definer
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
  elsif tg_table_name = 'partner_accounts' then
    if exists (
      select 1
      from public.users
      where supabase_auth_user_id = new.supabase_auth_user_id
    ) then
      raise exception 'Supabase Auth user is already linked to a customer profile'
        using errcode = '23505', constraint = 'groomx_google_auth_user_role_unique';
    end if;
  else
    raise exception 'Unsupported table for GroomX Auth link trigger: %', tg_table_name;
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_duplicate_groomx_google_auth_user()
  from public, anon, authenticated;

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
