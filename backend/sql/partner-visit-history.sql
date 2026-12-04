-- Run after booking-platform-approval.sql and account-role-separation.sql.
alter table public.bookings
  add column if not exists actual_arrival_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists marked_no_show_at timestamptz,
  add column if not exists marked_no_show_by uuid references public.partner_accounts(id);

create index if not exists bookings_visit_history_idx
  on public.bookings(shop_id, starts_at desc, booking_status);

alter table public.bookings
  drop constraint if exists bookings_booking_status_check,
  add constraint bookings_booking_status_check check (
    booking_status in (
      'pending_payment',
      'pending_approval',
      'confirmed',
      'checked_in',
      'cancelled',
      'completed',
      'no_show',
      'expired',
      'payment_conflict'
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
  add constraint bookings_visit_payment_status_check check (
    (payment_method = 'pay_at_shop'
      and booking_status in ('pending_payment', 'pending_approval', 'confirmed', 'checked_in', 'cancelled', 'completed', 'no_show')
      and payment_status in ('unpaid', 'paid', 'refund_required', 'refunded'))
    or (payment_method = 'razorpay' and booking_status in ('pending_payment', 'confirmed', 'checked_in', 'cancelled', 'completed', 'no_show', 'expired', 'payment_conflict', 'pending_approval') and payment_status in ('paid', 'failed', 'refund_required', 'refunded', 'pending'))
  );
