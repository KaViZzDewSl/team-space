-- ============================================================
-- Team Space v2.4 — personal stickers
-- Run ONCE in Supabase → SQL Editor (after v2.3-files.sql). Safe to run again.
-- Stickers are small WebP images (≤ 1 MB) in a public bucket "stickers/<user id>/…".
-- Built-in Team Space stickers live inside the app and need nothing here.
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stickers', 'stickers', true, 1048576, array['image/webp','image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/webp','image/png'];

drop policy if exists "stickers read"   on storage.objects;
drop policy if exists "stickers insert" on storage.objects;
drop policy if exists "stickers delete" on storage.objects;
create policy "stickers read" on storage.objects for select using (bucket_id = 'stickers');
create policy "stickers insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'stickers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "stickers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'stickers' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

select 'stickers ready' as status;
