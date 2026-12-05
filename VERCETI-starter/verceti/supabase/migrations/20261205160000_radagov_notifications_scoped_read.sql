-- Notifications are personal records. A custom-role administrator with
-- notifications.view may read and mark as read only their own notifications,
-- without receiving membership-wide or cross-user notification access.

drop policy if exists approved_member_guard on public.notifications;

create policy radagov_notifications_select_guard
on public.notifications
as restrictive
for select
to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.is_verceti_member()
    or public.radagov_has_section_access('notifications', 'view')
  )
);

create policy radagov_notifications_update_guard
on public.notifications
as restrictive
for update
to authenticated
using (
  public.is_verceti_account_active()
  and (
    public.is_verceti_member()
    or public.radagov_has_section_access('notifications', 'view')
  )
)
with check (
  public.is_verceti_account_active()
  and (
    public.is_verceti_member()
    or public.radagov_has_section_access('notifications', 'view')
  )
);

create policy radagov_notifications_insert_guard
on public.notifications
as restrictive
for insert
to authenticated
with check (
  public.is_verceti_account_active()
  and public.is_verceti_member()
);
