-- Allow custom media/chat viewers through the global storage membership guard,
-- while keeping each bucket's permissive policies and path ownership checks intact.

drop policy if exists approved_member_guard on storage.objects;

create policy approved_member_guard
on storage.objects
as restrictive
for all
to authenticated
using (
  public.is_verceti_member()
  or (
    bucket_id = 'verceti-media'
    and (storage.foldername(name))[1] = any (
      array['management-photos', 'management-videos']::text[]
    )
    and public.radagov_has_section_access('media', 'view')
  )
  or (
    bucket_id = 'chat-media'
    and public.radagov_has_section_access('chat', 'view')
  )
)
with check (
  public.is_verceti_member()
  or (
    bucket_id = 'verceti-media'
    and (storage.foldername(name))[1] = any (
      array['management-photos', 'management-videos']::text[]
    )
    and public.radagov_has_section_access('media', 'manage')
  )
  or (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.radagov_has_section_access('chat', 'edit')
  )
);
