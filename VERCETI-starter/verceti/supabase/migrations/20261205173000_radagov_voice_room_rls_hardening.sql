-- Harden voice-room access against direct Supabase table writes.
-- Existing permissive member policies remain in place for legitimate reads,
-- while restrictive policies enforce the same privilege boundary as the API.

create policy radagov_voice_rooms_select_guard
on public.voice_rooms
as restrictive
for select
to authenticated
using (
  public.is_verceti_account_active()
  and (
    is_hidden = false
    or public.current_verceti_role() = 'founder'::public.verceti_role
    or (public.is_verceti_staff() and created_by = auth.uid())
    or private.is_voice_room_assigned(id, auth.uid())
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
  )
);

create policy radagov_voice_rooms_insert_guard
on public.voice_rooms
as restrictive
for insert
to authenticated
with check (
  public.is_verceti_account_active()
  and created_by = auth.uid()
  and (
    public.is_verceti_staff()
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
  )
);

create policy radagov_voice_rooms_update_guard
on public.voice_rooms
as restrictive
for update
to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or (public.is_verceti_staff() and created_by = auth.uid())
    or (public.current_verceti_role() = 'admin'::public.verceti_role and is_hidden = false)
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
    or (public.current_verceti_role() = 'admin'::public.verceti_role and is_hidden = false)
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

create policy radagov_voice_rooms_delete_guard
on public.voice_rooms
as restrictive
for delete
to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or (public.is_verceti_staff() and created_by = auth.uid())
    or (public.current_verceti_role() = 'admin'::public.verceti_role and is_hidden = false)
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
  )
);

-- The API only edits these three fields. Keep room identity and ownership
-- immutable to authenticated clients, even when they have edit permission.
revoke update on public.voice_rooms from authenticated;
grant update (name, max_participants, is_hidden) on public.voice_rooms to authenticated;

create or replace function public.radagov_guard_voice_room_sensitive_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if new.created_by is distinct from old.created_by
     and public.current_verceti_role() is distinct from 'founder'::public.verceti_role then
    raise exception 'Changing voice room ownership is forbidden';
  end if;

  if new.is_hidden is distinct from old.is_hidden
     and not (
       public.current_verceti_role() = 'founder'::public.verceti_role
       or public.radagov_has_section_access('voice', 'manage')
       or public.radagov_has_section_access('streams', 'manage')
       or (public.is_verceti_staff() and old.created_by = auth.uid())
     ) then
    raise exception 'Managing hidden voice rooms requires manage permission';
  end if;

  return new;
end;
$function$;

revoke all on function public.radagov_guard_voice_room_sensitive_fields() from public, anon, authenticated;

drop trigger if exists radagov_guard_voice_room_sensitive_fields on public.voice_rooms;
create trigger radagov_guard_voice_room_sensitive_fields
before update on public.voice_rooms
for each row
execute function public.radagov_guard_voice_room_sensitive_fields();

-- Room assignment writes are restricted to the founder, custom voice/stream
-- managers, or legacy staff managing a room they created.
create policy radagov_voice_assignments_insert_guard
on public.voice_room_assignments
as restrictive
for insert
to authenticated
with check (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
    or (
      public.is_verceti_staff()
      and exists (
        select 1 from public.voice_rooms r
        where r.id = room_id and r.created_by = auth.uid()
      )
    )
  )
);

create policy radagov_voice_assignments_update_guard
on public.voice_room_assignments
as restrictive
for update
to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
    or (
      public.is_verceti_staff()
      and exists (
        select 1 from public.voice_rooms r
        where r.id = room_id and r.created_by = auth.uid()
      )
    )
  )
)
with check (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
    or (
      public.is_verceti_staff()
      and exists (
        select 1 from public.voice_rooms r
        where r.id = room_id and r.created_by = auth.uid()
      )
    )
  )
);

create policy radagov_voice_assignments_delete_guard
on public.voice_room_assignments
as restrictive
for delete
to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.current_verceti_role() = 'founder'::public.verceti_role
    or public.radagov_has_section_access('voice', 'manage')
    or public.radagov_has_section_access('streams', 'manage')
    or (
      public.is_verceti_staff()
      and exists (
        select 1 from public.voice_rooms r
        where r.id = room_id and r.created_by = auth.uid()
      )
    )
  )
);
