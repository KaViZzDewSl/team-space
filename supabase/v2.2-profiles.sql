-- ============================================================
-- Team Space v2.2 — employee profiles + photos
-- Run ONCE in Supabase → SQL Editor (after v2-teams-upgrade.sql).
-- Safe to run again.
-- ============================================================

-- 1) Profile details (set by the admin in Hub → Team Space → Employees)
alter table public.profiles add column if not exists designation  text;
alter table public.profiles add column if not exists supervisor_id uuid references public.profiles(id) on delete set null;
alter table public.profiles add column if not exists phone        text;
alter table public.profiles add column if not exists work_email   text;
alter table public.profiles add column if not exists joined_on    date;
alter table public.profiles add column if not exists avatar_url   text;   -- photo the employee uploads in the app
alter table public.profiles add column if not exists updated_at   timestamptz not null default now();

-- 2) Admins can edit any profile (name, designation, supervisor, phone, work email, joined date, active)
drop policy if exists "admin update profiles" on public.profiles;
create policy "admin update profiles" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

-- 3) Employees may change ONLY their own photo (not role, name or anything else).
--    They call this function instead of updating the table directly.
create or replace function public.set_my_avatar(url text)
returns void language sql security definer set search_path = public as $$
  update public.profiles set avatar_url = nullif(url, ''), updated_at = now() where id = auth.uid();
$$;
revoke all on function public.set_my_avatar(text) from public;
grant execute on function public.set_my_avatar(text) to authenticated;

-- 4) Photo storage: public bucket "avatars", each person writes only to their own folder (<user id>/…)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "avatars read"   on storage.objects;
drop policy if exists "avatars insert" on storage.objects;
drop policy if exists "avatars update" on storage.objects;
drop policy if exists "avatars delete" on storage.objects;
create policy "avatars read"   on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- 5) Profile changes show up live in the desktop app
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;

notify pgrst, 'reload schema';
select id, email, full_name, designation, joined_on from public.profiles order by full_name;
