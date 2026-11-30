-- Paste this into the Supabase SQL editor and run it once.
-- The users table stores customer accounts only. Existing partner/admin rows are
-- moved by account-role-separation.sql.
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  phone text not null unique,
  first_name text not null,
  second_name text,
  last_name text not null
);

alter table public.users add column if not exists first_name text;
alter table public.users add column if not exists second_name text;
alter table public.users add column if not exists last_name text;

alter table public.users enable row level security;
drop policy if exists "signup insert" on public.users;
revoke insert on table public.users from anon, authenticated;
