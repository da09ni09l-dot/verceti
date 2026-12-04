-- Align database authorization with the founder/leader checks in vacation/actions.ts.
drop policy if exists "Leaders and admins can delete vacation requests" on public.vacation_requests;
drop policy if exists "Founders and leaders can delete approved vacation requests" on public.vacation_requests;

create policy "Founders and leaders can delete approved vacation requests"
on public.vacation_requests
for delete
to authenticated
using (
  public.current_verceti_role() in ('founder', 'leader')
  and status = 'approved'
);
