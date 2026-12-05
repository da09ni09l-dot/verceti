-- Harden custom-role deletion against concurrent assignments and retain full permission diffs.
-- Existing role assignments are preserved; ON DELETE RESTRICT prevents cascading loss.

alter table public.radagov_user_roles
  drop constraint if exists radagov_user_roles_role_id_fkey;

alter table public.radagov_user_roles
  add constraint radagov_user_roles_role_id_fkey
  foreign key (role_id)
  references public.radagov_custom_roles(id)
  on delete restrict;

create or replace function public.radagov_save_custom_role(
  p_role_id uuid,
  p_name text,
  p_description text default '',
  p_permissions jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role_id uuid;
  v_item record;
  v_before_name text;
  v_before_description text;
  v_before_permissions jsonb := '{}'::jsonb;
  v_after_permissions jsonb := '{}'::jsonb;
begin
  if not public.radagov_can_manage_roles() then
    raise exception 'role_manager_only';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 48 then
    raise exception 'invalid_role_name';
  end if;
  if p_description is not null and char_length(p_description) > 240 then
    raise exception 'description_too_long';
  end if;
  if p_permissions is null or jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'invalid_permissions';
  end if;

  if p_role_id is null then
    insert into public.radagov_custom_roles(name, description, created_by)
    values (btrim(p_name), coalesce(p_description, ''), auth.uid())
    returning id into v_role_id;
  else
    select r.name, r.description
      into v_before_name, v_before_description
      from public.radagov_custom_roles r
      where r.id = p_role_id
      for update;

    if not found then
      raise exception 'role_not_found';
    end if;

    select coalesce(jsonb_object_agg(p.section_key, p.access_level), '{}'::jsonb)
      into v_before_permissions
      from public.radagov_role_permissions p
      where p.role_id = p_role_id;

    update public.radagov_custom_roles
      set name = btrim(p_name),
          description = coalesce(p_description, ''),
          updated_at = now()
      where id = p_role_id
      returning id into v_role_id;
  end if;

  -- Treat the submitted matrix as the complete desired state.
  delete from public.radagov_role_permissions
    where role_id = v_role_id
      and not (p_permissions ? section_key);

  for v_item in
    select key, value from jsonb_each_text(p_permissions)
  loop
    if v_item.key !~ '^[a-z][a-z0-9_-]{1,63}$'
       or v_item.value not in ('none', 'view', 'edit', 'manage') then
      raise exception 'invalid_permission_entry';
    end if;

    insert into public.radagov_role_permissions(role_id, section_key, access_level, updated_at)
    values (v_role_id, v_item.key, v_item.value, now())
    on conflict (role_id, section_key) do update
      set access_level = excluded.access_level,
          updated_at = now();
  end loop;

  select coalesce(jsonb_object_agg(p.section_key, p.access_level), '{}'::jsonb)
    into v_after_permissions
    from public.radagov_role_permissions p
    where p.role_id = v_role_id;

  insert into public.radagov_role_audit(actor_id, action, role_id, details)
  values (
    auth.uid(),
    case when p_role_id is null then 'create_role' else 'update_role' end,
    v_role_id,
    jsonb_build_object(
      'before',
      case when p_role_id is null then null else jsonb_build_object(
        'name', v_before_name,
        'description', v_before_description,
        'permissions', v_before_permissions
      ) end,
      'after',
      jsonb_build_object(
        'name', btrim(p_name),
        'description', coalesce(p_description, ''),
        'permissions', v_after_permissions
      )
    )
  );

  return v_role_id;
end;
$$;

revoke all on function public.radagov_save_custom_role(uuid, text, text, jsonb) from public, anon;
grant execute on function public.radagov_save_custom_role(uuid, text, text, jsonb) to authenticated;
