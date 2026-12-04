-- RADAGOV custom roles and section permissions.
-- This migration is additive: it does not alter existing profiles.role values
-- or grant the main-administrator capability to any account automatically.

create table if not exists public.radagov_role_admin_settings (
  id boolean primary key default true check (id = true),
  main_admin_id uuid null references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null
);

create table if not exists public.radagov_custom_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text generated always as (lower(btrim(name))) stored,
  description text not null default '',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint radagov_custom_roles_name_length check (char_length(btrim(name)) between 2 and 48),
  constraint radagov_custom_roles_name_unique unique (normalized_name)
);

create table if not exists public.radagov_role_permissions (
  role_id uuid not null references public.radagov_custom_roles(id) on delete cascade,
  section_key text not null check (section_key ~ '^[a-z][a-z0-9_-]{1,63}$'),
  access_level text not null check (access_level in ('none', 'view', 'edit', 'manage')),
  updated_at timestamptz not null default now(),
  primary key (role_id, section_key)
);

create table if not exists public.radagov_user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.radagov_custom_roles(id) on delete cascade,
  assigned_by uuid not null references auth.users(id),
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table if not exists public.radagov_role_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id),
  action text not null,
  role_id uuid null,
  target_user_id uuid null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.radagov_role_admin_settings enable row level security;
alter table public.radagov_custom_roles enable row level security;
alter table public.radagov_role_permissions enable row level security;
alter table public.radagov_user_roles enable row level security;
alter table public.radagov_role_audit enable row level security;

create or replace function public.radagov_can_manage_roles()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.is_verceti_account_active()
    and (
      public.current_verceti_role() = 'founder'::public.verceti_role
      or exists (
        select 1 from public.radagov_role_admin_settings s
        where s.id = true and s.main_admin_id = auth.uid()
      )
    );
$$;

revoke all on function public.radagov_can_manage_roles() from public, anon;
grant execute on function public.radagov_can_manage_roles() to authenticated;

create policy "Role managers read RADAGOV role settings"
on public.radagov_role_admin_settings for select to authenticated
using (public.radagov_can_manage_roles());
create policy "Role managers read RADAGOV custom roles"
on public.radagov_custom_roles for select to authenticated
using (public.radagov_can_manage_roles());
create policy "Role managers read RADAGOV role permissions"
on public.radagov_role_permissions for select to authenticated
using (public.radagov_can_manage_roles());
create policy "Role managers read RADAGOV user roles"
on public.radagov_user_roles for select to authenticated
using (public.radagov_can_manage_roles());
create policy "Role managers read RADAGOV role audit"
on public.radagov_role_audit for select to authenticated
using (public.radagov_can_manage_roles());

-- Only the protected developer/founder can designate or replace the main admin.
create or replace function public.radagov_set_main_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.current_verceti_role() <> 'founder'::public.verceti_role then
    raise exception 'founder_only';
  end if;
  if p_user_id is not null and not exists (
    select 1 from public.profiles p where p.id = p_user_id and p.is_banned = false
  ) then
    raise exception 'active_profile_required';
  end if;
  insert into public.radagov_role_admin_settings(id, main_admin_id, updated_at, updated_by)
  values (true, p_user_id, now(), auth.uid())
  on conflict (id) do update
    set main_admin_id = excluded.main_admin_id,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;
  insert into public.radagov_role_audit(actor_id, action, target_user_id)
  values (auth.uid(), 'set_main_admin', p_user_id);
end;
$$;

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
begin
  if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 48 then raise exception 'invalid_role_name'; end if;
  if p_description is not null and char_length(p_description) > 240 then raise exception 'description_too_long'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions) <> 'object' then raise exception 'invalid_permissions'; end if;

  if p_role_id is null then
    insert into public.radagov_custom_roles(name, description, created_by)
    values (btrim(p_name), coalesce(p_description, ''), auth.uid())
    returning id into v_role_id;
  else
    update public.radagov_custom_roles
      set name = btrim(p_name), description = coalesce(p_description, ''), updated_at = now()
      where id = p_role_id
      returning id into v_role_id;
    if v_role_id is null then raise exception 'role_not_found'; end if;
  end if;

  -- Treat the submitted matrix as the complete desired state so revoked permissions are removed.
  delete from public.radagov_role_permissions
  where role_id = v_role_id and not (p_permissions ? section_key);

  for v_item in select key, value from jsonb_each_text(p_permissions)
  loop
    if v_item.key !~ '^[a-z][a-z0-9_-]{1,63}$'
       or v_item.value not in ('none', 'view', 'edit', 'manage') then
      raise exception 'invalid_permission_entry';
    end if;
    insert into public.radagov_role_permissions(role_id, section_key, access_level, updated_at)
    values (v_role_id, v_item.key, v_item.value, now())
    on conflict (role_id, section_key) do update
      set access_level = excluded.access_level, updated_at = now();
  end loop;

  insert into public.radagov_role_audit(actor_id, action, role_id, details)
  values (auth.uid(), case when p_role_id is null then 'create_role' else 'update_role' end,
          v_role_id, jsonb_build_object('name', btrim(p_name)));
  return v_role_id;
end;
$$;

create or replace function public.radagov_delete_custom_role(p_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
  if not exists (select 1 from public.radagov_custom_roles where id = p_role_id) then
    raise exception 'role_not_found';
  end if;
  -- Never cascade away active assignments: require managers to unassign members first.
  if exists (select 1 from public.radagov_user_roles where role_id = p_role_id) then
    raise exception 'role_has_assignments';
  end if;
  insert into public.radagov_role_audit(actor_id, action, role_id)
  values (auth.uid(), 'delete_role', p_role_id);
  delete from public.radagov_custom_roles where id = p_role_id;
end;
$$;

create or replace function public.radagov_assign_custom_role(p_user_id uuid, p_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
  if not exists (
    select 1 from public.profiles where id = p_user_id and is_banned = false
  ) then raise exception 'active_profile_required'; end if;
  if not exists (select 1 from public.radagov_custom_roles where id = p_role_id) then raise exception 'role_not_found'; end if;
  insert into public.radagov_user_roles(user_id, role_id, assigned_by)
  values (p_user_id, p_role_id, auth.uid())
  on conflict (user_id, role_id) do nothing;
  insert into public.radagov_role_audit(actor_id, action, role_id, target_user_id)
  values (auth.uid(), 'assign_role', p_role_id, p_user_id);
end;
$$;

create or replace function public.radagov_unassign_custom_role(p_user_id uuid, p_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
  delete from public.radagov_user_roles where user_id = p_user_id and role_id = p_role_id;
  insert into public.radagov_role_audit(actor_id, action, role_id, target_user_id)
  values (auth.uid(), 'unassign_role', p_role_id, p_user_id);
end;
$$;

create or replace function public.radagov_list_custom_roles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.radagov_can_manage_roles() then
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id, 'name', r.name, 'description', r.description,
          'created_at', r.created_at, 'permissions', coalesce((
            select jsonb_object_agg(p.section_key, p.access_level)
            from public.radagov_role_permissions p where p.role_id = r.id
          ), '{}'::jsonb)
        ) order by r.created_at desc
      ) from public.radagov_custom_roles r
    ), '[]'::jsonb)
  else '[]'::jsonb end;
$$;

revoke all on function public.radagov_set_main_admin(uuid) from public, anon;
revoke all on function public.radagov_save_custom_role(uuid, text, text, jsonb) from public, anon;
revoke all on function public.radagov_delete_custom_role(uuid) from public, anon;
revoke all on function public.radagov_assign_custom_role(uuid, uuid) from public, anon;
revoke all on function public.radagov_unassign_custom_role(uuid, uuid) from public, anon;
revoke all on function public.radagov_list_custom_roles() from public, anon;
grant execute on function public.radagov_set_main_admin(uuid) to authenticated;
grant execute on function public.radagov_save_custom_role(uuid, text, text, jsonb) to authenticated;
grant execute on function public.radagov_delete_custom_role(uuid) to authenticated;
grant execute on function public.radagov_assign_custom_role(uuid, uuid) to authenticated;
grant execute on function public.radagov_unassign_custom_role(uuid, uuid) to authenticated;
grant execute on function public.radagov_list_custom_roles() to authenticated;

comment on table public.radagov_custom_roles is 'RADAGOV custom roles; protected founder role remains in profiles.role.';
comment on table public.radagov_role_permissions is 'Section-level permissions: none, view, edit, manage.';

create or replace function public.radagov_list_role_members()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.radagov_can_manage_roles() then coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'role', p.role::text, 'is_banned', p.is_banned) order by p.nickname)
    from public.profiles p
  ), '[]'::jsonb) else '[]'::jsonb end;
$$;

create or replace function public.radagov_list_role_assignments()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.radagov_can_manage_roles() then coalesce((
    select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'role_id', a.role_id) order by a.assigned_at desc)
    from public.radagov_user_roles a
  ), '[]'::jsonb) else '[]'::jsonb end;
$$;

revoke all on function public.radagov_list_role_members() from public, anon;
revoke all on function public.radagov_list_role_assignments() from public, anon;
grant execute on function public.radagov_list_role_members() to authenticated;
grant execute on function public.radagov_list_role_assignments() to authenticated;

-- Central authorization primitive for subsequent route/action/RLS adoption.
-- Multiple assigned custom roles are additive: the strongest level wins.
create or replace function public.radagov_has_section_access(
  p_section_key text,
  p_required_level text default 'view'
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with required as (
    -- "none" is a stored grant, never a valid access requirement.
    select case p_required_level
      when 'view' then 1 when 'edit' then 2 when 'manage' then 3 else 99 end as level
  ), granted as (
    select coalesce(max(case p.access_level
      when 'none' then 0 when 'view' then 1 when 'edit' then 2 when 'manage' then 3 else 0 end), 0) as level
    from public.radagov_user_roles a
    join public.radagov_role_permissions p on p.role_id = a.role_id
    where a.user_id = auth.uid() and p.section_key = p_section_key
  )
  select auth.uid() is not null
    and public.is_verceti_account_active()
    and (
      public.current_verceti_role() = 'founder'::public.verceti_role
      or exists (select 1 from public.radagov_role_admin_settings s where s.id = true and s.main_admin_id = auth.uid())
      or (select level from granted) >= (select level from required)
    );
$$;

revoke all on function public.radagov_has_section_access(text, text) from public, anon;
grant execute on function public.radagov_has_section_access(text, text) to authenticated;
