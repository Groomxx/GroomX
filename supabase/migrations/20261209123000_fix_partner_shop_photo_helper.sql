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

  select s.id
  into v_shop_id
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
