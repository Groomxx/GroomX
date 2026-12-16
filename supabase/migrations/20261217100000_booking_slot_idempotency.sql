alter table public.bookings
  add column if not exists idempotency_key text;

create unique index if not exists bookings_customer_idempotency_key_uidx
  on public.bookings (customer_id, idempotency_key)
  where idempotency_key is not null;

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
  p_payment_method text,
  p_idempotency_key text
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
    or p_idempotency_key is null
    or length(trim(p_idempotency_key)) = 0
    or length(p_idempotency_key) > 128
  then
    raise exception 'INVALID_BOOKING' using errcode = '22023';
  end if;

  select *
    into v_booking
    from public.bookings
    where customer_id = p_customer_id
      and idempotency_key = p_idempotency_key
    for update;

  if found then
    if v_booking.shop_id <> p_shop_id
      or v_booking.starts_at <> p_starts_at
      or v_booking.ends_at <> p_ends_at
      or v_booking.services <> p_services
      or v_booking.total_price <> p_total_price
    then
      raise exception 'IDEMPOTENCY_KEY_REUSED' using errcode = '22023';
    end if;
    return query
      select v_booking.id, v_booking.booking_status, v_booking.expires_at;
    return;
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

  select *
    into v_booking
    from public.bookings
    where customer_id = p_customer_id
      and idempotency_key = p_idempotency_key
    for update;

  if found then
    if v_booking.shop_id <> p_shop_id
      or v_booking.starts_at <> p_starts_at
      or v_booking.ends_at <> p_ends_at
      or v_booking.services <> p_services
      or v_booking.total_price <> p_total_price
    then
      raise exception 'IDEMPOTENCY_KEY_REUSED' using errcode = '22023';
    end if;
    return query
      select v_booking.id, v_booking.booking_status, v_booking.expires_at;
    return;
  end if;

  select count(*)
    into v_active_bookings
    from public.bookings as existing
    where existing.shop_id = p_shop_id
      and existing.starts_at = p_starts_at
      and existing.booking_status in ('confirmed', 'pending_payment', 'pending_approval')
      and (
        existing.booking_status = 'confirmed'
        or existing.expires_at > now()
      );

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
    expires_at,
    idempotency_key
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
    now() + interval '20 minutes',
    p_idempotency_key
  )
  on conflict (customer_id, idempotency_key) where idempotency_key is not null
  do nothing
  returning * into v_booking;

  if not found then
    select *
      into v_booking
      from public.bookings
      where customer_id = p_customer_id
        and idempotency_key = p_idempotency_key
      for update;

    if not found
      or v_booking.shop_id <> p_shop_id
      or v_booking.starts_at <> p_starts_at
      or v_booking.ends_at <> p_ends_at
      or v_booking.services <> p_services
      or v_booking.total_price <> p_total_price
    then
      raise exception 'IDEMPOTENCY_KEY_REUSED' using errcode = '22023';
    end if;
  end if;

  return query
    select v_booking.id, v_booking.booking_status, v_booking.expires_at;
end;
$$;

revoke all on function public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, integer, text, text
) from public, anon, authenticated;
grant execute on function public.reserve_groomx_booking(
  uuid, uuid, text, text, text, timestamptz, timestamptz, jsonb, integer, integer, text, text
) to service_role;

create or replace function public.confirm_groomx_booking_payment(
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
            razorpay_payment_id = p_payment_id,
            paid_at = p_paid_at
        where id = v_booking.id;
      return 'refund_required';
    end if;

    select booking_capacity
      into v_capacity
      from public.partner_shops
      where id = v_booking.shop_id
      for update;

    if not found then
      update public.bookings
        set booking_status = 'payment_conflict',
            platform_fee_status = 'refund_required',
            razorpay_payment_id = p_payment_id,
            paid_at = p_paid_at
        where id = v_booking.id;
      return 'refund_required';
    end if;

    select count(*)
      into v_active_bookings
      from public.bookings as existing
      where existing.shop_id = v_booking.shop_id
        and existing.id <> v_booking.id
        and existing.starts_at = v_booking.starts_at
        and existing.booking_status in ('confirmed', 'pending_payment', 'pending_approval')
        and (existing.booking_status = 'confirmed' or existing.expires_at > now());

    if v_active_bookings >= v_capacity then
      update public.bookings
        set booking_status = 'payment_conflict',
            platform_fee_status = 'refund_required',
            razorpay_payment_id = p_payment_id,
            paid_at = p_paid_at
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
      and existing.starts_at = v_booking.starts_at
      and existing.booking_status in ('confirmed', 'pending_payment', 'pending_approval')
      and (existing.booking_status = 'confirmed' or existing.expires_at > now());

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
