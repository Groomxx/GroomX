-- Paste this into the Supabase SQL editor and run it once.
-- This is safe to run on an existing users table; it does not delete user data.
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  role text not null default 'customer',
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
