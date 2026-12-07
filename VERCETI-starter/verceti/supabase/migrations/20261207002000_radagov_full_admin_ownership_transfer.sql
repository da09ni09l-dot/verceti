-- Transfer the complete in-portal administrator entitlement set with founder ownership.
-- The recipient inherits the outgoing founder's custom role assignments and main-admin slot.
-- The outgoing founder becomes President without retaining those founder/admin entitlements.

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
    select case p_required_level
      when 'view' then 1
      when 'edit' then 2
      when 'manage' then 3
      else 99
    end as level
  ),
  granted as (
    select coalesce(max(case permission.access_level
      when 'none' then 0
      when 'view' then 1
      when 'edit' then 2
      when 'manage' then 3
      else 0
    end), 0) as level
    from public.radagov_user_roles assignment
    join public.radagov_role_permissions permission
      on permission.role_id = assignment.role_id
    where assignment.user_id = (select auth.uid())
      and permission.section_key = p_section_key
  )
  select
    (select auth.uid()) is not null
    and exists (
      select 1 from public.profiles profile
      where profile.id = (select auth.uid())
        and coalesce(profile.is_banned, false) = false
    )
    and (
      exists (
        select 1 from public.profiles profile
        where profile.id = (select auth.uid())
          and profile.role::text = 'founder'
          and coalesce(profile.is_banned, false) = false
      )
      or exists (
        select 1 from public.radagov_role_admin_settings settings
        where settings.id = true
          and settings.main_admin_id = (select auth.uid())
      )
      or (select level from granted) >= (select level from required)
    );
$$;

create or replace function public.radagov_protect_reserved_role_assignments()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'radagov_user_roles' and tg_op = 'DELETE' then
    if old.user_id in (
      '00ae225f-e83b-4631-b05c-fa24d65a31df'::uuid,
      '789483fd-907e-431d-87f4-dcafe2a809d8'::uuid
    ) and not exists (
      select 1
      from public.radagov_ownership_transfers transfer
      join public.radagov_user_roles inherited
        on inherited.user_id = transfer.target_user_id
       and inherited.role_id = old.role_id
      where transfer.requester_id = old.user_id
        and transfer.status = 'pending'
    ) then
      raise exception 'This account has a protected RADAGOV role assignment; it cannot be removed outside an accepted ownership transfer.';
    end if;
  elsif tg_table_name = 'radagov_custom_roles' and tg_op = 'DELETE' then
    if old.id in (
      '10e230fb-67a7-4c19-8a91-ee5be7d66411'::uuid,
      'e3146db3-edb3-4327-ac10-9a02853c9ba9'::uuid
    ) then
      raise exception 'This RADAGOV system role is protected and cannot be deleted.';
    end if;
  end if;
  return old;
end;
$$;

create or replace function public.radagov_respond_ownership_transfer(
  p_transfer_id uuid,
  p_accept boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_transfer public.radagov_ownership_transfers%rowtype;
  v_requester_role text;
  v_target_banned boolean;
  v_target_old_role public.verceti_role;
  v_founder_count integer;
begin
  if v_actor is null then
    raise exception 'authentication_required';
  end if;

  select * into v_transfer
  from public.radagov_ownership_transfers
  where id = p_transfer_id
  for update;

  if not found or v_transfer.target_user_id <> v_actor then
    raise exception 'transfer_not_found';
  end if;

  if v_transfer.status <> 'pending' then
    raise exception 'transfer_not_pending';
  end if;

  select role::text into v_requester_role
  from public.profiles
  where id = v_transfer.requester_id
  for update;

  if v_requester_role is distinct from 'founder' then
    raise exception 'requester_no_longer_founder';
  end if;

  select coalesce(is_banned, false), role
    into v_target_banned, v_target_old_role
  from public.profiles
  where id = v_actor
  for update;

  if coalesce(v_target_banned, true) then
    raise exception 'target_unavailable';
  end if;

  if not p_accept then
    update public.radagov_ownership_transfers
    set status = 'rejected', responded_at = now()
    where id = p_transfer_id;
    return;
  end if;

  select count(*) into v_founder_count
  from public.profiles
  where role::text = 'founder';

  if v_founder_count <> 1 then
    raise exception 'founder_state_not_unique';
  end if;

  -- Copy every custom administrative entitlement to the recipient first.
  insert into public.radagov_user_roles (user_id, role_id, assigned_by)
  select v_actor, assignment.role_id, v_transfer.requester_id
  from public.radagov_user_roles assignment
  where assignment.user_id = v_transfer.requester_id
  on conflict (user_id, role_id) do nothing;

  -- Move the single main-administrator entitlement to the new owner.
  insert into public.radagov_role_admin_settings
    (id, main_admin_id, updated_at, updated_by)
  values (true, v_actor, now(), v_transfer.requester_id)
  on conflict (id) do update
    set main_admin_id = excluded.main_admin_id,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  -- Atomic role swap and removal of the former owner's copied admin assignments.
  update public.profiles
  set role = 'leader'::public.verceti_role
  where id = v_transfer.requester_id;

  update public.profiles
  set role = 'founder'::public.verceti_role
  where id = v_actor;

  delete from public.radagov_user_roles
  where user_id = v_transfer.requester_id;

  insert into public.role_history (member_id, changed_by, old_role, new_role, reason)
  values
    (v_transfer.requester_id, v_transfer.requester_id,
      'founder'::public.verceti_role, 'leader'::public.verceti_role,
      'Передача всіх адміністративних прав і статусу засновника RADA GOV'),
    (v_actor, v_transfer.requester_id,
      v_target_old_role,
      'founder'::public.verceti_role,
      'Прийняття всіх адміністративних прав і статусу засновника RADA GOV');

  update public.radagov_ownership_transfers
  set status = 'accepted', responded_at = now()
  where id = p_transfer_id;
end;
$$;
