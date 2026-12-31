-- ============================================================
-- Team Space v2 — Teams-style upgrade
-- Run ONCE in Supabase → SQL Editor, AFTER channels-chat-warnings.sql.
-- Safe to run again.
-- ============================================================

-- 1) AFK reminder now after 30 minutes (was 2 hours). Dining stays at 1 hour.
insert into public.app_settings (key, value) values ('afk_warn_minutes', '30')
on conflict (key) do update set value = '30', updated_at = now();

insert into public.app_settings (key, value) values ('dining_warn_minutes', '60')
on conflict (key) do nothing;

-- 2) Automatic "Away" status after N minutes without mouse / keyboard.
insert into public.app_settings (key, value) values ('away_after_minutes', '5')
on conflict (key) do nothing;

-- 3) Clearer break-room descriptions (only if they still have the old text).
update public.channels set topic = 'Lunch and tea breaks — reminder after 1 hour'
 where special = 'dining' and (topic is null or topic like 'Lunch / tea break%');
update public.channels set topic = 'Away from keyboard — reminder after 30 minutes'
 where special = 'afk' and (topic is null or topic like 'Away from keyboard%');

-- 4) 1:1 calls are logged in channel_events with a call id (not a channel).
--    channel_id is a plain uuid column (no foreign key), so nothing to change.
--    Admins see them as "Call: <name>" in the channel moves timeline.

notify pgrst, 'reload schema';
select key, value from public.app_settings order by key;
