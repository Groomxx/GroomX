-- Run after partner-marketplace.sql to add service and opening-hour details.
alter table public.partner_shops
  add column if not exists services jsonb not null default '[]'::jsonb,
  add column if not exists opening_hours jsonb not null default '[]'::jsonb;
