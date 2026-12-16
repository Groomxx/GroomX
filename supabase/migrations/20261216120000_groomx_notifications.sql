begin;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null,
  recipient_role text not null check (recipient_role in ('customer', 'partner')),
  booking_id uuid references public.bookings(id) on delete set null,
  event_key text not null,
  notification_type text not null,
  title text not null,
  message text not null,
  data jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  archived_at timestamptz,
  unique (recipient_user_id, event_key)
);

create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_user_id, created_at desc);
create index if not exists notifications_booking_idx
  on public.notifications (booking_id);
create index if not exists notifications_unread_idx
  on public.notifications (recipient_user_id, is_read)
  where is_read = false;
create index if not exists notifications_expiry_idx
  on public.notifications (expires_at)
  where expires_at is not null and archived_at is null;

create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role text not null check (role in ('customer', 'partner')),
  expo_push_token text not null unique,
  device_id text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_recipient_idx
  on public.push_tokens (user_id, role, is_active);

alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;

drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications"
  on public.notifications
  for select
  to authenticated
  using (
    (
      recipient_role = 'customer'
      and exists (
        select 1 from public.users u
        where u.supabase_auth_user_id = auth.uid()
          and u.id = recipient_user_id
      )
    )
    or (
      recipient_role = 'partner'
      and exists (
        select 1 from public.partner_accounts p
        where p.supabase_auth_user_id = auth.uid()
          and p.id = recipient_user_id
      )
    )
  );

drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications"
  on public.notifications
  for update
  to authenticated
  using (
    (
      recipient_role = 'customer'
      and exists (
        select 1 from public.users u
        where u.supabase_auth_user_id = auth.uid()
          and u.id = recipient_user_id
      )
    )
    or (
      recipient_role = 'partner'
      and exists (
        select 1 from public.partner_accounts p
        where p.supabase_auth_user_id = auth.uid()
          and p.id = recipient_user_id
      )
    )
  )
  with check (
    (
      recipient_role = 'customer'
      and exists (
        select 1 from public.users u
        where u.supabase_auth_user_id = auth.uid()
          and u.id = recipient_user_id
      )
    )
    or (
      recipient_role = 'partner'
      and exists (
        select 1 from public.partner_accounts p
        where p.supabase_auth_user_id = auth.uid()
          and p.id = recipient_user_id
      )
    )
  );

drop policy if exists "Users manage own push tokens" on public.push_tokens;
create policy "Users manage own push tokens"
  on public.push_tokens
  for all
  to authenticated
  using (
    (
      role = 'customer'
      and exists (
        select 1 from public.users u
        where u.supabase_auth_user_id = auth.uid()
          and u.id = user_id
      )
    )
    or (
      role = 'partner'
      and exists (
        select 1 from public.partner_accounts p
        where p.supabase_auth_user_id = auth.uid()
          and p.id = user_id
      )
    )
  )
  with check (
    (
      role = 'customer'
      and exists (
        select 1 from public.users u
        where u.supabase_auth_user_id = auth.uid()
          and u.id = user_id
      )
    )
    or (
      role = 'partner'
      and exists (
        select 1 from public.partner_accounts p
        where p.supabase_auth_user_id = auth.uid()
          and p.id = user_id
      )
    )
  );

commit;
