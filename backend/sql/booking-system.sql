-- Run after partner-marketplace.sql, partner-shop-details.sql, and users-signup.sql.
alter table public.partner_shops
  add column if not exists booking_capacity integer not null default 1
    check (booking_capacity between 1 and 50);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.partner_shops(id) on delete restrict,
  customer_id uuid not null references public.users(id) on delete restrict,
  customer_name text not null,
  customer_phone text not null,
  customer_email text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  services jsonb not null check (jsonb_typeof(services) = 'array'),
  total_price integer not null check (total_price >= 0),
  payment_method text not null check (payment_method in ('pay_at_shop', 'razorpay')),
  payment_status text not null check (
    payment_status in ('unpaid', 'pending', 'paid', 'failed', 'refund_required', 'refunded')
  ),
  booking_status text not null check (
    booking_status in ('pending_payment', 'confirmed', 'cancelled', 'completed', 'expired', 'payment_conflict')
  ),
  expires_at timestamptz,
  razorpay_payment_link_id text unique,
  payment_url text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (
    (payment_method = 'pay_at_shop' and booking_status in ('confirmed', 'cancelled', 'completed') and payment_status in ('unpaid', 'paid'))
    or (payment_method = 'razorpay' and booking_status = 'pending_payment' and payment_status = 'pending')
    or (payment_method = 'razorpay' and booking_status in ('confirmed', 'cancelled', 'completed', 'expired', 'payment_conflict') and payment_status in ('paid', 'failed', 'refund_required', 'refunded', 'pending'))
  )
);

create index if not exists bookings_shop_time_idx
  on public.bookings(shop_id, starts_at, ends_at);

create index if not exists bookings_customer_time_idx
  on public.bookings(customer_id, starts_at desc);

create index if not exists bookings_capacity_check_idx
  on public.bookings(shop_id, booking_status, expires_at, starts_at, ends_at);

alter table public.bookings enable row level security;
revoke all on table public.bookings from anon, authenticated;
grant all on table public.bookings to service_role;

create or replace function public.reserve_groomx_booking(
  p_shop_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_services jsonb,
  p_total_price integer,
  p_payment_method text
)
returns table (booking_id uuid, booking_status text, payment_expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_capacity integer;
  v_active_bookings integer;
  v_booking public.bookings%rowtype;
begin
  if p_payment_method not in ('pay_at_shop', 'razorpay')
    or p_total_price < 0
    or p_ends_at <= p_starts_at
    or p_starts_at <= now()
  then
    raise exception 'INVALID_BOOKING' using errcode = '22023';
  end if;

  select booking_capacity
    into v_capacity
    from public.partner_shops
    where id = p_shop_id
      and verification_status = 'verified'
    for update;

  if not found then
    raise exception 'SHOP_UNAVAILABLE' using errcode = 'P0002';
  end if;

  select count(*)
    into v_active_bookings
    from public.bookings as existing
    where existing.shop_id = p_shop_id
      and existing.booking_status in ('confirmed', 'pending_payment')
      and (existing.booking_status <> 'pending_payment' or existing.expires_at > now())
      and existing.starts_at < p_ends_at
      and existing.ends_at > p_starts_at;

  if v_active_bookings >= v_capacity then
    raise exception 'SLOT_UNAVAILABLE' using errcode = 'P0001';
  end if;

  insert into public.bookings (
    shop_id,
    customer_id,
    customer_name,
    customer_phone,
    customer_email,
    starts_at,
    ends_at,
    services,
    total_price,
    payment_method,
    payment_status,
    booking_status,
    expires_at
  ) values (
    p_shop_id,
    p_customer_id,
    p_customer_name,
    p_customer_phone,
    p_customer_email,
    p_starts_at,
    p_ends_at,
    p_services,
    p_total_price,
    p_payment_method,
    case when p_payment_method = 'pay_at_shop' then 'unpaid' else 'pending' end,
    case when p_payment_method = 'pay_at_shop' then 'confirmed' else 'pending_payment' end,
    case when p_payment_method = 'pay_at_shop' then null else now() + interval '20 minutes' end
  )
  returning * into v_booking;

  return query
    select v_booking.id, v_booking.booking_status, v_booking.expires_at;
end;
$$;

revoke all on function public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, text
) from public, anon, authenticated;
grant execute on function public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, text
) to service_role;

create or replace function public.confirm_groomx_booking_payment(
  p_booking_id uuid,
  p_payment_link_id text,
  p_paid_at timestamptz,
  p_payment_matches boolean
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_booking public.bookings%rowtype;
  v_capacity integer;
  v_active_bookings integer;
begin
  select *
    into v_booking
    from public.bookings
    where id = p_booking_id
      and razorpay_payment_link_id = p_payment_link_id
    for update;

  if not found then
    raise exception 'BOOKING_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_booking.booking_status = 'confirmed' and v_booking.payment_status = 'paid' then
    return 'confirmed';
  end if;
  if v_booking.booking_status = 'payment_conflict' and v_booking.payment_status = 'refund_required' then
    return 'refund_required';
  end if;

  select booking_capacity
    into v_capacity
    from public.partner_shops
    where id = v_booking.shop_id
    for update;

  if not found then
    raise exception 'SHOP_UNAVAILABLE' using errcode = 'P0002';
  end if;

  if p_payment_matches is distinct from true
    or p_paid_at is null
    or v_booking.expires_at is null
    or p_paid_at > v_booking.expires_at
    or v_booking.booking_status not in ('pending_payment', 'expired')
  then
    update public.bookings
      set booking_status = 'payment_conflict',
          payment_status = 'refund_required'
      where id = v_booking.id;
    return 'refund_required';
  end if;

  select count(*)
    into v_active_bookings
    from public.bookings as existing
    where existing.shop_id = v_booking.shop_id
      and existing.id <> v_booking.id
      and existing.booking_status in ('confirmed', 'pending_payment')
      and (existing.booking_status <> 'pending_payment' or existing.expires_at > now())
      and existing.starts_at < v_booking.ends_at
      and existing.ends_at > v_booking.starts_at;

  if v_active_bookings >= v_capacity then
    update public.bookings
      set booking_status = 'payment_conflict',
          payment_status = 'refund_required'
      where id = v_booking.id;
    return 'refund_required';
  end if;

  update public.bookings
    set booking_status = 'confirmed',
        payment_status = 'paid'
    where id = v_booking.id;
  return 'confirmed';
end;
$$;

revoke all on function public.confirm_groomx_booking_payment(
  uuid, text, timestamptz, boolean
) from public, anon, authenticated;
grant execute on function public.confirm_groomx_booking_payment(
  uuid, text, timestamptz, boolean
) to service_role;
