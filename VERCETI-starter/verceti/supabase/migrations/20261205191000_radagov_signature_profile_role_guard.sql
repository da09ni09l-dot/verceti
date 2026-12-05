-- Keep personal signature-profile writes behind the RADAGOV documents edit permission.
drop policy if exists "RADAGOV manage own signature profile" on public.radagov_document_signature_profiles;
create policy "RADAGOV manage own signature profile" on public.radagov_document_signature_profiles
for all to authenticated
using(user_id=auth.uid() and public.radagov_has_section_access('documents','edit'))
with check(user_id=auth.uid() and public.radagov_has_section_access('documents','edit'));
