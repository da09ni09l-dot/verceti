-- RADA GOV: safe founder ownership transfer inside the portal.
-- The recipient must explicitly accept; no credentials or external service accounts are transferred.

create table if not exists public.radagov_ownership_transfers (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete restrict,
  target_user_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint radagov_ownership_transfers_distinct_users
    check (requester_id <> target_user_id)
);

create unique index if not exists radagov_one_pending_ownership_transfer
  on public.radagov_ownership_transfers ((status))
  where status = 'pending';

alter table public.radagov_ownership_transfers enable row level security;
revoke all on public.radagov_ownership_transfers from anon, authenticated;

create or replace function public.radagov_ownership_transfer_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role::text = 'founder'
        and coalesce(p.is_banned, false) = false
    )
    or exists (
      select 1 from public.radagov_ownership_transfers t
      where t.target_user_id = (select auth.uid())
        and t.status = 'pending'
    );
$$;

create or replace function public.radagov_list_my_ownership_transfers()
returns table (
  id uuid,
  requester_id uuid,
  target_user_id uuid,
  requester_nickname text,
  target_nickname text,
  status text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id,
    t.requester_id,
    t.target_user_id,
    requester.nickname,
    target.nickname,
    t.status,
    t.created_at
  from public.radagov_ownership_transfers t
  left join public.profiles requester on requester.id = t.requester_id
  left join public.profiles target on target.id = t.target_user_id
  where (t.requester_id = (select auth.uid()) or t.target_user_id = (select auth.uid()))
    and public.radagov_ownership_transfer_access()
  order by t.created_at desc
  limit 20;
$$;

create or replace function public.radagov_create_ownership_transfer(p_target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_target public.profiles%rowtype;
  v_transfer_id uuid;
begin
  if v_actor is null then
    raise exception 'authentication_required';
  end if;

  perform 1 from public.profiles
  where id = v_actor and role::text = 'founder' and coalesce(is_banned, false) = false
  for update;
  if not found then
    raise exception 'founder_only';
  end if;

  if p_target_user_id is null or p_target_user_id = v_actor then
    raise exception 'invalid_target';
  end if;

  select * into v_target
  from public.profiles
  where id = p_target_user_id
  for update;

  if not found or coalesce(v_target.is_banned, false) then
    raise exception 'target_unavailable';
  end if;

  if v_target.role::text = 'founder' then
    raise exception 'target_already_founder';
  end if;

  if exists (select 1 from public.radagov_ownership_transfers where status = 'pending') then
    raise exception 'transfer_already_pending';
  end if;

  insert into public.radagov_ownership_transfers (requester_id, target_user_id)
  values (v_actor, p_target_user_id)
  returning id into v_transfer_id;

  return v_transfer_id;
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

  select coalesce(is_banned, false), role into v_target_banned, v_target_old_role
  from public.profiles where id = v_actor for update;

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
  from public.profiles where role::text = 'founder';

  if v_founder_count <> 1 then
    raise exception 'founder_state_not_unique';
  end if;

  -- Atomic role swap: current founder becomes leader, recipient becomes founder.
  update public.profiles
  set role = 'leader'::public.verceti_role
  where id = v_transfer.requester_id;

  update public.profiles
  set role = 'founder'::public.verceti_role
  where id = v_actor;

  insert into public.role_history (member_id, changed_by, old_role, new_role, reason)
  values
    (v_transfer.requester_id, v_transfer.requester_id,
      'founder'::public.verceti_role, 'leader'::public.verceti_role,
      'Передача статусу засновника RADA GOV'),
    (v_actor, v_transfer.requester_id,
      v_target_old_role,
      'founder'::public.verceti_role,
      'Прийняття статусу засновника RADA GOV');

  update public.radagov_ownership_transfers
  set status = 'accepted', responded_at = now()
  where id = p_transfer_id;
end;
$$;

create or replace function public.radagov_cancel_ownership_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;

  update public.radagov_ownership_transfers
  set status = 'cancelled', responded_at = now()
  where id = p_transfer_id
    and requester_id = auth.uid()
    and status = 'pending'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role::text = 'founder'
        and coalesce(p.is_banned, false) = false
    );

  if not found then
    raise exception 'transfer_not_cancellable';
  end if;
end;
$$;

revoke all on function public.radagov_ownership_transfer_access() from public, anon;
revoke all on function public.radagov_list_my_ownership_transfers() from public, anon;
revoke all on function public.radagov_create_ownership_transfer(uuid) from public, anon;
revoke all on function public.radagov_respond_ownership_transfer(uuid, boolean) from public, anon;
revoke all on function public.radagov_cancel_ownership_transfer(uuid) from public, anon;

grant execute on function public.radagov_ownership_transfer_access() to authenticated;
grant execute on function public.radagov_list_my_ownership_transfers() to authenticated;
grant execute on function public.radagov_create_ownership_transfer(uuid) to authenticated;
grant execute on function public.radagov_respond_ownership_transfer(uuid, boolean) to authenticated;
grant execute on function public.radagov_cancel_ownership_transfer(uuid) to authenticated;
