-- Expose only the minimum member fields needed by the scoped admin panel.
-- Do not widen profiles table RLS, which would expose unrelated profile columns.

create or replace function public.radagov_list_section_members()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is not null
      and public.is_verceti_account_active()
      and public.radagov_has_section_access('members', 'view')
    then coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'nickname', p.nickname,
          'role', p.role::text,
          'is_banned', p.is_banned,
          'created_at', p.created_at,
          'is_main_admin', coalesce(
            p.id = (
              select s.main_admin_id
              from public.radagov_role_admin_settings s
              where s.id = true
            ),
            false
          )
        )
        order by p.created_at desc
      )
      from public.profiles p
    ), '[]'::jsonb)
    else '[]'::jsonb
  end;
$$;

revoke all on function public.radagov_list_section_members() from public, anon;
grant execute on function public.radagov_list_section_members() to authenticated;
