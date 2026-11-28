-- Run after booking-system.sql to enable the upfront platform fee and shop approval flow.
alter table public.bookings
  add column if not exists platform_fee_paise integer not null default 0,
  add column if not exists platform_fee_status text not null default 'not_required',
  add column if not exists razorpay_payment_id text,
  add column if not exists razorpay_refund_id text;

alter table public.bookings
  drop constraint if exists bookings_platform_fee_paise_check,
  add constraint bookings_platform_fee_paise_check check (platform_fee_paise >= 0),
  drop constraint if exists bookings_platform_fee_status_check,
  add constraint bookings_platform_fee_status_check check (
    platform_fee_status in (
      'not_required',
      'pending',
      'paid',
      'failed',
      'refund_required',
      'refund_initiated',
      'refund_failed',
      'refunded'
    )
  );

do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname
      from pg_constraint
      where conrelid = 'public.bookings'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) like '%payment_method%'
        and pg_get_constraintdef(oid) like '%booking_status%'
  loop
    execute format('alter table public.bookings drop constraint %I', constraint_row.conname);
  end loop;
end;
$$;

alter table public.bookings
  drop constraint if exists bookings_booking_status_check,
  add constraint bookings_booking_status_check check (
    booking_status in (
      'pending_payment',
      'pending_approval',
      'confirmed',
      'cancelled',
      'completed',
      'expired',
      'payment_conflict'
    )
  );

create unique index if not exists bookings_razorpay_payment_id_uidx
  on public.bookings(razorpay_payment_id)
  where razorpay_payment_id is not null;

drop function if exists public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, text
);
drop function if exists public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, integer, text
);

create function public.reserve_groomx_booking(
  p_shop_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_services jsonb,
  p_total_price integer,
  p_platform_fee_paise integer,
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
  if p_payment_method <> 'pay_at_shop'
    or p_total_price < 1
    or p_platform_fee_paise <> p_total_price::bigint * 30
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
      and existing.booking_status in ('confirmed', 'pending_payment', 'pending_approval')
      and (
        existing.booking_status = 'confirmed'
        or existing.expires_at > now()
      )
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
    platform_fee_paise,
    platform_fee_status,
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
    'unpaid',
    p_platform_fee_paise,
    'pending',
    'pending_payment',
    now() + interval '20 minutes'
  )
  returning * into v_booking;

  return query
    select v_booking.id, v_booking.booking_status, v_booking.expires_at;
end;
$$;

revoke all on function public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, integer, text
) from public, anon, authenticated;
grant execute on function public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, integer, text
) to service_role;

drop function if exists public.confirm_groomx_booking_payment(uuid, text, timestamptz, boolean);
drop function if exists public.confirm_groomx_booking_payment(uuid, text, text, timestamptz, boolean);

create function public.confirm_groomx_booking_payment(
  p_booking_id uuid,
  p_payment_link_id text,
  p_payment_id text,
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

  if v_booking.platform_fee_paise > 0 and v_booking.payment_method = 'pay_at_shop' then
    if v_booking.platform_fee_status = 'paid'
      and v_booking.booking_status = 'pending_approval'
    then
      return 'approval_pending';
    end if;
    if v_booking.platform_fee_status = 'paid'
      and v_booking.booking_status = 'confirmed'
    then
      return 'confirmed';
    end if;
    if v_booking.platform_fee_status in ('refund_required', 'refund_initiated', 'refunded')
      and v_booking.booking_status in ('cancelled', 'expired', 'payment_conflict')
    then
      return 'refund_required';
    end if;

    if p_payment_matches is distinct from true
      or p_paid_at is null
      or p_payment_id is null
      or v_booking.expires_at is null
      or p_paid_at > v_booking.expires_at
      or v_booking.booking_status <> 'pending_payment'
      or v_booking.platform_fee_status not in ('pending', 'failed')
    then
      update public.bookings
        set booking_status = 'payment_conflict',
            platform_fee_status = 'refund_required',
            razorpay_payment_id = p_payment_id
        where id = v_booking.id;
      return 'refund_required';
    end if;

    update public.bookings
      set booking_status = 'pending_approval',
          platform_fee_status = 'paid',
          razorpay_payment_id = p_payment_id,
          paid_at = p_paid_at,
          expires_at = now() + interval '3 minutes'
      where id = v_booking.id;
    return 'approval_pending';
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
          payment_status = 'refund_required',
          razorpay_payment_id = p_payment_id
      where id = v_booking.id;
    return 'refund_required';
  end if;

  select count(*)
    into v_active_bookings
    from public.bookings as existing
    where existing.shop_id = v_booking.shop_id
      and existing.id <> v_booking.id
      and existing.booking_status in ('confirmed', 'pending_payment', 'pending_approval')
      and (existing.booking_status = 'confirmed' or existing.expires_at > now())
      and existing.starts_at < v_booking.ends_at
      and existing.ends_at > v_booking.starts_at;

  if v_active_bookings >= v_capacity then
    update public.bookings
      set booking_status = 'payment_conflict',
          payment_status = 'refund_required',
          razorpay_payment_id = p_payment_id
      where id = v_booking.id;
    return 'refund_required';
  end if;

  update public.bookings
    set booking_status = 'confirmed',
        payment_status = 'paid',
        razorpay_payment_id = p_payment_id,
        paid_at = p_paid_at
    where id = v_booking.id;
  return 'confirmed';
end;
$$;

revoke all on function public.confirm_groomx_booking_payment(
  uuid, text, text, timestamptz, boolean
) from public, anon, authenticated;
grant execute on function public.confirm_groomx_booking_payment(
  uuid, text, text, timestamptz, boolean
) to service_role;

drop function if exists public.respond_groomx_booking_approval(uuid, uuid, boolean);
create function public.respond_groomx_booking_approval(
  p_booking_id uuid,
  p_owner_id uuid,
  p_approve boolean
)
returns table (result text, razorpay_payment_id text, platform_fee_paise integer)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_booking public.bookings%rowtype;
begin
  select booking.*
    into v_booking
    from public.bookings as booking
    join public.partner_shops as shop on shop.id = booking.shop_id
    where booking.id = p_booking_id
      and shop.owner_id = p_owner_id
    for update of booking;

  if not found then
    raise exception 'BOOKING_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_booking.booking_status <> 'pending_approval'
    or v_booking.platform_fee_status <> 'paid'
  then
    raise exception 'BOOKING_NOT_PENDING' using errcode = 'P0001';
  end if;

  if v_booking.expires_at is null or v_booking.expires_at <= now() then
    update public.bookings
      set booking_status = 'expired',
          platform_fee_status = 'refund_required'
      where id = v_booking.id;
    return query
      select 'expired', v_booking.razorpay_payment_id, v_booking.platform_fee_paise;
    return;
  end if;

  if p_approve then
    update public.bookings
      set booking_status = 'confirmed',
          expires_at = null
      where id = v_booking.id;
    return query
      select 'approved', v_booking.razorpay_payment_id, v_booking.platform_fee_paise;
  else
    update public.bookings
      set booking_status = 'cancelled',
          platform_fee_status = 'refund_required'
      where id = v_booking.id;
    return query
      select 'declined', v_booking.razorpay_payment_id, v_booking.platform_fee_paise;
  end if;
end;
$$;

revoke all on function public.respond_groomx_booking_approval(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.respond_groomx_booking_approval(uuid, uuid, boolean)
  to service_role;

drop function if exists public.complete_groomx_platform_fee_refund(text, text, boolean);
create function public.complete_groomx_platform_fee_refund(
  p_payment_id text,
  p_refund_id text,
  p_succeeded boolean
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_booking public.bookings%rowtype;
begin
  select *
    into v_booking
    from public.bookings
    where razorpay_payment_id = p_payment_id
      and platform_fee_paise > 0
    for update;

  if not found then
    return 'ignored';
  end if;
  if v_booking.platform_fee_status = 'refunded' then
    return 'ignored';
  end if;
  if v_booking.razorpay_refund_id is not null
    and v_booking.razorpay_refund_id <> p_refund_id
  then
    return 'ignored';
  end if;
  if v_booking.platform_fee_status not in ('refund_required', 'refund_initiated', 'refund_failed', 'refunded') then
    return 'ignored';
  end if;

  update public.bookings
    set platform_fee_status = case when p_succeeded then 'refunded' else 'refund_failed' end,
        razorpay_refund_id = p_refund_id
    where id = v_booking.id;
  return 'updated';
end;
$$;

revoke all on function public.complete_groomx_platform_fee_refund(text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.complete_groomx_platform_fee_refund(text, text, boolean)
  to service_role;
