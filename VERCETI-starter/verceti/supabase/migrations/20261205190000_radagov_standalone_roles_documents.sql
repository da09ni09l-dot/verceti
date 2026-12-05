-- RADAGOV standalone roles + document office. No legacy Verceti role/policy changes.
create table if not exists public.radagov_role_admin_settings (
 id boolean primary key default true check(id=true),
 main_admin_id uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null
);
create table if not exists public.radagov_custom_roles (
 id uuid primary key default gen_random_uuid(), name text not null,
 normalized_name text generated always as (lower(btrim(name))) stored,
 description text not null default '', created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint radagov_custom_roles_name_length check(char_length(btrim(name)) between 2 and 48),
 constraint radagov_custom_roles_name_unique unique(normalized_name)
);
create table if not exists public.radagov_role_permissions (
 role_id uuid not null references public.radagov_custom_roles(id) on delete cascade,
 section_key text not null check(section_key ~ '^[a-z][a-z0-9_-]{1,63}$'),
 access_level text not null check(access_level in ('none','view','edit','manage')),
 updated_at timestamptz not null default now(), primary key(role_id,section_key)
);
create table if not exists public.radagov_user_roles (
 user_id uuid not null references public.profiles(id) on delete cascade,
 role_id uuid not null references public.radagov_custom_roles(id) on delete restrict,
 assigned_by uuid not null references auth.users(id), assigned_at timestamptz not null default now(),
 primary key(user_id,role_id)
);
create table if not exists public.radagov_role_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null references auth.users(id), action text not null,
 role_id uuid, target_user_id uuid, details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
alter table public.radagov_role_admin_settings enable row level security;
alter table public.radagov_custom_roles enable row level security;
alter table public.radagov_role_permissions enable row level security;
alter table public.radagov_user_roles enable row level security;
alter table public.radagov_role_audit enable row level security;

create or replace function public.radagov_can_manage_roles()
returns boolean language sql stable security definer set search_path=''
as $$
 select auth.uid() is not null
 and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_banned=false)
 and exists(select 1 from public.radagov_role_admin_settings s where s.id=true and s.main_admin_id=auth.uid());
$$;
create or replace function public.radagov_has_section_access(p_section_key text,p_required_level text default 'view')
returns boolean language sql stable security definer set search_path=''
as $$
 with required as (select case p_required_level when 'view' then 1 when 'edit' then 2 when 'manage' then 3 else 99 end level),
 granted as (
  select coalesce(max(case p.access_level when 'none' then 0 when 'view' then 1 when 'edit' then 2 when 'manage' then 3 else 0 end),0) level
  from public.radagov_user_roles a join public.radagov_role_permissions p on p.role_id=a.role_id
  where a.user_id=auth.uid() and p.section_key=p_section_key
 )
 select auth.uid() is not null
 and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_banned=false)
 and (select level from granted)>=(select level from required);
$$;
create or replace function public.radagov_can_use_documents()
returns boolean language sql stable security definer set search_path=''
as $$ select public.radagov_has_section_access('documents','view'); $$;
create or replace function public.radagov_can_review_documents()
returns boolean language sql stable security definer set search_path=''
as $$ select public.radagov_has_section_access('documents','manage'); $$;

drop policy if exists "Role managers read RADAGOV role settings" on public.radagov_role_admin_settings;
create policy "Role managers read RADAGOV role settings" on public.radagov_role_admin_settings for select to authenticated using(public.radagov_can_manage_roles());
drop policy if exists "Role managers read RADAGOV custom roles" on public.radagov_custom_roles;
create policy "Role managers read RADAGOV custom roles" on public.radagov_custom_roles for select to authenticated using(public.radagov_can_manage_roles());
drop policy if exists "Role managers read RADAGOV role permissions" on public.radagov_role_permissions;
create policy "Role managers read RADAGOV role permissions" on public.radagov_role_permissions for select to authenticated using(public.radagov_can_manage_roles());
drop policy if exists "Role managers read RADAGOV user roles" on public.radagov_user_roles;
create policy "Role managers read RADAGOV user roles" on public.radagov_user_roles for select to authenticated using(public.radagov_can_manage_roles());
drop policy if exists "Role managers read RADAGOV role audit" on public.radagov_role_audit;
create policy "Role managers read RADAGOV role audit" on public.radagov_role_audit for select to authenticated using(public.radagov_can_manage_roles());

create or replace function public.radagov_save_custom_role(p_role_id uuid,p_name text,p_description text default '',p_permissions jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_item record;
begin
 if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
 if p_name is null or char_length(btrim(p_name)) not between 2 and 48 then raise exception 'invalid_role_name'; end if;
 if char_length(coalesce(p_description,''))>240 or jsonb_typeof(p_permissions)<>'object' then raise exception 'invalid_role_data'; end if;
 if p_role_id is null then
  insert into public.radagov_custom_roles(name,description,created_by) values(btrim(p_name),coalesce(p_description,''),auth.uid()) returning id into v_id;
 else
  update public.radagov_custom_roles set name=btrim(p_name),description=coalesce(p_description,''),updated_at=now() where id=p_role_id returning id into v_id;
  if v_id is null then raise exception 'role_not_found'; end if;
 end if;
 delete from public.radagov_role_permissions where role_id=v_id and not(p_permissions ? section_key);
 for v_item in select key,value from jsonb_each_text(p_permissions) loop
  if v_item.key !~ '^[a-z][a-z0-9_-]{1,63}$' or v_item.value not in ('none','view','edit','manage') then raise exception 'invalid_permission_entry'; end if;
  insert into public.radagov_role_permissions(role_id,section_key,access_level,updated_at)
  values(v_id,v_item.key,v_item.value,now()) on conflict(role_id,section_key) do update set access_level=excluded.access_level,updated_at=now();
 end loop;
 insert into public.radagov_role_audit(actor_id,action,role_id,details)
 values(auth.uid(),case when p_role_id is null then 'create_role' else 'update_role' end,v_id,jsonb_build_object('name',btrim(p_name)));
 return v_id;
end; $$;

create or replace function public.radagov_delete_custom_role(p_role_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
 if exists(select 1 from public.radagov_user_roles where role_id=p_role_id) then raise exception 'role_has_assignments'; end if;
 insert into public.radagov_role_audit(actor_id,action,role_id) values(auth.uid(),'delete_role',p_role_id);
 delete from public.radagov_custom_roles where id=p_role_id;
 if not found then raise exception 'role_not_found'; end if;
end; $$;
create or replace function public.radagov_assign_custom_role(p_user_id uuid,p_role_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
 if not exists(select 1 from public.profiles where id=p_user_id and is_banned=false) then raise exception 'active_profile_required'; end if;
 if not exists(select 1 from public.radagov_custom_roles where id=p_role_id) then raise exception 'role_not_found'; end if;
 insert into public.radagov_user_roles(user_id,role_id,assigned_by) values(p_user_id,p_role_id,auth.uid()) on conflict do nothing;
 insert into public.radagov_role_audit(actor_id,action,role_id,target_user_id) values(auth.uid(),'assign_role',p_role_id,p_user_id);
end; $$;
create or replace function public.radagov_unassign_custom_role(p_user_id uuid,p_role_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
 delete from public.radagov_user_roles where user_id=p_user_id and role_id=p_role_id;
 insert into public.radagov_role_audit(actor_id,action,role_id,target_user_id) values(auth.uid(),'unassign_role',p_role_id,p_user_id);
end; $$;
create or replace function public.radagov_list_custom_roles()
returns jsonb language sql stable security definer set search_path=''
as $$
 select case when public.radagov_can_manage_roles() then coalesce((
  select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'description',r.description,'permissions',coalesce((select jsonb_object_agg(p.section_key,p.access_level) from public.radagov_role_permissions p where p.role_id=r.id),'{}'::jsonb)) order by r.created_at desc)
  from public.radagov_custom_roles r),'[]'::jsonb) else '[]'::jsonb end;
$$;
create or replace function public.radagov_list_role_members()
returns jsonb language sql stable security definer set search_path=''
as $$
 select case when public.radagov_can_manage_roles() then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'is_banned',p.is_banned) order by p.nickname) from public.profiles p),'[]'::jsonb) else '[]'::jsonb end;
$$;
create or replace function public.radagov_list_role_assignments()
returns jsonb language sql stable security definer set search_path=''
as $$
 select case when public.radagov_can_manage_roles() then coalesce((select jsonb_agg(jsonb_build_object('user_id',a.user_id,'role_id',a.role_id) order by a.assigned_at desc) from public.radagov_user_roles a),'[]'::jsonb) else '[]'::jsonb end;
$$;
create or replace function public.radagov_set_main_admin(p_user_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if not public.radagov_can_manage_roles() then raise exception 'role_manager_only'; end if;
 if p_user_id is not null and not exists(select 1 from public.profiles where id=p_user_id and is_banned=false) then raise exception 'active_profile_required'; end if;
 insert into public.radagov_role_admin_settings(id,main_admin_id,updated_at,updated_by) values(true,p_user_id,now(),auth.uid())
 on conflict(id) do update set main_admin_id=excluded.main_admin_id,updated_at=now(),updated_by=auth.uid();
 insert into public.radagov_role_audit(actor_id,action,target_user_id) values(auth.uid(),'set_main_admin',p_user_id);
end; $$;

-- One-time first-admin seed. Never replaces an already configured administrator.
do $$
begin
 if exists(select 1 from public.profiles where id='789483fd-907e-431d-87f4-dcafe2a809d8'::uuid and is_banned=false) then
  insert into public.radagov_role_admin_settings(id,main_admin_id,updated_at,updated_by)
  values(true,'789483fd-907e-431d-87f4-dcafe2a809d8'::uuid,now(),'789483fd-907e-431d-87f4-dcafe2a809d8'::uuid)
  on conflict(id) do update set main_admin_id=excluded.main_admin_id,updated_at=now(),updated_by=excluded.updated_by
  where public.radagov_role_admin_settings.main_admin_id is null;
  if exists(select 1 from public.radagov_role_admin_settings where id=true and main_admin_id='789483fd-907e-431d-87f4-dcafe2a809d8'::uuid)
  and not exists(select 1 from public.radagov_role_audit where action='bootstrap_main_admin' and target_user_id='789483fd-907e-431d-87f4-dcafe2a809d8'::uuid) then
   insert into public.radagov_role_audit(actor_id,action,target_user_id,details)
   values('789483fd-907e-431d-87f4-dcafe2a809d8'::uuid,'bootstrap_main_admin','789483fd-907e-431d-87f4-dcafe2a809d8'::uuid,'{"source":"initial RADAGOV bootstrap"}'::jsonb);
  end if;
 end if;
end $$;

create table if not exists public.radagov_document_templates (
 id text primary key,title text not null,category text not null,description text not null default '',
 body_template text not null,sort_order integer not null default 100,is_active boolean not null default true,created_at timestamptz not null default now()
);
create table if not exists public.radagov_documents (
 id uuid primary key default gen_random_uuid(),document_number bigint generated always as identity unique,
 template_id text references public.radagov_document_templates(id) on delete set null,
 title text not null check(char_length(btrim(title)) between 3 and 180),category text not null,
 content text not null check(char_length(btrim(content)) between 3 and 30000),
 created_by uuid not null references public.profiles(id) on delete restrict,
 status text not null default 'draft' check(status in ('draft','pending_approval','approved','rejected')),
 submitted_at timestamptz,approved_at timestamptz,approved_by uuid references public.profiles(id) on delete set null,
 rejection_reason text,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table if not exists public.radagov_document_signature_profiles (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 signature_text text not null check(char_length(btrim(signature_text)) between 2 and 100),
 stamp_text text not null default '' check(char_length(stamp_text)<=120),updated_at timestamptz not null default now()
);
create table if not exists public.radagov_document_signatures (
 id uuid primary key default gen_random_uuid(),document_id uuid not null references public.radagov_documents(id) on delete restrict,
 signer_id uuid not null references public.profiles(id) on delete restrict,signature_snapshot text not null,
 stamp_snapshot text not null default '',signed_at timestamptz not null default now(),unique(document_id,signer_id)
);
create table if not exists public.radagov_document_approvals (
 id uuid primary key default gen_random_uuid(),document_id uuid not null references public.radagov_documents(id) on delete restrict,
 reviewer_id uuid not null references public.profiles(id) on delete restrict,decision text not null check(decision in ('approved','rejected')),
 note text not null default '' check(char_length(note)<=2000),created_at timestamptz not null default now()
);
create index if not exists radagov_documents_creator_created_idx on public.radagov_documents(created_by,created_at desc);
create index if not exists radagov_documents_status_created_idx on public.radagov_documents(status,created_at desc);
alter table public.radagov_document_templates enable row level security;
alter table public.radagov_documents enable row level security;
alter table public.radagov_document_signature_profiles enable row level security;
alter table public.radagov_document_signatures enable row level security;
alter table public.radagov_document_approvals enable row level security;
grant select on public.radagov_document_templates to authenticated;
grant select,insert,update on public.radagov_documents to authenticated;
grant select,insert,update on public.radagov_document_signature_profiles to authenticated;
grant select on public.radagov_document_signatures to authenticated;
grant select on public.radagov_document_approvals to authenticated;
insert into public.radagov_document_templates(id,title,category,description,body_template,sort_order) values
('report','Рапорт','Кадрові документи','Службовий рапорт керівнику установи.','Кому: [посада та ПІБ адресата]\nВід: [посада та ПІБ автора]\n\nРАПОРТ\n\nПрошу розглянути питання: [суть рапорту].',10),
('order','Проєкт наказу','Розпорядчі документи','Шаблон внутрішнього наказу.','НАКАЗ\n\n[Назва наказу]\n\nНа підставі [підстава] НАКАЗУЮ:\n1. [Рішення та відповідальна особа].',20),
('memo','Службова записка','Службові документи','Внутрішня службова записка.','Кому: [посада та ПІБ]\nВід: [посада та ПІБ]\n\nСЛУЖБОВА ЗАПИСКА\n\nТема: [тема]\n\nПовідомляю/пропоную: [текст].',30)
on conflict(id) do nothing;

drop policy if exists "RADAGOV document templates visible to authenticated" on public.radagov_document_templates;
create policy "RADAGOV document templates visible to authenticated" on public.radagov_document_templates for select to authenticated using(is_active);
drop policy if exists "RADAGOV documents readable by owner or authorized roles" on public.radagov_documents;
create policy "RADAGOV documents readable by owner or authorized roles" on public.radagov_documents for select to authenticated using(created_by=auth.uid() or public.radagov_has_section_access('documents','view'));
drop policy if exists "RADAGOV users create own documents" on public.radagov_documents;
create policy "RADAGOV users create own documents" on public.radagov_documents for insert to authenticated with check(created_by=auth.uid() and status='draft' and public.radagov_has_section_access('documents','edit'));
drop policy if exists "RADAGOV owners edit own drafts" on public.radagov_documents;
create policy "RADAGOV owners edit own drafts" on public.radagov_documents for update to authenticated using(created_by=auth.uid() and status='draft' and public.radagov_has_section_access('documents','edit')) with check(created_by=auth.uid() and status='draft');
drop policy if exists "RADAGOV own signature profile" on public.radagov_document_signature_profiles;
create policy "RADAGOV own signature profile" on public.radagov_document_signature_profiles for select to authenticated using(user_id=auth.uid());
drop policy if exists "RADAGOV manage own signature profile" on public.radagov_document_signature_profiles;
create policy "RADAGOV manage own signature profile" on public.radagov_document_signature_profiles for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists "RADAGOV signatures visible with document" on public.radagov_document_signatures;
create policy "RADAGOV signatures visible with document" on public.radagov_document_signatures for select to authenticated using(exists(select 1 from public.radagov_documents d where d.id=document_id and (d.created_by=auth.uid() or public.radagov_has_section_access('documents','view'))));
drop policy if exists "RADAGOV approvals visible with document" on public.radagov_document_approvals;
create policy "RADAGOV approvals visible with document" on public.radagov_document_approvals for select to authenticated using(exists(select 1 from public.radagov_documents d where d.id=document_id and (d.created_by=auth.uid() or public.radagov_has_section_access('documents','view'))));

create or replace function public.radagov_sign_document(p_document_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_signature text; v_stamp text; v_id uuid;
begin
 if v_user is null then raise exception 'not_authenticated'; end if;
 if not public.radagov_has_section_access('documents','edit') then raise exception 'document_sign_forbidden'; end if;
 select signature_text,stamp_text into v_signature,v_stamp from public.radagov_document_signature_profiles where user_id=v_user;
 if v_signature is null then raise exception 'signature_profile_required'; end if;
 if not exists(select 1 from public.radagov_documents where id=p_document_id and status in ('draft','pending_approval')) then raise exception 'document_not_signable'; end if;
 insert into public.radagov_document_signatures(document_id,signer_id,signature_snapshot,stamp_snapshot)
 values(p_document_id,v_user,v_signature,coalesce(v_stamp,'')) on conflict(document_id,signer_id) do nothing returning id into v_id;
 if v_id is null then select id into v_id from public.radagov_document_signatures where document_id=p_document_id and signer_id=v_user; end if;
 return v_id;
end; $$;
create or replace function public.radagov_submit_document(p_document_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not public.radagov_has_section_access('documents','edit') then raise exception 'document_submit_forbidden'; end if;
 update public.radagov_documents set status='pending_approval',submitted_at=now(),updated_at=now()
 where id=p_document_id and created_by=auth.uid() and status='draft'
 and exists(select 1 from public.radagov_document_signatures s where s.document_id=p_document_id and s.signer_id=auth.uid());
 if not found then raise exception 'document_submit_forbidden_or_signature_missing'; end if;
end; $$;
create or replace function public.radagov_review_document(p_document_id uuid,p_decision text,p_note text default '')
returns void language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'not_authenticated'; end if;
 if not public.radagov_has_section_access('documents','manage') then raise exception 'document_approval_forbidden'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
 if char_length(coalesce(p_note,''))>2000 then raise exception 'note_too_long'; end if;
 update public.radagov_documents set status=p_decision,approved_by=v_user,approved_at=now(),
 rejection_reason=case when p_decision='rejected' then nullif(btrim(coalesce(p_note,'')),'') else null end,updated_at=now()
 where id=p_document_id and status='pending_approval';
 if not found then raise exception 'document_not_pending'; end if;
 insert into public.radagov_document_approvals(document_id,reviewer_id,decision,note) values(p_document_id,v_user,p_decision,coalesce(p_note,''));
end; $$;
create or replace function public.radagov_delete_document(p_document_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not public.radagov_has_section_access('documents','manage') then raise exception 'document_delete_forbidden'; end if;
 if not exists(select 1 from public.radagov_documents where id=p_document_id) then raise exception 'document_not_found'; end if;
 delete from public.radagov_document_approvals where document_id=p_document_id;
 delete from public.radagov_document_signatures where document_id=p_document_id;
 delete from public.radagov_documents where id=p_document_id;
end; $$;

revoke all on function public.radagov_can_manage_roles() from public,anon;
revoke all on function public.radagov_has_section_access(text,text) from public,anon;
revoke all on function public.radagov_can_use_documents() from public,anon;
revoke all on function public.radagov_can_review_documents() from public,anon;
revoke all on function public.radagov_save_custom_role(uuid,text,text,jsonb) from public,anon;
revoke all on function public.radagov_delete_custom_role(uuid) from public,anon;
revoke all on function public.radagov_assign_custom_role(uuid,uuid) from public,anon;
revoke all on function public.radagov_unassign_custom_role(uuid,uuid) from public,anon;
revoke all on function public.radagov_list_custom_roles() from public,anon;
revoke all on function public.radagov_list_role_members() from public,anon;
revoke all on function public.radagov_list_role_assignments() from public,anon;
revoke all on function public.radagov_set_main_admin(uuid) from public,anon;
revoke all on function public.radagov_sign_document(uuid) from public,anon;
revoke all on function public.radagov_submit_document(uuid) from public,anon;
revoke all on function public.radagov_review_document(uuid,text,text) from public,anon;
revoke all on function public.radagov_delete_document(uuid) from public,anon;
grant execute on function public.radagov_can_manage_roles() to authenticated;
grant execute on function public.radagov_has_section_access(text,text) to authenticated;
grant execute on function public.radagov_can_use_documents() to authenticated;
grant execute on function public.radagov_can_review_documents() to authenticated;
grant execute on function public.radagov_save_custom_role(uuid,text,text,jsonb) to authenticated;
grant execute on function public.radagov_delete_custom_role(uuid) to authenticated;
grant execute on function public.radagov_assign_custom_role(uuid,uuid) to authenticated;
grant execute on function public.radagov_unassign_custom_role(uuid,uuid) to authenticated;
grant execute on function public.radagov_list_custom_roles() to authenticated;
grant execute on function public.radagov_list_role_members() to authenticated;
grant execute on function public.radagov_list_role_assignments() to authenticated;
grant execute on function public.radagov_set_main_admin(uuid) to authenticated;
grant execute on function public.radagov_sign_document(uuid) to authenticated;
grant execute on function public.radagov_submit_document(uuid) to authenticated;
grant execute on function public.radagov_review_document(uuid,text,text) to authenticated;
grant execute on function public.radagov_delete_document(uuid) to authenticated;
