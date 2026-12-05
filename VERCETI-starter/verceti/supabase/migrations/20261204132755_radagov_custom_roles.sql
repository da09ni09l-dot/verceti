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
      -- The main administrator manages custom roles but receives no implicit
      -- access to portal sections. Section access must come from an assigned
      -- custom role; founder remains the immutable developer authority.
      public.current_verceti_role() = 'founder'::public.verceti_role
      or (select level from granted) >= (select level from required)
    );
$$;

revoke all on function public.radagov_has_section_access(text, text) from public, anon;
grant execute on function public.radagov_has_section_access(text, text) to authenticated;


-- ------------------------------------------------------------
-- Custom-role integration with existing community RLS boundaries
-- These policies extend only the named section; developer-only
-- operations (system roles, main-admin designation, maintenance)
-- remain protected by their existing founder checks.
-- ------------------------------------------------------------

-- News: a custom news viewer can read; only a manager can write.
drop policy if exists approved_member_or_staff_guard on public.news;
create policy approved_member_or_staff_guard on public.news
  as restrictive for all to authenticated
  using (
    public.is_verceti_member()
    or public.is_verceti_staff()
    or public.radagov_has_section_access('news', 'view')
  )
  with check (
    public.is_verceti_member()
    or public.is_verceti_staff()
    or public.radagov_has_section_access('news', 'edit')
  );
create policy radagov_custom_news_insert on public.news
  for insert to authenticated
  with check (
    public.radagov_has_section_access('news', 'manage')
    and created_by = auth.uid()
  );
create policy radagov_custom_news_update on public.news
  for update to authenticated
  using (public.radagov_has_section_access('news', 'edit'))
  with check (public.radagov_has_section_access('news', 'edit'));
create policy radagov_custom_news_delete on public.news
  for delete to authenticated
  using (public.radagov_has_section_access('news', 'manage'));

-- Community rules.
drop policy if exists approved_member_guard on public.community_rules;
create policy approved_member_guard on public.community_rules
  as restrictive for all to authenticated
  using (
    public.is_verceti_member()
    or public.is_verceti_staff()
    or public.radagov_has_section_access('rules', 'view')
  )
  with check (
    public.is_verceti_member()
    or public.is_verceti_staff()
    or public.radagov_has_section_access('rules', 'edit')
  );
create policy radagov_custom_rules_insert on public.community_rules
  for insert to authenticated
  with check (public.radagov_has_section_access('rules', 'manage'));
create policy radagov_custom_rules_update on public.community_rules
  for update to authenticated
  using (public.radagov_has_section_access('rules', 'edit'))
  with check (public.radagov_has_section_access('rules', 'edit'));
create policy radagov_custom_rules_delete on public.community_rules
  for delete to authenticated
  using (public.radagov_has_section_access('rules', 'manage'));

-- Tests and test administration data.
drop policy if exists approved_member_guard on public.tests;
create policy approved_member_guard on public.tests
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'manage')
  );
drop policy if exists approved_member_guard on public.test_questions;
create policy approved_member_guard on public.test_questions
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'manage')
  );
drop policy if exists approved_member_guard on public.test_answers;
create policy approved_member_guard on public.test_answers
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'manage')
  );
drop policy if exists approved_member_guard on public.test_permissions;
create policy approved_member_guard on public.test_permissions
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'manage')
  );
drop policy if exists approved_member_guard on public.test_results;
create policy approved_member_guard on public.test_results
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('tests', 'manage')
  );
create policy radagov_custom_tests_manage on public.tests
  for all to authenticated
  using (public.radagov_has_section_access('tests', 'manage'))
  with check (public.radagov_has_section_access('tests', 'manage'));
create policy radagov_custom_test_questions_manage on public.test_questions
  for all to authenticated
  using (public.radagov_has_section_access('tests', 'manage'))
  with check (public.radagov_has_section_access('tests', 'manage'));
create policy radagov_custom_test_answers_manage on public.test_answers
  for all to authenticated
  using (public.radagov_has_section_access('tests', 'manage'))
  with check (public.radagov_has_section_access('tests', 'manage'));
create policy radagov_custom_test_permissions_manage on public.test_permissions
  for all to authenticated
  using (public.radagov_has_section_access('tests', 'manage'))
  with check (public.radagov_has_section_access('tests', 'manage'));
create policy radagov_custom_test_results_read on public.test_results
  for select to authenticated
  using (public.radagov_has_section_access('tests', 'view'));

-- Forms: allow a section viewer to read submissions/questions, but
-- review/assignment rules remain enforced by the SECURITY DEFINER RPC below.
create policy radagov_custom_forms_read on public.applications
  for select to authenticated
  using (public.radagov_has_section_access('forms', 'view'));
create policy radagov_custom_forms_questions_read on public.application_questions
  for select to authenticated
  using (public.radagov_has_section_access('forms', 'manage'));

create or replace function public.review_application(
  p_application_id uuid,
  p_status public.application_status,
  p_note text default null,
  p_assigned_role public.verceti_role default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reviewer_role public.verceti_role;
  v_user_id uuid;
  v_old_role public.verceti_role;
  v_custom_editor boolean;
begin
  v_reviewer_role := public.current_verceti_role();
  v_custom_editor := public.radagov_has_section_access('forms', 'edit');

  if auth.uid() is null or (
    not coalesce(v_reviewer_role = any(array[
      'founder'::public.verceti_role,
      'leader'::public.verceti_role,
      'moderator'::public.verceti_role
    ]), false) and not v_custom_editor
  ) then
    raise exception 'Insufficient permissions';
  end if;

  -- Custom form managers may review only; assigning system roles
  -- remains restricted to the existing founder/leader workflow.
  if p_assigned_role is not null and (
    v_reviewer_role is null or v_reviewer_role not in (
      'founder'::public.verceti_role, 'leader'::public.verceti_role
    )
  ) then
    raise exception 'Role assignment requires founder or leader';
  end if;

  if p_status not in ('approved', 'rejected', 'needs_changes') then
    raise exception 'Invalid review status';
  end if;

  select a.user_id into v_user_id
  from public.applications a
  where a.id = p_application_id and a.status = 'pending'
  for update;

  if not found then raise exception 'Pending application not found'; end if;
  if v_user_id = auth.uid() then raise exception 'You cannot review your own application'; end if;

  if p_assigned_role is not null and p_status <> 'approved' then
    raise exception 'A role can only be assigned when approved';
  end if;

  if p_assigned_role in ('founder'::public.verceti_role, 'admin'::public.verceti_role) then
    raise exception 'Protected roles can only be assigned by the founder';
  end if;

  if p_assigned_role is not null and v_reviewer_role = 'moderator'::public.verceti_role then
    raise exception 'Moderator cannot assign roles';
  end if;

  update public.applications
  set status = p_status,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      assigned_role = p_assigned_role,
      reviewer_note = p_note
  where id = p_application_id;

  if p_assigned_role is not null then
    select p.role into v_old_role
    from public.profiles p
    where p.id = v_user_id
    for update;

    if v_old_role in ('founder'::public.verceti_role, 'admin'::public.verceti_role) then
      raise exception 'founder_role_protected';
    end if;

    if v_old_role is distinct from p_assigned_role then
      update public.profiles set role = p_assigned_role where id = v_user_id;
      insert into public.role_history(member_id, changed_by, old_role, new_role, reason)
      values (v_user_id, auth.uid(), v_old_role, p_assigned_role, p_note);
    end if;
  end if;
end;
$$;

revoke all on function public.review_application(uuid, public.application_status, text, public.verceti_role) from public, anon;
grant execute on function public.review_application(uuid, public.application_status, text, public.verceti_role) to authenticated;


-- Vacation management section.
create policy radagov_custom_vacation_read on public.vacation_requests
  for select to authenticated
  using (public.radagov_has_section_access('vacation', 'view'));
create policy radagov_custom_vacation_update on public.vacation_requests
  for update to authenticated
  using (public.radagov_has_section_access('vacation', 'edit'))
  with check (
    public.radagov_has_section_access('vacation', 'edit')
    and reviewed_by = auth.uid()
    and reviewed_at is not null
    and status in ('approved', 'rejected')
  );
create policy radagov_custom_vacation_delete on public.vacation_requests
  for delete to authenticated
  using (
    public.radagov_has_section_access('vacation', 'manage')
    and status = 'approved'
  );


-- Statistics and moderation records.
drop policy if exists approved_member_guard on public.disciplinary_actions;
create policy approved_member_guard on public.disciplinary_actions
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('stats', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('stats', 'manage')
  );
create policy radagov_custom_disciplinary_read on public.disciplinary_actions
  for select to authenticated
  using (public.radagov_has_section_access('stats', 'view'));
create policy radagov_custom_disciplinary_create on public.disciplinary_actions
  for insert to authenticated
  with check (
    public.radagov_has_section_access('stats', 'manage')
    and issued_by = auth.uid()
  );

drop policy if exists approved_member_guard on public.member_activity;
create policy approved_member_guard on public.member_activity
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('activity', 'view')
    or public.radagov_has_section_access('stats', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('activity', 'manage')
    or public.radagov_has_section_access('stats', 'manage')
  );
create policy radagov_custom_activity_read on public.member_activity
  for select to authenticated
  using (
    public.radagov_has_section_access('activity', 'view')
    or public.radagov_has_section_access('stats', 'view')
  );

drop policy if exists approved_member_guard on public.role_history;
create policy approved_member_guard on public.role_history
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('stats', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('stats', 'manage')
  );
create policy radagov_custom_role_history_read on public.role_history
  for select to authenticated
  using (public.radagov_has_section_access('stats', 'view'));


-- Rewards section: section managers can manage shared prizes.
drop policy if exists approved_member_or_staff_guard on public.rewards_prizes;
create policy approved_member_or_staff_guard on public.rewards_prizes
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('rewards', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('rewards', 'manage')
  );
create policy radagov_custom_rewards_insert on public.rewards_prizes
  for insert to authenticated
  with check (
    public.radagov_has_section_access('rewards', 'manage')
    and created_by = auth.uid()
  );
create policy radagov_custom_rewards_update on public.rewards_prizes
  for update to authenticated
  using (public.radagov_has_section_access('rewards', 'manage'))
  with check (public.radagov_has_section_access('rewards', 'manage'));
create policy radagov_custom_rewards_delete on public.rewards_prizes
  for delete to authenticated
  using (public.radagov_has_section_access('rewards', 'manage'));


-- Products: editors can modify any published product; delete remains a manage-level action.
create policy radagov_custom_products_update on public.community_products
  for update to authenticated
  using (public.radagov_has_section_access('products', 'edit'))
  with check (public.radagov_has_section_access('products', 'edit'));
create policy radagov_custom_products_delete on public.community_products
  for delete to authenticated
  using (public.radagov_has_section_access('products', 'manage'));

-- Workshop: editors may update/cancel bookings across the schedule.
create policy radagov_custom_workshop_update on public.workshop_bookings
  for update to authenticated
  using (public.radagov_has_section_access('workshop', 'edit'))
  with check (public.radagov_has_section_access('workshop', 'edit'));
create policy radagov_custom_workshop_delete on public.workshop_bookings
  for delete to authenticated
  using (public.radagov_has_section_access('workshop', 'edit'));


-- Voice rooms and assignments. Section view is limited to visible rooms;
-- hidden rooms still require assignment, founder authority, or manage.
drop policy if exists approved_member_guard on public.voice_rooms;
create policy approved_member_guard on public.voice_rooms
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or (public.radagov_has_section_access('voice', 'view') or public.radagov_has_section_access('streams', 'view'))
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or (public.radagov_has_section_access('voice', 'edit') or public.radagov_has_section_access('streams', 'edit'))
  );
drop policy if exists voice_rooms_active_member_guard on public.voice_rooms;
create policy voice_rooms_active_member_guard on public.voice_rooms
  as restrictive for all to authenticated
  using (
    public.is_verceti_account_active()
    and (
      public.is_verceti_member() or public.is_verceti_staff()
      or (public.radagov_has_section_access('voice', 'view') or public.radagov_has_section_access('streams', 'view'))
    )
  )
  with check (
    public.is_verceti_account_active()
    and (
      public.is_verceti_member() or public.is_verceti_staff()
      or (public.radagov_has_section_access('voice', 'edit') or public.radagov_has_section_access('streams', 'edit'))
    )
  );
drop policy if exists "Members can view visible or permitted hidden voice rooms" on public.voice_rooms;
create policy "Members can view visible or permitted hidden voice rooms" on public.voice_rooms
  for select to authenticated
  using (
    is_hidden = false
    or current_verceti_role() = 'founder'::public.verceti_role
    or (
      is_verceti_staff()
      and created_by = (select auth.uid())
    )
    or private.is_voice_room_assigned(id, (select auth.uid()))
    or (public.radagov_has_section_access('voice', 'manage') or public.radagov_has_section_access('streams', 'manage'))
  );
create policy radagov_custom_voice_insert on public.voice_rooms
  for insert to authenticated
  with check (
    (public.radagov_has_section_access('voice', 'manage') or public.radagov_has_section_access('streams', 'manage'))
    and created_by = auth.uid()
  );
create policy radagov_custom_voice_update on public.voice_rooms
  for update to authenticated
  using ((public.radagov_has_section_access('voice', 'edit') or public.radagov_has_section_access('streams', 'edit')))
  with check ((public.radagov_has_section_access('voice', 'edit') or public.radagov_has_section_access('streams', 'edit')));
create policy radagov_custom_voice_delete on public.voice_rooms
  for delete to authenticated
  using ((public.radagov_has_section_access('voice', 'manage') or public.radagov_has_section_access('streams', 'manage')));
create policy radagov_custom_voice_assignments on public.voice_room_assignments
  for all to authenticated
  using ((public.radagov_has_section_access('voice', 'manage') or public.radagov_has_section_access('streams', 'manage')))
  with check ((public.radagov_has_section_access('voice', 'manage') or public.radagov_has_section_access('streams', 'manage')));


-- Chat: view exposes public groups/messages; edit can post; manage controls groups.
create policy radagov_custom_chat_groups_read on public.chat_groups
  for select to authenticated
  using (
    public.radagov_has_section_access('chat', 'view')
    and (
      is_private = false
      or public.radagov_has_section_access('chat', 'manage')
      or exists (
        select 1 from public.chat_group_members m
        where m.group_id = chat_groups.id and m.user_id = auth.uid()
      )
    )
  );
create policy radagov_custom_chat_groups_insert on public.chat_groups
  for insert to authenticated
  with check (
    public.radagov_has_section_access('chat', 'manage')
    and created_by = auth.uid()
  );
create policy radagov_custom_chat_groups_update on public.chat_groups
  for update to authenticated
  using (public.radagov_has_section_access('chat', 'manage'))
  with check (public.radagov_has_section_access('chat', 'manage'));
create policy radagov_custom_chat_groups_delete on public.chat_groups
  for delete to authenticated
  using (public.radagov_has_section_access('chat', 'manage'));

drop policy if exists approved_member_or_staff_guard on public.chat_messages;
create policy approved_member_or_staff_guard on public.chat_messages
  as restrictive for all to authenticated
  using (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('chat', 'view')
  )
  with check (
    public.is_verceti_member() or public.is_verceti_staff()
    or public.radagov_has_section_access('chat', 'edit')
  );
create policy radagov_custom_chat_messages_read on public.chat_messages
  for select to authenticated
  using (
    public.radagov_has_section_access('chat', 'view')
    and (
      group_id is null
      or exists (
        select 1 from public.chat_groups g
        where g.id = chat_messages.group_id
          and (
            g.is_private = false
            or public.radagov_has_section_access('chat', 'manage')
            or exists (
              select 1 from public.chat_group_members m
              where m.group_id = g.id and m.user_id = auth.uid()
            )
          )
      )
    )
  );
create policy radagov_custom_chat_messages_insert on public.chat_messages
  for insert to authenticated
  with check (
    public.radagov_has_section_access('chat', 'edit')
    and user_id = auth.uid()
    and length(trim(content)) between 1 and 2000
    and (
      group_id is null
      or exists (
        select 1 from public.chat_groups g
        where g.id = chat_messages.group_id
          and (
            g.is_private = false
            or public.radagov_has_section_access('chat', 'manage')
            or exists (
              select 1 from public.chat_group_members m
              where m.group_id = g.id and m.user_id = auth.uid()
            )
          )
      )
    )
  );
create policy radagov_custom_chat_messages_update on public.chat_messages
  for update to authenticated
  using (public.radagov_has_section_access('chat', 'manage'))
  with check (public.radagov_has_section_access('chat', 'manage'));
create policy radagov_custom_chat_messages_delete on public.chat_messages
  for delete to authenticated
  using (public.radagov_has_section_access('chat', 'manage'));

create policy radagov_custom_chat_group_members_read on public.chat_group_members
  for select to authenticated
  using (public.radagov_has_section_access('chat', 'manage'));
create policy radagov_custom_chat_group_members_insert on public.chat_group_members
  for insert to authenticated
  with check (
    public.radagov_has_section_access('chat', 'manage')
    and added_by = auth.uid()
  );
create policy radagov_custom_chat_group_members_delete on public.chat_group_members
  for delete to authenticated
  using (public.radagov_has_section_access('chat', 'manage'));


-- Music: section viewers can access shared library/recommendations;
-- section managers can administer the shared playlist and review recommendations.
drop policy if exists approved_member_guard on public.music_tracks;
create policy approved_member_guard on public.music_tracks
  as restrictive for all to authenticated
  using (
    public.is_verceti_member()
    or public.radagov_has_section_access('music', 'view')
  )
  with check (
    public.is_verceti_member()
    or public.radagov_has_section_access('music', 'edit')
  );
create policy radagov_custom_shared_music_insert on public.music_tracks
  for insert to authenticated
  with check (
    public.radagov_has_section_access('music', 'manage')
    and playlist_type = 'shared'
    and user_id is null
    and created_by = auth.uid()
  );
create policy radagov_custom_shared_music_update on public.music_tracks
  for update to authenticated
  using (
    public.radagov_has_section_access('music', 'manage')
    and playlist_type = 'shared'
  )
  with check (
    public.radagov_has_section_access('music', 'manage')
    and playlist_type = 'shared'
    and user_id is null
  );
create policy radagov_custom_shared_music_delete on public.music_tracks
  for delete to authenticated
  using (
    public.radagov_has_section_access('music', 'manage')
    and playlist_type = 'shared'
  );

drop policy if exists approved_member_guard on public.music_recommendations;
create policy approved_member_guard on public.music_recommendations
  as restrictive for all to authenticated
  using (
    public.is_verceti_member()
    or public.radagov_has_section_access('music', 'view')
  )
  with check (
    public.is_verceti_member()
    or public.radagov_has_section_access('music', 'edit')
  );
create policy radagov_custom_music_recommendations_read on public.music_recommendations
  for select to authenticated
  using (public.radagov_has_section_access('music', 'view'));
create policy radagov_custom_music_recommendations_update on public.music_recommendations
  for update to authenticated
  using (public.radagov_has_section_access('music', 'manage'))
  with check (public.radagov_has_section_access('music', 'manage'));


-- Media storage: explicit section grants for management albums.
create policy radagov_custom_media_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'verceti-media'
    and (storage.foldername(name))[1] = any(array['management-photos', 'management-videos'])
    and public.radagov_has_section_access('media', 'view')
  );
create policy radagov_custom_media_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'verceti-media'
    and (storage.foldername(name))[1] = any(array['management-photos', 'management-videos'])
    and public.radagov_has_section_access('media', 'manage')
  );
create policy radagov_custom_media_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'verceti-media'
    and (storage.foldername(name))[1] = any(array['management-photos', 'management-videos'])
    and public.radagov_has_section_access('media', 'manage')
  );
