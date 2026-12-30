alter table public.bookings
  add column if not exists ends_at timestamptz;

create or replace function public.enforce_groomx_booking_capacity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_capacity integer;
  v_active_bookings integer;
begin
  if new.booking_status not in (
    'confirmed',
    'pending_payment',
    'pending_approval',
    'checked_in'
  ) then
    return new;
  end if;

  if new.starts_at is null or new.ends_at is null or new.ends_at <= new.starts_at then
    raise exception 'INVALID_BOOKING_INTERVAL' using errcode = '22023';
  end if;

  select booking_capacity
    into v_capacity
    from public.partner_shops
    where id = new.shop_id
      and verification_status = 'verified'
    for update;

  if not found then
    raise exception 'SHOP_UNAVAILABLE' using errcode = 'P0002';
  end if;

  select count(*)
    into v_active_bookings
    from public.bookings as existing
   where existing.shop_id = new.shop_id
     and existing.id is distinct from new.id
     and existing.booking_status in (
       'confirmed',
       'pending_payment',
       'pending_approval',
       'checked_in'
     )
     and (
       existing.booking_status = 'confirmed'
       or existing.booking_status = 'checked_in'
       or existing.expires_at is null
       or existing.expires_at > now()
     )
     and existing.starts_at < new.ends_at
     and existing.ends_at > new.starts_at;

  if v_active_bookings >= v_capacity then
    raise exception 'SLOT_UNAVAILABLE' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_groomx_booking_capacity on public.bookings;

create trigger enforce_groomx_booking_capacity
  before insert or update of shop_id, starts_at, ends_at, booking_status, expires_at
  on public.bookings
  for each row
  execute function public.enforce_groomx_booking_capacity();

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'bookings'
  ) then
    alter publication supabase_realtime add table public.bookings;
  end if;
end;
$$;
