-- The legacy profiles.role='admin' capability was retired. Remove stale
-- RLS grants that still treated that value as an administrator identity.

-- Chat group management remains available to founder/current staff and the
-- explicit RADAGOV chat.manage permission.
drop policy if exists "Creators founder and admin delete public groups" on public.chat_groups;
create policy "Creators founder and staff delete own groups"
on public.chat_groups for delete to authenticated
using (
  public.current_verceti_role() = 'founder'::public.verceti_role
  or (public.is_verceti_staff() and created_by = auth.uid())
);

drop policy if exists "Creators founder and admin update public groups" on public.chat_groups;
create policy "Creators founder and staff update own groups"
on public.chat_groups for update to authenticated
using (
  public.current_verceti_role() = 'founder'::public.verceti_role
  or (public.is_verceti_staff() and created_by = auth.uid())
)
with check (
  public.current_verceti_role() = 'founder'::public.verceti_role
  or (public.is_verceti_staff() and created_by = auth.uid())
);

drop policy if exists "Founder admin leaders moderators create chat groups" on public.chat_groups;
create policy "Founder leaders moderators create chat groups"
on public.chat_groups for insert to authenticated
with check (
  (public.is_verceti_member() or public.is_verceti_staff())
  and created_by = auth.uid()
  and public.current_verceti_role() = any(array[
    'founder'::public.verceti_role,
    'leader'::public.verceti_role,
    'moderator'::public.verceti_role
  ])
);

-- Remove retired-admin branches from shared rewards visibility and management.
drop policy if exists "Authenticated users can view active or own rewards prizes" on public.rewards_prizes;
create policy "Authenticated users can view active or own rewards prizes"
on public.rewards_prizes for select to authenticated
using (
  is_active
  or public.current_verceti_role() = any(array[
    'founder'::public.verceti_role,
    'leader'::public.verceti_role
  ])
  or (
    public.current_verceti_role() = 'moderator'::public.verceti_role
    and created_by = auth.uid()
  )
);
drop policy if exists "Leaders can add shared rewards prizes" on public.rewards_prizes;
drop policy if exists "Leaders can delete shared rewards prizes" on public.rewards_prizes;
drop policy if exists "Leaders can update shared rewards prizes" on public.rewards_prizes;

-- Current staff and explicit music.manage policies replace old role-enum checks.
drop policy if exists "Management update recommendations" on public.music_recommendations;
drop policy if exists "Read recommendations" on public.music_recommendations;
drop policy if exists "Management add shared music" on public.music_tracks;
drop policy if exists "Management delete shared music" on public.music_tracks;

-- Support and password-change administration is enforced by founder/custom
-- server-side guards; no retired admin role should gain direct table reads or writes.
drop policy if exists "Admins can review password change requests" on public.password_change_requests;
drop policy if exists "Admins can read support requests" on public.support_requests;
drop policy if exists "Admins can read support messages" on public.support_messages;

-- Site-wide maintenance remains founder-only through the guarded server action.
drop policy if exists "Only admins can insert site settings" on public.site_settings;
drop policy if exists "Only admins can update site settings" on public.site_settings;

-- Remove legacy-admin branches from the permissive voice-room policies. The
-- restrictive guards below are also replaced to match the current role model.
drop policy if exists "Creators founder and admin delete public voice rooms" on public.voice_rooms;
create policy "Creators founder and staff delete own voice rooms"
on public.voice_rooms for delete to authenticated
using (
  public.current_verceti_role() = 'founder'::public.verceti_role
  or (public.is_verceti_staff() and created_by = auth.uid())
);

drop policy if exists "Creators founder and admin update public voice rooms" on public.voice_rooms;
create policy "Creators founder and staff update own voice rooms"
on public.voice_rooms for update to authenticated
using (
  public.current_verceti_role() = 'founder'::public.verceti_role
  or (public.is_verceti_staff() and created_by = auth.uid())
)
with check (
  public.current_verceti_role() = 'founder'::public.verceti_role
  or (public.is_verceti_staff() and created_by = auth.uid())
);

drop policy if exists radagov_voice_rooms_delete_guard on public.voice_rooms;
create policy radagov_voice_rooms_delete_guard
on public.voice_rooms as restrictive for delete to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or (public.is_verceti_staff() and created_by = auth.uid())
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
  )
);

drop policy if exists radagov_voice_rooms_update_guard on public.voice_rooms;
create policy radagov_voice_rooms_update_guard
on public.voice_rooms as restrictive for update to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or (public.is_verceti_staff() and created_by = auth.uid())
    or (
      public.radagov_has_section_access('voice', 'edit')
      and (is_hidden = false or public.radagov_has_section_access('voice', 'manage'))
    )
    or (
      public.radagov_has_section_access('streams', 'edit')
      and (is_hidden = false or public.radagov_has_section_access('streams', 'manage'))
    )
  )
)
with check (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or (public.is_verceti_staff() and created_by = auth.uid())
    or (
      public.radagov_has_section_access('voice', 'edit')
      and (is_hidden = false or public.radagov_has_section_access('voice', 'manage'))
    )
    or (
      public.radagov_has_section_access('streams', 'edit')
      and (is_hidden = false or public.radagov_has_section_access('streams', 'manage'))
    )
  )
);

-- Remove retired-admin storage policies; current staff and custom media
-- policies already provide the intended management access.
drop policy if exists "Management can delete media nwnf81_0" on storage.objects;
drop policy if exists "VERCETI media access" on storage.objects;
drop policy if exists "VERCETI media upload" on storage.objects;
