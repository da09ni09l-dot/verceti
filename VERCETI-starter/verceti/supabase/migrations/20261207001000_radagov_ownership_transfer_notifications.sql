-- Notify both sides of a RADA GOV founder ownership handoff.
create or replace function public.radagov_notify_ownership_transfer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requester_name text;
  v_target_name text;
begin
  if tg_op = 'INSERT' then
    select nickname into v_requester_name
    from public.profiles where id = new.requester_id;

    insert into public.notifications (user_id, title, message, type, link, is_read)
    values (
      new.target_user_id,
      'Запрошення стати засновником RADA GOV',
      coalesce(v_requester_name, 'Поточний засновник') ||
        ' пропонує передати тобі статус засновника. Увійди в портал і переглянь запрошення.',
      'ownership_transfer',
      '/admin/ownership',
      false
    );
    return new;
  end if;

  if old.status = 'pending' and new.status in ('accepted', 'rejected') then
    select nickname into v_target_name
    from public.profiles where id = new.target_user_id;

    insert into public.notifications (user_id, title, message, type, link, is_read)
    values (
      new.requester_id,
      case when new.status = 'accepted'
        then 'Передачу власності RADA GOV прийнято'
        else 'Запит на передачу власності відхилено'
      end,
      case when new.status = 'accepted'
        then coalesce(v_target_name, 'Обраний користувач') ||
          ' прийняв(ла) статус засновника. Твій статус змінено на Президента.'
        else coalesce(v_target_name, 'Обраний користувач') ||
          ' відхилив(ла) запрошення. Твій статус засновника не змінено.'
      end,
      'ownership_transfer',
      '/admin/ownership',
      false
    );
  end if;

  return new;
end;
$$;

revoke all on function public.radagov_notify_ownership_transfer() from public, anon, authenticated;

drop trigger if exists radagov_ownership_transfer_notifications
  on public.radagov_ownership_transfers;

create trigger radagov_ownership_transfer_notifications
after insert or update of status
on public.radagov_ownership_transfers
for each row
execute function public.radagov_notify_ownership_transfer();
