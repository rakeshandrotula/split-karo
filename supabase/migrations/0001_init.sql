-- 0001_init.sql
-- Core schema, indexes, and triggers for split-karo

create extension if not exists pgcrypto;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  currency char(3) not null default 'INR',
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);

create table group_members (
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  email text,                                  -- optional: restrict invite to this email
  token_hash text not null unique,             -- sha256 of the raw token; raw token is never stored
  invited_by uuid not null references profiles(id),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  description text not null check (char_length(description) between 1 and 140),
  amount_cents bigint not null check (amount_cents > 0),
  paid_by uuid not null references profiles(id),
  split_type text not null check (split_type in ('equal','exact','percent','shares')),
  expense_date date not null default current_date,
  notes text,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table expense_splits (
  expense_id uuid not null references expenses(id) on delete cascade,
  user_id uuid not null references profiles(id),
  owed_cents bigint not null check (owed_cents >= 0),
  primary key (expense_id, user_id)
);

create table settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  from_user uuid not null references profiles(id),
  to_user uuid not null references profiles(id),
  amount_cents bigint not null check (amount_cents > 0),
  settled_on date not null default current_date,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);

create table activity_log (
  id bigint generated always as identity primary key,
  group_id uuid not null references groups(id) on delete cascade,
  actor uuid not null references profiles(id),
  action text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Indexes
create index group_members_user_id_idx on group_members (user_id);
create index group_invites_group_id_idx on group_invites (group_id);
create index expenses_group_date_idx on expenses (group_id, expense_date desc) where deleted_at is null;
create index expense_splits_user_id_idx on expense_splits (user_id);
create index settlements_group_id_idx on settlements (group_id);
create index activity_log_group_created_idx on activity_log (group_id, created_at desc);

-- Triggers

-- Create a profile row whenever a new auth.users row is inserted
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'display_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Add creator as admin in group_members when a group is created
create or replace function handle_new_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id, role)
  values (new.id, new.created_by, 'admin');

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    new.id,
    new.created_by,
    'group_created',
    jsonb_build_object('name', new.name, 'currency', new.currency)
  );
  return new;
end;
$$;

create trigger on_group_created
  after insert on public.groups
  for each row execute function handle_new_group();

-- Keep expenses.updated_at fresh on updates
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger on_expense_updated
  before update on public.expenses
  for each row execute function set_updated_at();
