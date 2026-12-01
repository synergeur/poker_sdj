-- A tip with no shift keeps the time and the kind that were typed in.
-- Kinds are a cash game, a tournament, or other.

alter table public.tip_logs drop constraint if exists tip_logs_kind;
alter table public.tip_logs
  add constraint tip_logs_kind check (kind is null or kind in ('cash', 'tournament', 'cashier', 'other'));

drop function if exists public.save_tip_log(uuid, uuid, uuid, date, uuid, numeric);

create function public.save_tip_log(
  p_organization_id uuid,
  p_id uuid,
  p_user_id uuid,
  p_work_date date,
  p_shift_id uuid,
  p_amount numeric,
  p_kind text,
  p_minutes integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric(12, 2);
  v_id uuid;
  v_start integer;
  v_end integer;
  v_kind text;
  v_shift_user uuid;
  v_shift_date date;
begin
  if auth.uid() is null or not public.has_scope(p_organization_id, 'tips') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user_id is null or p_work_date is null or p_amount is null or p_amount < 0 or p_amount > 999999.99 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organization_members
    where organization_id = p_organization_id and user_id = p_user_id
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  v_amount := round(p_amount, 2);

  if p_shift_id is not null then
    select shift.user_id, shift.work_date, shift.kind, shift.start_minutes, shift.end_minutes
      into v_shift_user, v_shift_date, v_kind, v_start, v_end
    from public.schedule_shifts as shift
    where shift.id = p_shift_id and shift.organization_id = p_organization_id;
    if v_shift_user is null or v_shift_user <> p_user_id or v_shift_date <> p_work_date then
      raise exception 'invalid' using errcode = '22023';
    end if;

    select logged.id into v_id
    from public.tip_logs as logged
    where logged.organization_id = p_organization_id and logged.shift_id = p_shift_id;

    if v_id is null and p_id is not null then
      select logged.id into v_id
      from public.tip_logs as logged
      where logged.id = p_id and logged.organization_id = p_organization_id;
    end if;
  else
    if p_kind not in ('cash', 'tournament', 'other')
      or p_minutes is null
      or p_minutes < 1
      or p_minutes > 1440 then
      raise exception 'invalid' using errcode = '22023';
    end if;
    v_start := 0;
    v_end := p_minutes;
    v_kind := p_kind;
    if p_id is not null then
      select logged.id into v_id
      from public.tip_logs as logged
      where logged.id = p_id
        and logged.organization_id = p_organization_id
        and logged.shift_id is null;
      if v_id is null then
        raise exception 'not_found' using errcode = 'P0002';
      end if;
    end if;
  end if;

  if v_id is null then
    insert into public.tip_logs (
      organization_id, user_id, work_date, shift_id, amount, start_minutes, end_minutes, kind
    )
    values (
      p_organization_id, p_user_id, p_work_date, p_shift_id, v_amount, v_start, v_end, v_kind
    )
    returning id into v_id;
  else
    update public.tip_logs
    set user_id = p_user_id,
        work_date = p_work_date,
        shift_id = p_shift_id,
        amount = v_amount,
        start_minutes = v_start,
        end_minutes = v_end,
        kind = v_kind,
        updated_at = now()
    where id = v_id;
  end if;

  return jsonb_build_object(
    'id', v_id,
    'user_id', p_user_id,
    'work_date', p_work_date,
    'shift_id', p_shift_id,
    'amount', v_amount,
    'start_minutes', v_start,
    'end_minutes', v_end,
    'kind', v_kind
  );
end;
$$;

revoke all on function public.save_tip_log(uuid, uuid, uuid, date, uuid, numeric, text, integer) from public;
grant execute on function public.save_tip_log(uuid, uuid, uuid, date, uuid, numeric, text, integer) to authenticated;

notify pgrst, 'reload schema';
