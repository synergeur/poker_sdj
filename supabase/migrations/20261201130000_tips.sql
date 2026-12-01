-- Tips are logged against a working shift so a double can be split.
-- The page reads the rates that come out of those logs.

insert into public.scopes (key, description)
values ('tips', 'Log tips and read the tip rates.')
on conflict (key) do nothing;

create table if not exists public.tip_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_date date not null,
  shift_id uuid references public.schedule_shifts (id) on delete set null,
  amount numeric(12, 2) not null,
  start_minutes integer,
  end_minutes integer,
  kind text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tip_logs_amount check (amount >= 0 and amount <= 999999.99),
  constraint tip_logs_kind check (kind is null or kind in ('cash', 'tournament', 'cashier')),
  constraint tip_logs_window check (
    (start_minutes is null and end_minutes is null)
    or (
      start_minutes is not null
      and end_minutes is not null
      and start_minutes >= 0
      and end_minutes <= 1440
      and end_minutes > start_minutes
    )
  )
);

create unique index if not exists tip_logs_one_shift
  on public.tip_logs (shift_id)
  where shift_id is not null;

create index if not exists tip_logs_org_day_idx
  on public.tip_logs (organization_id, work_date);

alter table public.tip_logs enable row level security;

drop policy if exists tip_logs_select on public.tip_logs;
create policy tip_logs_select
on public.tip_logs
for select
to authenticated
using (public.has_scope(organization_id, 'tips'));

revoke all on table public.tip_logs from anon, authenticated;
grant select on public.tip_logs to authenticated;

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
        order by profile.first_name, profile.last_name, profile.account_id
      )
      from public.organization_members as member
      join public.profiles as profile on profile.id = member.user_id
      where member.organization_id = p_organization_id
        and (
          member.status = 'active'
          or exists (
            select 1 from public.tip_logs as logged
            where logged.organization_id = p_organization_id and logged.user_id = member.user_id
          )
          or exists (
            select 1 from public.schedule_shifts as shift
            where shift.organization_id = p_organization_id and shift.user_id = member.user_id
          )
        )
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
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.save_tip_log(
  p_organization_id uuid,
  p_id uuid,
  p_user_id uuid,
  p_work_date date,
  p_shift_id uuid,
  p_amount numeric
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
    v_start := null;
    v_end := null;
    v_kind := null;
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

create or replace function public.delete_tip_log(
  p_organization_id uuid,
  p_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_scope(p_organization_id, 'tips') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  delete from public.tip_logs
  where id = p_id and organization_id = p_organization_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.tip_board(uuid) from public;
revoke all on function public.save_tip_log(uuid, uuid, uuid, date, uuid, numeric) from public;
revoke all on function public.delete_tip_log(uuid, uuid) from public;
grant execute on function public.tip_board(uuid) to authenticated;
grant execute on function public.save_tip_log(uuid, uuid, uuid, date, uuid, numeric) to authenticated;
grant execute on function public.delete_tip_log(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
