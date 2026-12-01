-- Tips stay on the signed-in employee. The page does not pick someone else.

drop policy if exists tip_logs_select on public.tip_logs;
create policy tip_logs_select
on public.tip_logs
for select
to authenticated
using (user_id = auth.uid() and public.has_scope(organization_id, 'tips'));

create or replace function public.tip_board(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_scope(p_organization_id, 'tips') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', profile.id,
          'name', coalesce(
            nullif(trim(both from concat_ws(' ', profile.first_name, profile.last_name)), ''),
            profile.account_id
          )
        )
      )
      from public.organization_members as member
      join public.profiles as profile on profile.id = member.user_id
      where member.organization_id = p_organization_id
        and member.user_id = auth.uid()
    ), '[]'::jsonb),
    'shifts', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', shift.id,
          'user_id', shift.user_id,
          'work_date', shift.work_date,
          'kind', shift.kind,
          'start_minutes', shift.start_minutes,
          'end_minutes', shift.end_minutes
        )
        order by shift.work_date, shift.start_minutes, shift.id
      )
      from public.schedule_shifts as shift
      where shift.organization_id = p_organization_id
        and shift.user_id = auth.uid()
    ), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', logged.id,
          'user_id', logged.user_id,
          'work_date', logged.work_date,
          'shift_id', logged.shift_id,
          'amount', logged.amount,
          'start_minutes', logged.start_minutes,
          'end_minutes', logged.end_minutes,
          'kind', logged.kind
        )
        order by logged.work_date, logged.created_at
      )
      from public.tip_logs as logged
      where logged.organization_id = p_organization_id
        and logged.user_id = auth.uid()
    ), '[]'::jsonb)
  );
end;
$$;

do $$
declare
  v_sql text;
begin
  select pg_get_functiondef('public.save_tip_log(uuid, uuid, uuid, date, uuid, numeric, text, integer)'::regprocedure)
    into v_sql;
  if v_sql not like '%p_user_id is distinct from auth.uid()%' then
    v_sql := replace(
      v_sql,
      $old$if auth.uid() is null or not public.has_scope(p_organization_id, 'tips') then
    raise exception 'forbidden' using errcode = '42501';
  end if;$old$,
      $new$if auth.uid() is null or not public.has_scope(p_organization_id, 'tips') or p_user_id is distinct from auth.uid() then
    raise exception 'forbidden' using errcode = '42501';
  end if;$new$
    );
    execute v_sql;
  end if;

  select pg_get_functiondef('public.delete_tip_log(uuid, uuid)'::regprocedure)
    into v_sql;
  if v_sql not like '%user_id = auth.uid()%' then
    v_sql := replace(
      v_sql,
      'where id = p_id and organization_id = p_organization_id;',
      'where id = p_id and organization_id = p_organization_id and user_id = auth.uid();'
    );
    execute v_sql;
  end if;
end;
$$;

notify pgrst, 'reload schema';
