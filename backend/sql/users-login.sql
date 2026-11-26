-- Paste this into the Supabase SQL editor and run it once.
-- The backend uses SUPABASE_SECRET_KEY to verify passwords.
-- Do not allow anonymous clients to read password hashes from the users table.

drop policy if exists "login can read customers" on public.users;
revoke select on table public.users from anon, authenticated;
