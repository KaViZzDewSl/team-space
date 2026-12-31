-- ============================================================
-- Team Space — Channels, chat, voice log & focus warnings
-- Run this ONCE in Supabase → SQL Editor, AFTER FULL-SETUP.sql.
-- Safe to run again (everything is "if not exists" / "or replace").
-- ============================================================

-- 0) Team members can see each other's name/email (needed for chat + voice lists).
--    They still can NOT read each other's activity, apps, websites or warnings.
drop policy if exists "read profiles team" on public.profiles;
create policy "read profiles team" on public.profiles
  for select using (auth.role() = 'authenticated');

-- 1) CHANNELS ---------------------------------------------------
create table if not exists public.channels (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  kind        text not null default 'text' check (kind in ('text','voice')),
  category    text not null default 'General',
  category_position int not null default 0,   -- order of the category groups in the sidebar
  topic       text,
  special     text check (special in ('afk','dining')),   -- break rooms with time limits
  position    int  not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.channels add column if not exists category_position int not null default 0;
create index if not exists channels_pos_idx on public.channels(category_position, category, position);

-- 2) MESSAGES (channel chat + private 1:1 messages) -----------
create table if not exists public.messages (
  id           bigint generated always as identity primary key,
  channel_id   uuid references public.channels(id) on delete cascade,  -- null = direct message
  recipient_id uuid references auth.users(id) on delete cascade,       -- set only for direct messages
  user_id      uuid not null references auth.users(id) on delete cascade,
  content      text not null check (char_length(content) between 1 and 4000),
  created_at   timestamptz not null default now(),
  check ((channel_id is null) <> (recipient_id is null))
);
create index if not exists messages_channel_idx on public.messages(channel_id, created_at desc);
create index if not exists messages_dm_idx on public.messages(user_id, recipient_id, created_at desc);

-- 3) CHANNEL EVENTS (who moved into / out of which voice channel) --
create table if not exists public.channel_events (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references auth.users(id) on delete cascade,
  ts               timestamptz not null default now(),
  channel_id       uuid,
  channel_name     text,
  special          text,
  event            text not null check (event in ('join','leave')),
  duration_seconds int  -- filled on 'leave'
);
create index if not exists channel_events_user_ts_idx on public.channel_events(user_id, ts desc);

-- 4) WARNINGS (focus warnings shown to the employee) ------------
create table if not exists public.warnings (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references auth.users(id) on delete cascade,
  ts               timestamptz not null default now(),
  kind             text not null check (kind in ('idle','video','afk','dining')),
  message          text not null,
  details          jsonb not null default '{}'::jsonb,
  acknowledged_at  timestamptz
);
create index if not exists warnings_user_ts_idx on public.warnings(user_id, ts desc);
create index if not exists warnings_ts_idx on public.warnings(ts desc);

-- 5) SETTINGS (warning limits, editable from the admin dashboard) --
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values
  ('idle_warn_minutes',   '30'),
  ('video_warn_minutes',  '60'),
  ('afk_warn_minutes',    '120'),
  ('dining_warn_minutes', '60'),
  ('video_patterns', '["youtube","netflix","tiktok","twitch","prime video","primevideo","disney+","hotstar","vimeo","dailymotion","bilibili","facebook watch","9gag","iflix"]'),
  ('video_allow',    '["youtube studio","studio.youtube"]')
on conflict (key) do nothing;

-- 6) Extra columns on existing tables -------------------------
alter table public.activity_logs  add column if not exists channel_name    text;
alter table public.activity_logs  add column if not exists channel_special text;   -- 'afk' / 'dining' while in a break room
alter table public.activity_logs  add column if not exists on_video        boolean not null default false;
alter table public.website_visits add column if not exists browser         text;   -- "Microsoft Edge", "Google Chrome", "Workspace"…

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table public.channels       enable row level security;
alter table public.messages       enable row level security;
alter table public.channel_events enable row level security;
alter table public.warnings       enable row level security;
alter table public.app_settings   enable row level security;

-- channels: everyone signed in can read; only admins change them
drop policy if exists "read channels" on public.channels;
create policy "read channels" on public.channels for select using (auth.role() = 'authenticated');
drop policy if exists "write channels admin" on public.channels;
create policy "write channels admin" on public.channels for all using (public.is_admin()) with check (public.is_admin());

-- messages: channel messages are visible to the team; direct messages only to the two people (and admins)
drop policy if exists "read messages" on public.messages;
create policy "read messages" on public.messages for select using (
  (channel_id is not null and auth.role() = 'authenticated')
  or user_id = auth.uid() or recipient_id = auth.uid() or public.is_admin());
drop policy if exists "send messages" on public.messages;
create policy "send messages" on public.messages for insert with check (user_id = auth.uid());
drop policy if exists "delete own messages" on public.messages;
create policy "delete own messages" on public.messages for delete using (user_id = auth.uid() or public.is_admin());

-- channel_events
drop policy if exists "insert own" on public.channel_events;
create policy "insert own" on public.channel_events for insert with check (user_id = auth.uid());
drop policy if exists "read own or admin" on public.channel_events;
create policy "read own or admin" on public.channel_events for select using (user_id = auth.uid() or public.is_admin());

-- warnings
drop policy if exists "insert own" on public.warnings;
create policy "insert own" on public.warnings for insert with check (user_id = auth.uid());
drop policy if exists "read own or admin" on public.warnings;
create policy "read own or admin" on public.warnings for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "ack own" on public.warnings;
create policy "ack own" on public.warnings for update using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- settings
drop policy if exists "read settings" on public.app_settings;
create policy "read settings" on public.app_settings for select using (auth.role() = 'authenticated');
drop policy if exists "write settings admin" on public.app_settings;
create policy "write settings admin" on public.app_settings for all using (public.is_admin()) with check (public.is_admin());

-- ============================================================
-- REALTIME (live chat + live warnings on the admin dashboard)
-- ============================================================
do $$
declare t text;
begin
  foreach t in array array['messages','channels','warnings','channel_events'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ============================================================
-- Starter channels (only if there are none yet). Edit them later
-- from the admin dashboard → Channels.
-- ============================================================
insert into public.channels (name, kind, category, category_position, topic, special, position)
select * from (values
  ('welcome-and-rules',    'text',  'Main Lobby', 0, 'Read this first',                null, 0),
  ('announcements',        'text',  'Main Lobby', 0, 'Company news and updates',       null, 1),
  ('Meeting Room',         'voice', 'Main Lobby', 0, null,                             null, 2),
  ('general-chat',         'text',  'General', 1,     'Anything work related',          null, 0),
  ('design-ideas-sharing', 'text',  'General', 1,     'Share references and drafts',    null, 1),
  ('photoshoot-ideas',     'text',  'General', 1,     null,                             null, 2),
  ('google-sheets',        'text',  'General', 1,     'Links to team sheets',           null, 3),
  ('Design Critique',      'voice', 'General', 1,     null,                             null, 4),
  ('Design Team voice',    'voice', 'General', 1,     null,                             null, 5),
  ('PM Team voice',        'voice', 'General', 1,     null,                             null, 6),
  ('Open Space',           'voice', 'General', 1,     null,                             null, 7),
  ('Scrum Meeting Room',   'voice', 'General', 1,     null,                             null, 8),
  ('ideas-inspiration',    'text',  'HR Management', 2, null,                          null, 0),
  ('general',              'text',  'Design Team', 3, null,                            null, 0),
  ('final-designs',        'text',  'Design Team', 3, null,                            null, 1),
  ('Team C Voice',         'voice', 'Teams', 4,      null,                             null, 0),
  ('Team D voice',         'voice', 'Teams', 4,      null,                             null, 1),
  ('Team E voice',         'voice', 'Teams', 4,      null,                             null, 2),
  ('Team F Voice',         'voice', 'Teams', 4,      null,                             null, 3),
  ('Dining',               'voice', 'Breaks', 9,     'Lunch / tea break — limit 1 hour', 'dining', 0),
  ('AFK',                  'voice', 'Breaks', 9,     'Away from keyboard — limit 2 hours', 'afk', 1)
) as v(name, kind, category, category_position, topic, special, position)
where not exists (select 1 from public.channels);

notify pgrst, 'reload schema';
select kind, count(*) from public.channels group by kind;
