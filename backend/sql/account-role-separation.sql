-- Run after users-signup.sql and before partner-marketplace.sql on a fresh setup.
-- On an existing setup, this copies partner/admin accounts out of users, preserves
-- their IDs, and updates the partner foreign keys before removing those user rows.
begin;

create table if not exists public.partner_accounts (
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

create table if not exists public.admin_accounts (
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

do $$
begin
  if exists (
    select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'users'
        and column_name = 'role'
  ) then
    insert into public.partner_accounts (
      id, email, password_hash, is_verified, created_at, phone,
      first_name, second_name, last_name
    )
    select
      id, email, password_hash, is_verified, created_at, phone,
      first_name, second_name, last_name
    from public.users
    where role = 'shop_owner'
    on conflict (id) do nothing;

    insert into public.admin_accounts (
      id, email, password_hash, is_verified, created_at, phone,
      first_name, second_name, last_name
    )
    select
      id, email, password_hash, is_verified, created_at, phone,
      first_name, second_name, last_name
    from public.users
    where role = 'admin'
    on conflict (id) do nothing;
  end if;
end;
$$;

do $$
begin
  if to_regclass('public.partner_shops') is not null then
    alter table public.partner_shops
      drop constraint if exists partner_shops_owner_id_fkey;
    alter table public.partner_shops
      add constraint partner_shops_owner_id_fkey
      foreign key (owner_id) references public.partner_accounts(id) on delete cascade;
  end if;

  if to_regclass('public.bookings') is not null
    and exists (
      select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'bookings'
          and column_name = 'marked_no_show_by'
    )
  then
    alter table public.bookings
      drop constraint if exists bookings_marked_no_show_by_fkey;
    alter table public.bookings
      add constraint bookings_marked_no_show_by_fkey
      foreign key (marked_no_show_by) references public.partner_accounts(id);
  end if;
end;
$$;

do $$
begin
  if exists (
    select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'users'
        and column_name = 'role'
  ) then
    delete from public.users where role in ('shop_owner', 'admin');
    alter table public.users drop column role;
  end if;
end;
$$;

alter table public.partner_accounts enable row level security;
alter table public.admin_accounts enable row level security;
revoke all on table public.partner_accounts from anon, authenticated;
revoke all on table public.admin_accounts from anon, authenticated;
grant all on table public.partner_accounts to service_role;
grant all on table public.admin_accounts to service_role;

commit;
