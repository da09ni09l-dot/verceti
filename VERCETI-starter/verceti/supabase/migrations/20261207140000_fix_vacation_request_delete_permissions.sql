-- Allow authorized vacation managers to remove requests in any status.
-- The previous policies only allowed deletion after approval and the table grant omitted DELETE.
grant delete on table public.vacation_requests to authenticated;

drop policy if exists "Founder and leader can delete approved vacation requests" on public.vacation_requests;
drop policy if exists "Founders and leaders can delete approved vacation requests" on public.vacation_requests;
drop policy if exists "radagov_custom_vacation_delete" on public.vacation_requests;

create policy "RADA GOV vacation managers can delete requests"
on public.vacation_requests
for delete
to authenticated
using (
  public.current_verceti_role() in ('founder', 'leader')
  or public.radagov_has_section_access('vacation', 'manage')
);
