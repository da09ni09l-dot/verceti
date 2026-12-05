-- Explicit initial RADAGOV document-management grant for the user-designated main administrator.
-- The main-admin flag alone does not grant section access; this is a separate, auditable role assignment.
do $$
declare v_role_id uuid;
begin
 if not exists(select 1 from public.profiles where id='789483fd-907e-431d-87f4-dcafe2a809d8'::uuid and is_banned=false) then
  raise notice 'RADAGOV initial administrator profile is not present; skipping document role seed';
  return;
 end if;
 insert into public.radagov_custom_roles(name,description,created_by)
 values('Адміністратор документообігу','Повне керування документами, підписами та погодженнями RADAGOV.','789483fd-907e-431d-87f4-dcafe2a809d8'::uuid)
 on conflict(normalized_name) do nothing;
 select id into v_role_id from public.radagov_custom_roles where normalized_name='адміністратор документообігу';
 insert into public.radagov_role_permissions(role_id,section_key,access_level)
 values(v_role_id,'documents','manage')
 on conflict(role_id,section_key) do nothing;
 insert into public.radagov_user_roles(user_id,role_id,assigned_by)
 values('789483fd-907e-431d-87f4-dcafe2a809d8'::uuid,v_role_id,'789483fd-907e-431d-87f4-dcafe2a809d8'::uuid)
 on conflict(user_id,role_id) do nothing;
 insert into public.radagov_role_audit(actor_id,action,role_id,target_user_id,details)
 select '789483fd-907e-431d-87f4-dcafe2a809d8'::uuid,'bootstrap_document_admin_role',v_role_id,
        '789483fd-907e-431d-87f4-dcafe2a809d8'::uuid,
        '{"source":"initial RADAGOV setup","documents_access":"manage"}'::jsonb
 where not exists(select 1 from public.radagov_role_audit where action='bootstrap_document_admin_role' and role_id=v_role_id);
end $$;
