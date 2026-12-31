-- ============================================================
-- Team Space v6.0 — private work status and office tools
-- Run ONCE in Supabase → SQL Editor. Safe to run again.
--
--  1. day_notes          what each person is working on today + end-of-day note
--  2. tasks              who does what by when
--  3. meetings           planned meetings, with a reminder in the app
--  4. message_reactions  reactions and poll votes
--  5. saved_messages     "save for later" and "remind me"
--  6. messages           replies, edits and pins
--  7. privacy            admins can no longer read private chats
-- ============================================================

-- 1) DAY NOTES (visible to the whole team) --------------------
create table if not exists public.day_notes (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  plan       text check (char_length(plan) <= 1000),
  now_on     text check (char_length(now_on) <= 140),
  wrap       text check (char_length(wrap) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists day_notes_day_idx on public.day_notes(day);
alter table public.day_notes enable row level security;
drop policy if exists "day notes read"   on public.day_notes;
drop policy if exists "day notes insert" on public.day_notes;
drop policy if exists "day notes update" on public.day_notes;
create policy "day notes read"   on public.day_notes for select to authenticated using (true);
create policy "day notes insert" on public.day_notes for insert to authenticated with check (user_id = auth.uid());
create policy "day notes update" on public.day_notes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2) TASKS (seen by the person who made it, the person doing it, and admins) --
create table if not exists public.tasks (
  id          bigint generated always as identity primary key,
  title       text not null check (char_length(title) between 1 and 200),
  notes       text check (char_length(notes) <= 4000),
  status      text not null default 'todo' check (status in ('todo','doing','done')),
  urgent      boolean not null default false,
  assignee    uuid not null references auth.users(id) on delete cascade,
  created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  due_on      date,
  message_id  bigint,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  done_at     timestamptz
);
create index if not exists tasks_assignee_idx on public.tasks(assignee, status);
create index if not exists tasks_created_by_idx on public.tasks(created_by, status);
alter table public.tasks enable row level security;
drop policy if exists "tasks read"   on public.tasks;
drop policy if exists "tasks insert" on public.tasks;
drop policy if exists "tasks update" on public.tasks;
drop policy if exists "tasks delete" on public.tasks;
create policy "tasks read"   on public.tasks for select to authenticated using (assignee = auth.uid() or created_by = auth.uid() or public.is_admin());
create policy "tasks insert" on public.tasks for insert to authenticated with check (created_by = auth.uid());
create policy "tasks update" on public.tasks for update to authenticated using (assignee = auth.uid() or created_by = auth.uid() or public.is_admin()) with check (true);
create policy "tasks delete" on public.tasks for delete to authenticated using (created_by = auth.uid() or public.is_admin());

-- 3) MEETINGS (visible to the whole team) ---------------------
create table if not exists public.meetings (
  id          bigint generated always as identity primary key,
  title       text not null check (char_length(title) between 1 and 120),
  starts_at   timestamptz not null,
  minutes     int not null default 30 check (minutes between 5 and 600),
  channel_id  uuid references public.channels(id) on delete set null,
  people      uuid[] not null default '{}',          -- empty = everyone
  created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists meetings_starts_idx on public.meetings(starts_at);
alter table public.meetings enable row level security;
drop policy if exists "meetings read"   on public.meetings;
drop policy if exists "meetings insert" on public.meetings;
drop policy if exists "meetings update" on public.meetings;
drop policy if exists "meetings delete" on public.meetings;
create policy "meetings read"   on public.meetings for select to authenticated using (true);
create policy "meetings insert" on public.meetings for insert to authenticated with check (created_by = auth.uid());
create policy "meetings update" on public.meetings for update to authenticated using (created_by = auth.uid() or public.is_admin());
create policy "meetings delete" on public.meetings for delete to authenticated using (created_by = auth.uid() or public.is_admin());

-- 6) MESSAGES: replies, edits, pins ---------------------------
alter table public.messages add column if not exists reply_to  bigint;
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists pinned_at timestamptz;
alter table public.messages add column if not exists pinned_by uuid;

-- A private chat is between two people. Channels stay readable by the team.
create or replace function public.can_see_message(mid bigint)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.messages m where m.id = mid
    and (m.channel_id is not null or m.user_id = auth.uid() or m.recipient_id = auth.uid()));
$$;

-- edit your own text; the time is set by the server
create or replace function public.edit_message(mid bigint, body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(body)) = 0 or char_length(body) > 4000 then raise exception 'Message must be 1 to 4000 characters'; end if;
  update public.messages set content = body, edited_at = now() where id = mid and user_id = auth.uid();
  if not found then raise exception 'You can only edit your own messages'; end if;
end $$;
-- anyone in the conversation can pin
create or replace function public.pin_message(mid bigint, pin boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see_message(mid) then raise exception 'Not allowed'; end if;
  update public.messages set pinned_at = case when pin then now() end, pinned_by = case when pin then auth.uid() end where id = mid;
end $$;
revoke all on function public.can_see_message(bigint), public.edit_message(bigint, text), public.pin_message(bigint, boolean) from public, anon;
grant execute on function public.can_see_message(bigint), public.edit_message(bigint, text), public.pin_message(bigint, boolean) to authenticated;

-- 4) REACTIONS (and poll votes, stored as "poll:0", "poll:1"…) --
create table if not exists public.message_reactions (
  message_id bigint not null references public.messages(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji      text not null check (char_length(emoji) between 1 and 24),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
alter table public.message_reactions replica identity full;
alter table public.message_reactions enable row level security;
drop policy if exists "reactions read"   on public.message_reactions;
drop policy if exists "reactions insert" on public.message_reactions;
drop policy if exists "reactions delete" on public.message_reactions;
create policy "reactions read"   on public.message_reactions for select to authenticated using (public.can_see_message(message_id));
create policy "reactions insert" on public.message_reactions for insert to authenticated with check (user_id = auth.uid() and public.can_see_message(message_id));
create policy "reactions delete" on public.message_reactions for delete to authenticated using (user_id = auth.uid());

-- 5) SAVED MESSAGES + REMINDERS (only you) --------------------
create table if not exists public.saved_messages (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message_id bigint not null references public.messages(id) on delete cascade,
  remind_at  timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.saved_messages enable row level security;
drop policy if exists "saved own" on public.saved_messages;
create policy "saved own" on public.saved_messages for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 7) PRIVACY: private chats and their read receipts belong to the two people in them --
drop policy if exists "read messages" on public.messages;
create policy "read messages" on public.messages for select using (
  (channel_id is not null and auth.role() = 'authenticated')
  or user_id = auth.uid() or recipient_id = auth.uid());
drop policy if exists "delete own messages" on public.messages;
create policy "delete own messages" on public.messages for delete using (user_id = auth.uid() or (channel_id is not null and public.is_admin()));
drop policy if exists "read receipts read" on public.chat_reads;
create policy "read receipts read" on public.chat_reads for select to authenticated using (
  conv like 'c:%' or position(auth.uid()::text in conv) > 0);

drop policy if exists "chat files read" on storage.objects;
create policy "chat files read" on storage.objects for select to authenticated using (
  bucket_id = 'chat-files' and (
    (storage.foldername(name))[1] = 'c'
    or ((storage.foldername(name))[1] = 'd' and auth.uid()::text = any (string_to_array((storage.foldername(name))[2], '_')))));

-- One line per person for a day. Runs with the caller's own rights:
-- an admin gets everyone, anybody else gets only their own line.
create or replace function public.work_day(from_ts timestamptz, to_ts timestamptz)
returns table (user_id uuid, work_min int, call_min int, break_min int, away_min int, first_on timestamptz, last_on timestamptz)
language sql stable security invoker set search_path = public as $$
  select a.user_id,
    (count(*) filter (where not a.is_idle and a.channel_special is null))::int,
    (count(*) filter (where not a.is_idle and a.channel_special is null and a.channel_name is not null))::int,
    (count(*) filter (where a.channel_special is not null))::int,
    (count(*) filter (where a.is_idle and a.channel_special is null))::int,
    min(a.ts), max(a.ts)
  from public.activity_logs a where a.ts >= from_ts and a.ts < to_ts group by a.user_id;
$$;
grant execute on function public.work_day(timestamptz, timestamptz) to authenticated;

-- live updates
do $$ declare t text; begin
  foreach t in array array['day_notes','tasks','meetings','message_reactions'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';

-- Optional: the old recordings (window titles, websites, programs) are still in the database.
-- The app no longer writes or needs them. To delete them for good, remove the dashes and run:
-- truncate public.website_visits, public.app_usage, public.monitor_snapshots;
-- update public.activity_logs set active_app = null, active_title = null, mouse_clicks = 0, mouse_moves = 0, key_presses = 0;

select 'v6.0 ready' as status;
