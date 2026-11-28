-- Run after partner-visit-history.sql.
alter table public.bookings
  add column if not exists paid_at timestamptz;

create index if not exists bookings_paid_at_idx
  on public.bookings(shop_id, paid_at desc)
  where paid_at is not null;

create index if not exists bookings_completed_at_idx
  on public.bookings(shop_id, completed_at desc)
  where completed_at is not null;

create or replace function public.set_groomx_paid_at()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.paid_at is null
    and (
      (new.payment_status = 'paid')
      or (new.platform_fee_status = 'paid')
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
