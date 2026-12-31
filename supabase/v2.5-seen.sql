-- ============================================================
-- Team Space v2.5 — "Seen" (read receipts)
-- Run ONCE in Supabase → SQL Editor (after v2.4-stickers.sql). Safe to run again.
--
-- One row per person per conversation: the time of the newest message they have seen.
--   conv = 'c:<channel id>'            for a channel
--   conv = 'd:<user id>_<user id>'     for a private chat (the two ids sorted)
-- ============================================================
create table if not exists public.chat_reads (
  user_id      uuid not null references auth.users(id) on delete cascade,
  conv         text not null,
  last_read_at timestamptz not null default now(),
  primary key (user_id, conv)
);
create index if not exists chat_reads_conv_idx on public.chat_reads(conv);

alter table public.chat_reads enable row level security;

-- channel reads are visible to the team; private-chat reads only to the two people (and admins)
drop policy if exists "read receipts read"   on public.chat_reads;
drop policy if exists "read receipts insert" on public.chat_reads;
drop policy if exists "read receipts update" on public.chat_reads;
create policy "read receipts read" on public.chat_reads for select to authenticated using (
  conv like 'c:%' or position(auth.uid()::text in conv) > 0 or public.is_admin()
);
create policy "read receipts insert" on public.chat_reads for insert to authenticated with check (user_id = auth.uid());
create policy "read receipts update" on public.chat_reads for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- live updates
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_reads') then
    alter publication supabase_realtime add table public.chat_reads;
  end if;
end $$;

select 'seen receipts ready' as status;
