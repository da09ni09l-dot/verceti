-- RADAGOV official document office: templates, personal signature profiles, signatures and approval audit.
create table if not exists public.radagov_document_templates (
  id text primary key,
  title text not null,
  category text not null,
  description text not null default '',
  body_template text not null,
  sort_order integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.radagov_documents (
  id uuid primary key default gen_random_uuid(),
  document_number bigint generated always as identity unique,
  template_id text references public.radagov_document_templates(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  category text not null,
  content text not null check (char_length(btrim(content)) between 3 and 30000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','rejected')),
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.radagov_document_signature_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  signature_text text not null check (char_length(btrim(signature_text)) between 2 and 100),
  stamp_text text not null default '' check (char_length(stamp_text) <= 120),
  updated_at timestamptz not null default now()
);

create table if not exists public.radagov_document_signatures (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.radagov_documents(id) on delete restrict,
  signer_id uuid not null references public.profiles(id) on delete restrict,
  signature_snapshot text not null,
  stamp_snapshot text not null default '',
  signed_at timestamptz not null default now(),
  unique (document_id, signer_id)
);

create table if not exists public.radagov_document_approvals (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.radagov_documents(id) on delete restrict,
  reviewer_id uuid not null references public.profiles(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected')),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists radagov_documents_creator_created_idx on public.radagov_documents(created_by, created_at desc);
create index if not exists radagov_documents_status_created_idx on public.radagov_documents(status, created_at desc);
create index if not exists radagov_document_signatures_document_idx on public.radagov_document_signatures(document_id, signed_at);

insert into public.radagov_document_templates (id,title,category,description,body_template,sort_order) values
('report','Рапорт','Кадрові документи','Службовий рапорт керівнику установи.','Кому: [посада та ПІБ адресата]\nВід: [посада та ПІБ автора]\n\nРАПОРТ\n\nПрошу розглянути питання: [суть рапорту].\nОбґрунтування: [обґрунтування].\n\nДодатки: [за наявності].',10),
('resignation','Заява про звільнення','Кадрові документи','Заява про припинення виконання обов’язків.','Кому: [посада та ПІБ адресата]\nВід: [посада та ПІБ заявника]\n\nЗАЯВА ПРО ЗВІЛЬНЕННЯ\n\nПрошу звільнити мене з посади [посада] з [дата].\nПідстава: [причина].',20),
('promotion','Подання на підвищення','Кадрові документи','Подання щодо підвищення у посаді або званні.','Кому: [посада та ПІБ адресата]\nВід: [посада та ПІБ ініціатора]\n\nПОДАННЯ НА ПІДВИЩЕННЯ\n\nПрошу розглянути кандидатуру [ПІБ] щодо підвищення до [нова посада/звання].\nПідстави та заслуги: [опис].',30),
('appointment','Подання про призначення','Кадрові документи','Подання щодо призначення на посаду.','Кому: [посада та ПІБ адресата]\n\nПОДАННЯ ПРО ПРИЗНАЧЕННЯ\n\nПрошу призначити [ПІБ] на посаду [посада] з [дата].\nОбґрунтування: [текст].',40),
('transfer','Рапорт про переведення','Кадрові документи','Запит на переведення до іншого підрозділу.','Кому: [посада та ПІБ адресата]\nВід: [ПІБ та поточна посада]\n\nРАПОРТ ПРО ПЕРЕВЕДЕННЯ\n\nПрошу перевести мене до [підрозділ] на посаду [посада].\nПричина: [текст].',50),
('leave','Заява на відпустку','Кадрові документи','Заява про надання відпустки.','Кому: [посада та ПІБ адресата]\nВід: [ПІБ та посада]\n\nЗАЯВА НА ВІДПУСТКУ\n\nПрошу надати мені відпустку з [дата] до [дата].\nПричина/тип відпустки: [текст].',60),
('order','Проєкт наказу','Розпорядчі документи','Шаблон внутрішнього наказу.','НАКАЗ\n\n[Назва наказу]\n\nНа підставі [підстава] НАКАЗУЮ:\n1. [Рішення та відповідальна особа].\n2. Контроль за виконанням покласти на [посада, ПІБ].',70),
('decree','Проєкт розпорядження','Розпорядчі документи','Шаблон розпорядження керівництва.','РОЗПОРЯДЖЕННЯ\n\n[Назва]\n\nЗ метою [мета] ЗОБОВ’ЯЗУЮ:\n1. [Доручення].\n2. Строк виконання: [дата].\n3. Відповідальний: [ПІБ].',80),
('memo','Службова записка','Службові документи','Внутрішня службова записка.','Кому: [посада та ПІБ]\nВід: [посада та ПІБ]\n\nСЛУЖБОВА ЗАПИСКА\n\nТема: [тема]\n\nПовідомляю/пропоную: [текст].',90),
('request','Офіційне звернення','Службові документи','Звернення до іншого органу або підрозділу.','Кому: [установа/посада]\nВід: [установа/посада]\n\nОФІЦІЙНЕ ЗВЕРНЕННЯ\n\nПросимо розглянути: [питання].\nОбставини: [опис].\nОчікуване рішення: [текст].',100),
('explanatory','Пояснювальна записка','Службові документи','Пояснення щодо події або ситуації.','Кому: [посада та ПІБ]\nВід: [ПІБ та посада]\n\nПОЯСНЮВАЛЬНА ЗАПИСКА\n\nЩодо: [тема]\n\nПояснюю обставини: [детальний опис].',110)
on conflict (id) do update set title=excluded.title,category=excluded.category,description=excluded.description,body_template=excluded.body_template,sort_order=excluded.sort_order,is_active=true;

alter table public.radagov_document_templates enable row level security;
alter table public.radagov_documents enable row level security;
alter table public.radagov_document_signature_profiles enable row level security;
alter table public.radagov_document_signatures enable row level security;
alter table public.radagov_document_approvals enable row level security;

grant select on public.radagov_document_templates to authenticated;
grant select, insert, update on public.radagov_documents to authenticated;
grant select, insert, update on public.radagov_document_signature_profiles to authenticated;
grant select on public.radagov_document_signatures to authenticated;
grant select on public.radagov_document_approvals to authenticated;


create or replace function public.radagov_can_review_documents()
returns boolean language sql stable security definer set search_path=public
as $
  select exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_banned=false)
    and (public.current_verceti_role() = 'founder'::public.verceti_role
    or exists (
      select 1 from public.radagov_user_roles ur
      join public.radagov_custom_roles cr on cr.id=ur.role_id
      where ur.user_id=(select auth.uid())
        and cr.normalized_name in ('президент','president')
    ));
$;
revoke all on function public.radagov_can_review_documents() from public,anon;
grant execute on function public.radagov_can_review_documents() to authenticated;

drop policy if exists "RADAGOV document templates visible to authenticated" on public.radagov_document_templates;
create policy "RADAGOV document templates visible to authenticated" on public.radagov_document_templates for select to authenticated using (is_active);
drop policy if exists "RADAGOV documents readable by owner or authorized roles" on public.radagov_documents;
create policy "RADAGOV documents readable by owner or authorized roles" on public.radagov_documents for select to authenticated using (
  created_by = (select auth.uid())
  or coalesce(public.radagov_has_section_access('documents','view'),false)
  or public.current_verceti_role() = 'founder'::public.verceti_role
  or exists (select 1 from public.radagov_custom_roles cr join public.radagov_user_roles ur on ur.role_id=cr.id where ur.user_id=(select auth.uid()) and cr.normalized_name in ('президент','president'))
);
drop policy if exists "RADAGOV users create own documents" on public.radagov_documents;
create policy "RADAGOV users create own documents" on public.radagov_documents for insert to authenticated with check (
  created_by=(select auth.uid()) and status='draft'
  and coalesce(public.radagov_has_section_access('documents','edit'),false)
);
drop policy if exists "RADAGOV owners edit own drafts" on public.radagov_documents;
create policy "RADAGOV owners edit own drafts" on public.radagov_documents for update to authenticated using (
  created_by=(select auth.uid()) and status='draft'
  and coalesce(public.radagov_has_section_access('documents','edit'),false)
) with check (created_by=(select auth.uid()) and status='draft');

drop policy if exists "RADAGOV own signature profile" on public.radagov_document_signature_profiles;
create policy "RADAGOV own signature profile" on public.radagov_document_signature_profiles for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists "RADAGOV manage own signature profile" on public.radagov_document_signature_profiles;
create policy "RADAGOV manage own signature profile" on public.radagov_document_signature_profiles for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

drop policy if exists "RADAGOV signatures visible with document" on public.radagov_document_signatures;
create policy "RADAGOV signatures visible with document" on public.radagov_document_signatures for select to authenticated using (
 exists(select 1 from public.radagov_documents d where d.id=document_id and (d.created_by=(select auth.uid()) or coalesce(public.radagov_has_section_access('documents','view'),false) or public.current_verceti_role()='founder'::public.verceti_role or public.radagov_can_review_documents()))
);
drop policy if exists "RADAGOV approvals visible with document" on public.radagov_document_approvals;
create policy "RADAGOV approvals visible with document" on public.radagov_document_approvals for select to authenticated using (
 exists(select 1 from public.radagov_documents d where d.id=document_id and (d.created_by=(select auth.uid()) or coalesce(public.radagov_has_section_access('documents','view'),false) or public.current_verceti_role()='founder'::public.verceti_role or public.radagov_can_review_documents()))
);

create or replace function public.radagov_sign_document(p_document_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$
declare v_user uuid := auth.uid(); v_signature text; v_stamp text; v_id uuid;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if not coalesce(public.radagov_has_section_access('documents','edit'),false) then raise exception 'document_sign_forbidden'; end if;
  select signature_text,stamp_text into v_signature,v_stamp from public.radagov_document_signature_profiles where user_id=v_user;
  if v_signature is null then raise exception 'signature_profile_required'; end if;
  if not exists(select 1 from public.radagov_documents where id=p_document_id and status in ('draft','pending_approval') and (created_by=v_user or coalesce(public.radagov_has_section_access('documents','edit'),false))) then raise exception 'document_not_signable'; end if;
  insert into public.radagov_document_signatures(document_id,signer_id,signature_snapshot,stamp_snapshot)
  values(p_document_id,v_user,v_signature,coalesce(v_stamp,'')) on conflict(document_id,signer_id) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.radagov_document_signatures where document_id=p_document_id and signer_id=v_user; end if;
  return v_id;
end; $$;

create or replace function public.radagov_submit_document(p_document_id uuid)
returns void language plpgsql security definer set search_path=public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  update public.radagov_documents set status='pending_approval',submitted_at=now(),updated_at=now()
  where id=p_document_id and created_by=auth.uid() and status='draft'
    and coalesce(public.radagov_has_section_access('documents','edit'),false)
    and exists(select 1 from public.radagov_document_signatures s where s.document_id=p_document_id and s.signer_id=auth.uid());
  if not found then raise exception 'document_submit_forbidden_or_signature_missing'; end if;
end; $$;

create or replace function public.radagov_review_document(p_document_id uuid,p_decision text,p_note text default '')
returns void language plpgsql security definer set search_path=public
as $$
declare v_user uuid := auth.uid(); v_is_president boolean;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  select exists(select 1 from public.radagov_user_roles ur join public.radagov_custom_roles cr on cr.id=ur.role_id where ur.user_id=v_user and cr.normalized_name in ('президент','president')) into v_is_president;
  if not public.radagov_can_review_documents() then raise exception 'document_approval_forbidden'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if char_length(coalesce(p_note,''))>2000 then raise exception 'note_too_long'; end if;
  update public.radagov_documents set status=p_decision,approved_by=v_user,approved_at=now(),rejection_reason=case when p_decision='rejected' then nullif(btrim(coalesce(p_note,'')),'') else null end,updated_at=now()
  where id=p_document_id and status='pending_approval';
  if not found then raise exception 'document_not_pending'; end if;
  insert into public.radagov_document_approvals(document_id,reviewer_id,decision,note) values(p_document_id,v_user,p_decision,coalesce(p_note,''));
end; $$;

revoke all on function public.radagov_sign_document(uuid) from public,anon;
revoke all on function public.radagov_submit_document(uuid) from public,anon;
revoke all on function public.radagov_review_document(uuid,text,text) from public,anon;
grant execute on function public.radagov_sign_document(uuid) to authenticated;
grant execute on function public.radagov_submit_document(uuid) to authenticated;
grant execute on function public.radagov_review_document(uuid,text,text) to authenticated;


create or replace function public.radagov_can_review_documents()
returns boolean language sql stable security definer set search_path=public
as $$
  select exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_banned=false)
    and (public.current_verceti_role() = 'founder'::public.verceti_role
    or exists (
      select 1 from public.radagov_user_roles ur
      join public.radagov_custom_roles cr on cr.id=ur.role_id
      where ur.user_id=(select auth.uid())
        and cr.normalized_name in ('президент','president')
    ));
$;
revoke all on function public.radagov_can_review_documents() from public,anon;
grant execute on function public.radagov_can_review_documents() to authenticated;
