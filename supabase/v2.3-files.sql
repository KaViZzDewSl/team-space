-- ============================================================
-- Team Space v2.3 — files and photos in chat
-- Run ONCE in Supabase → SQL Editor (after v2.2-profiles.sql). Safe to run again.
--
-- Files live in a PRIVATE storage bucket "chat-files":
--   c/<channel id>/<file>          → everyone signed in can open it
--   d/<user id>_<user id>/<file>   → only those two people (and admins)
-- Max 50 MB per file (also the Supabase free-plan limit).
-- ============================================================

-- 1) Messages can carry attachments; text becomes optional when there are files
alter table public.messages add column if not exists attachments jsonb not null default '[]'::jsonb;

do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.messages'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%char_length(content)%'
  loop
    execute format('alter table public.messages drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.messages add constraint messages_content_or_files check (
  char_length(content) <= 4000
  and (char_length(content) >= 1 or jsonb_array_length(attachments) between 1 and 10)
);

-- 2) Private bucket, 50 MB per file
insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-files', 'chat-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "chat files read"   on storage.objects;
drop policy if exists "chat files insert" on storage.objects;
drop policy if exists "chat files delete" on storage.objects;

create policy "chat files read" on storage.objects for select to authenticated using (
  bucket_id = 'chat-files' and (
    (storage.foldername(name))[1] = 'c'
    or ((storage.foldername(name))[1] = 'd' and auth.uid()::text = any (string_to_array((storage.foldername(name))[2], '_')))
    or public.is_admin()
  ));

create policy "chat files insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-files' and (
    (storage.foldername(name))[1] = 'c'
    or ((storage.foldername(name))[1] = 'd' and auth.uid()::text = any (string_to_array((storage.foldername(name))[2], '_')))
  ));

create policy "chat files delete" on storage.objects for delete to authenticated using (
  bucket_id = 'chat-files' and (owner = auth.uid() or public.is_admin()));

notify pgrst, 'reload schema';
select 'chat-files ready' as status;
