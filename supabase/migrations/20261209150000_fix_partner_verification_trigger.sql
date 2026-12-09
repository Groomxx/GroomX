begin;

create or replace function public.prevent_partner_verification_client_updates()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if tg_table_name = 'partner_accounts' then
    if new.is_verified is distinct from old.is_verified
      and v_role <> 'service_role' then
      raise exception 'Partner account verification must be changed by the trusted admin service.'
        using errcode = '42501';
    end if;
  elsif tg_table_name = 'partner_shops' then
    if new.verification_status is distinct from old.verification_status
      and v_role <> 'service_role' then
      raise exception 'Shop verification must be changed by the trusted admin service.'
        using errcode = '42501';
    end if;
  else
    raise exception 'Unsupported table for Partner verification trigger: %', tg_table_name;
  end if;

  return new;
end;
$function$;

revoke all on function public.prevent_partner_verification_client_updates()
  from public, anon, authenticated;

commit;
