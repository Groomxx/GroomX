create table if not exists public.shop_reviews (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.partner_shops(id) on delete cascade,
  customer_id uuid not null references public.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  review_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, customer_id)
);

create index if not exists shop_reviews_shop_created_idx
  on public.shop_reviews (shop_id, created_at desc);

create index if not exists shop_reviews_customer_idx
  on public.shop_reviews (customer_id, created_at desc);

alter table public.shop_reviews enable row level security;

drop policy if exists "Public read visible shop reviews" on public.shop_reviews;
create policy "Public read visible shop reviews"
  on public.shop_reviews
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.partner_shops shop
      where shop.id = shop_reviews.shop_id
        and shop.verification_status = 'verified'
    )
  );

drop policy if exists "Customers insert own shop reviews" on public.shop_reviews;
create policy "Customers insert own shop reviews"
  on public.shop_reviews
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.users customer
      where customer.id = shop_reviews.customer_id
        and customer.supabase_auth_user_id = auth.uid()
    )
  );

drop policy if exists "Customers update own shop reviews" on public.shop_reviews;
create policy "Customers update own shop reviews"
  on public.shop_reviews
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.users customer
      where customer.id = shop_reviews.customer_id
        and customer.supabase_auth_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.users customer
      where customer.id = shop_reviews.customer_id
        and customer.supabase_auth_user_id = auth.uid()
    )
    and rating between 1 and 5
  );

drop policy if exists "Customers delete own shop reviews" on public.shop_reviews;
create policy "Customers delete own shop reviews"
  on public.shop_reviews
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.users customer
      where customer.id = shop_reviews.customer_id
        and customer.supabase_auth_user_id = auth.uid()
    )
  );

create or replace function public.set_groomx_shop_review_updated_at()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_groomx_shop_review_updated_at on public.shop_reviews;
create trigger set_groomx_shop_review_updated_at
  before update on public.shop_reviews
  for each row
  execute function public.set_groomx_shop_review_updated_at();
