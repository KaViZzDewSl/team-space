-- Team Space: FULL SETUP (run this whole file once in Supabase SQL Editor)
-- Creates all tables, security rules, then makes you@example.com an admin.

-- ============================================================
-- Team Space — Supabase schema
-- Run this in Supabase Studio → SQL Editor (one time).
-- ============================================================

-- 1) EMPLOYEES -------------------------------------------------
-- Auth itself lives in Supabase's built-in auth.users table.
-- This profile table maps an auth user -> employee metadata and
-- marks who is an admin.
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  role        text not null default 'employee' check (role in ('admin','employee')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 2) ACTIVITY LOGS (periodic heartbeat, ~every 60s) -----------
-- One row = one tracking interval for one employee.
create table if not exists public.activity_logs (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  ts            timestamptz not null default now(),
  active_app    text,              -- e.g. "CapCut", "chrome"
  active_title  text,              -- window title
  mouse_clicks  int  not null default 0,  -- clicks in this interval
  mouse_moves   int  not null default 0,  -- movement events in this interval
  key_presses   int  not null default 0,  -- COUNT only, never content
  idle_seconds  int  not null default 0,  -- idle time at sample moment
  is_idle       boolean not null default false
);
create index if not exists activity_logs_user_ts_idx on public.activity_logs(user_id, ts desc);

-- 3) APP USAGE (rolled-up seconds per app per day) ------------
create table if not exists public.app_usage (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  day         date not null default current_date,
  app_name    text not null,
  seconds     int  not null default 0,
  updated_at  timestamptz not null default now(),
  unique (user_id, day, app_name)
);
create index if not exists app_usage_user_day_idx on public.app_usage(user_id, day);

-- 4) WEBSITE VISITS ------------------------------------------
create table if not exists public.website_visits (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  ts          timestamptz not null default now(),
  url         text,
  domain      text,
  title       text,
  seconds     int not null default 0
);
create index if not exists website_visits_user_ts_idx on public.website_visits(user_id, ts desc);

-- 5) MONITOR SNAPSHOTS (multi-display) ------------------------
-- Logs which app/window is on each physical display.
create table if not exists public.monitor_snapshots (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  ts            timestamptz not null default now(),
  display_id    text,
  display_label text,              -- "Primary", "Monitor 2"
  app_name      text,
  window_title  text,
  flagged       boolean not null default false  -- true if app on watchlist (games etc.)
);
create index if not exists monitor_snapshots_user_ts_idx on public.monitor_snapshots(user_id, ts desc);

-- 6) WATCHLIST (apps that should be flagged, e.g. games) ------
create table if not exists public.watchlist (
  id         bigint generated always as identity primary key,
  pattern    text not null,   -- matched case-insensitively against app/title
  label      text,            -- "eFootball", "FC Mobile"
  created_at timestamptz not null default now()
);
insert into public.watchlist (pattern, label) values
  ('efootball','eFootball'), ('fc mobile','FC Mobile'), ('fifa','FIFA'),
  ('steam','Steam'), ('epicgames','Epic Games'), ('valorant','Valorant')
on conflict do nothing;

-- ============================================================
-- ROW LEVEL SECURITY
-- Employees can only INSERT/READ their own rows.
-- Admins can read everything.
-- ============================================================
alter table public.profiles          enable row level security;
alter table public.activity_logs     enable row level security;
alter table public.app_usage         enable row level security;
alter table public.website_visits    enable row level security;
alter table public.monitor_snapshots enable row level security;
alter table public.watchlist         enable row level security;

-- helper: is the current user an admin?
create or replace function public.is_admin()
returns boolean language sql security definer stable
set search_path = public as $$
  select exists(
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- profiles
drop policy if exists "read own or admin" on public.profiles;
create policy "read own or admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

-- activity_logs
drop policy if exists "insert own" on public.activity_logs;
create policy "insert own" on public.activity_logs
  for insert with check (user_id = auth.uid());
drop policy if exists "read own or admin" on public.activity_logs;
create policy "read own or admin" on public.activity_logs
  for select using (user_id = auth.uid() or public.is_admin());

-- app_usage
drop policy if exists "upsert own" on public.app_usage;
create policy "upsert own" on public.app_usage
  for insert with check (user_id = auth.uid());
drop policy if exists "update own" on public.app_usage;
create policy "update own" on public.app_usage
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "read app_usage admin" on public.app_usage;
create policy "read app_usage admin" on public.app_usage
  for select using (user_id = auth.uid() or public.is_admin());

-- website_visits
drop policy if exists "insert own" on public.website_visits;
create policy "insert own" on public.website_visits
  for insert with check (user_id = auth.uid());
drop policy if exists "read own or admin" on public.website_visits;
create policy "read own or admin" on public.website_visits
  for select using (user_id = auth.uid() or public.is_admin());

-- monitor_snapshots
drop policy if exists "insert own" on public.monitor_snapshots;
create policy "insert own" on public.monitor_snapshots
  for insert with check (user_id = auth.uid());
drop policy if exists "read own or admin" on public.monitor_snapshots;
create policy "read own or admin" on public.monitor_snapshots
  for select using (user_id = auth.uid() or public.is_admin());

-- watchlist (readable by all authenticated, writable by admin)
drop policy if exists "read watchlist" on public.watchlist;
create policy "read watchlist" on public.watchlist for select using (auth.role() = 'authenticated');
drop policy if exists "write watchlist admin" on public.watchlist;
create policy "write watchlist admin" on public.watchlist for all using (public.is_admin()) with check (public.is_admin());

-- ============================================================
-- Auto-create a profile row whenever an auth user is created.
-- Every new account starts as 'employee'.
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    'employee'  -- FIX: never trust the role sent at sign-up (anyone could send role=admin).
                -- Admins are promoted only with the UPDATE in the setup guide.
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- Convenience view: per-employee daily summary for the dashboard
-- ============================================================
create or replace view public.v_daily_summary
with (security_invoker = true) as
select
  a.user_id,
  date_trunc('day', a.ts)::date as day,
  count(*)                                   as samples,
  sum(a.mouse_clicks)                        as total_clicks,
  sum(a.mouse_moves)                         as total_moves,
  sum(case when a.is_idle then 1 else 0 end) * 60 as idle_seconds_est,
  sum(case when not a.is_idle then 1 else 0 end) * 60 as active_seconds_est
from public.activity_logs a
group by a.user_id, date_trunc('day', a.ts);


-- ============================================================
-- Profiles for users created BEFORE this script ran
-- ============================================================
insert into public.profiles (id, email, full_name, role)
select id, email, coalesce(raw_user_meta_data->>'full_name', ''), 'employee'
from auth.users
on conflict (id) do nothing;

-- Make yuwan an admin
update public.profiles set role = 'admin' where email = 'you@example.com';

-- Let the API see the new tables straight away
notify pgrst, 'reload schema';

-- Result: you@example.com should show role = admin
select email, role from public.profiles;
