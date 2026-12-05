-- Additive GroomX booking-history and payment timestamp compatibility migration.
-- This migration preserves existing records and relationships.

alter table public.bookings
  add column if not exists paid_at timestamptz,
  add column if not exists actual_arrival_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists marked_no_show_at timestamptz,
  add column if not exists marked_no_show_by uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'bookings_marked_no_show_by_fkey'
      and conrelid = 'public.bookings'::regclass
  ) then
    alter table public.bookings
      add constraint bookings_marked_no_show_by_fkey
      foreign key (marked_no_show_by)
      references public.partner_accounts(id);
  end if;
end;
$$;

create index if not exists bookings_customer_time_idx
  on public.bookings(customer_id, starts_at desc);

create index if not exists bookings_shop_time_idx
  on public.bookings(shop_id, starts_at, ends_at);

create index if not exists bookings_paid_at_idx
  on public.bookings(shop_id, paid_at desc)
  where paid_at is not null;

create index if not exists bookings_completed_at_idx
  on public.bookings(shop_id, completed_at desc)
  where completed_at is not null;

create index if not exists bookings_visit_history_idx
  on public.bookings(shop_id, starts_at desc, booking_status);

create unique index if not exists bookings_razorpay_payment_link_id_uidx
  on public.bookings(razorpay_payment_link_id)
  where razorpay_payment_link_id is not null;

create unique index if not exists bookings_razorpay_payment_id_uidx
  on public.bookings(razorpay_payment_id)
  where razorpay_payment_id is not null;

create or replace function public.set_groomx_paid_at()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.paid_at is null
    and (
      new.payment_status = 'paid'
      or new.platform_fee_status = 'paid'
    )
  then
    new.paid_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists set_groomx_paid_at_trigger on public.bookings;
create trigger set_groomx_paid_at_trigger
  before insert or update on public.bookings
  for each row execute function public.set_groomx_paid_at();
