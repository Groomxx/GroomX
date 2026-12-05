-- Align booking statuses with partner visit workflows and restrict direct table access.
-- GroomX's backend uses the service role; the client calls the backend API.

begin;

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

drop index if exists public.bookings_razorpay_payment_link_id_uidx;

revoke all on table
  public.admin_accounts,
  public.bookings,
  public.partner_accounts,
  public.partner_shops,
  public.users
from anon, authenticated;

grant all on table
  public.admin_accounts,
  public.bookings,
  public.partner_accounts,
  public.partner_shops,
  public.users
to service_role;

commit;
