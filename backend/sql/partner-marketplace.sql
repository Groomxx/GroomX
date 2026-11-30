-- Run after users-signup.sql and account-role-separation.sql.
-- Re-run to add the partner terms-acceptance fields.
-- Partner listings stay private until verified.
create table if not exists public.partner_shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.partner_accounts(id) on delete cascade,
  name text not null,
  description text not null default '',
  phone text not null,
  address text not null,
  area text not null,
  city text not null,
  state text not null,
  postal_code text not null check (postal_code ~ '^[0-9]{6}$'),
  category text not null check (category in ('haircut', 'beard', 'spa', 'massage')),
  price_from integer not null check (price_from >= 0),
  photo_url text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  services jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array'),
  opening_hours jsonb not null default '[]'::jsonb check (jsonb_typeof(opening_hours) = 'array'),
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected')),
  terms_accepted_at timestamptz,
  terms_version text,
  created_at timestamptz not null default now()
);

alter table public.partner_shops
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version text;

create index if not exists partner_shops_owner_id_idx
  on public.partner_shops(owner_id);

create index if not exists partner_shops_public_search_idx
  on public.partner_shops(verification_status, state, city, category);

alter table public.partner_shops enable row level security;
revoke all on table public.partner_shops from anon, authenticated;
grant all on table public.partner_shops to service_role;
