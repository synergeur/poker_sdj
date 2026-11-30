-- A best-hand day is a log of every hand. Closing the day makes the highest hand the winner.

alter table public.promotion_entries
  add column if not exists hand_rank smallint,
  add column if not exists hand_high smallint,
  add column if not exists hand_low smallint;

alter table public.promotion_entries drop constraint if exists promotion_entries_hand_rank;
alter table public.promotion_entries
  add constraint promotion_entries_hand_rank check (hand_rank is null or hand_rank between 1 and 10);

alter table public.promotion_entries drop constraint if exists promotion_entries_hand_high;
alter table public.promotion_entries
  add constraint promotion_entries_hand_high check (hand_high is null or hand_high between 2 and 14);

alter table public.promotion_entries drop constraint if exists promotion_entries_hand_low;
alter table public.promotion_entries
  add constraint promotion_entries_hand_low check (hand_low is null or hand_low between 2 and 14);

create table if not exists public.promotion_days (
  promotion_id uuid not null references public.promotions (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  entered_on date not null,
  closed boolean not null default false,
  primary key (promotion_id, entered_on)
);

alter table public.promotion_days enable row level security;

drop policy if exists promotion_days_select on public.promotion_days;
create policy promotion_days_select
on public.promotion_days
for select
to authenticated
using (public.has_scope(organization_id, 'promotions'));

grant select on public.promotion_days to authenticated;

create or replace function public.set_promotion_day(
  p_organization_id uuid,
  p_promotion_id uuid,
  p_entered_on date,
  p_closed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_scope(p_organization_id, 'promotions') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.promotions
    where id = p_promotion_id
      and organization_id = p_organization_id
      and kind = 'besthand'
      and p_entered_on between starts_on and ends_on
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  insert into public.promotion_days (promotion_id, organization_id, entered_on, closed)
  values (p_promotion_id, p_organization_id, p_entered_on, coalesce(p_closed, false))
  on conflict (promotion_id, entered_on)
  do update set closed = excluded.closed;

  return jsonb_build_object(
    'promotion_id', p_promotion_id,
    'entered_on', p_entered_on,
    'closed', coalesce(p_closed, false)
  );
end;
$$;

drop function if exists public.add_promotion_entry(uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date);
drop function if exists public.update_promotion_entry(uuid, uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date);

create or replace function public.add_promotion_entry(
  p_organization_id uuid,
  p_promotion_id uuid,
  p_entered_on date,
  p_entered_at time,
  p_requirement_id uuid,
  p_won boolean,
  p_comment text,
  p_player_name text,
  p_player_phone text,
  p_hand text,
  p_settle text,
  p_paid_on date,
  p_hand_rank smallint,
  p_hand_high smallint,
  p_hand_low smallint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_promotion public.promotions%rowtype;
  v_requirement public.promotion_requirements%rowtype;
  v_comment text := btrim(coalesce(p_comment, ''));
  v_player text := btrim(coalesce(p_player_name, ''));
  v_phone text := btrim(coalesce(p_player_phone, ''));
  v_hand text := btrim(coalesce(p_hand, ''));
  v_settle text := nullif(btrim(coalesce(p_settle, '')), '');
  v_paid date := p_paid_on;
  v_rank smallint := p_hand_rank;
  v_high smallint := p_hand_high;
  v_low smallint := p_hand_low;
  v_won boolean;
  v_id uuid;
  v_created timestamptz;
begin
  if auth.uid() is null or not public.has_scope(p_organization_id, 'promotions') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_promotion
  from public.promotions
  where id = p_promotion_id
    and organization_id = p_organization_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select * into v_requirement
  from public.promotion_requirements
  where id = p_requirement_id
    and promotion_id = v_promotion.id;
  if not found
    or p_entered_on is null
    or p_entered_at is null
    or p_entered_on < v_promotion.starts_on
    or p_entered_on > v_promotion.ends_on
    or char_length(v_comment) > 500
  then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if v_promotion.kind = 'besthand' then
    if v_requirement.payout is null
      or (v_settle is not null and v_settle not in ('tonight', 'call'))
      or char_length(v_player) < 1
      or char_length(v_player) > 80
      or char_length(v_hand) < 1
      or char_length(v_hand) > 120
      or char_length(v_phone) > 40
      or (v_settle = 'call' and char_length(v_phone) < 1)
      or v_rank is null
      or v_rank < 1
      or v_rank > 10
      or (v_rank = 10 and (v_high is not null or v_low is not null))
      or (v_rank in (7, 3) and (v_high is null or v_low is null or v_high < 2 or v_high > 14 or v_low < 2 or v_low > 14 or (v_rank = 3 and v_high <= v_low) or (v_rank = 7 and v_high = v_low)))
      or (v_rank not in (10, 7, 3) and (v_high is null or v_high < 2 or v_high > 14 or v_low is not null))
    then
      raise exception 'invalid' using errcode = '22023';
    end if;
    if v_settle = 'tonight' then
      v_paid := p_entered_on;
      v_won := true;
    else
      v_paid := null;
      v_won := false;
    end if;
  elsif v_promotion.kind = 'instant' then
    if v_requirement.payout is null then
      raise exception 'invalid' using errcode = '22023';
    end if;
    v_won := true;
    v_player := '';
    v_phone := '';
    v_hand := '';
    v_settle := null;
    v_paid := null;
    v_rank := null;
    v_high := null;
    v_low := null;
  elsif v_promotion.climb_mode = 'daily' then
    if v_requirement.applies_on is distinct from p_entered_on then
      raise exception 'invalid' using errcode = '22023';
    end if;
    v_won := coalesce(p_won, false);
    v_player := '';
    v_phone := '';
    v_hand := '';
    v_settle := null;
    v_paid := null;
    v_rank := null;
    v_high := null;
    v_low := null;
  else
    if v_requirement.applies_on is not null then
      raise exception 'invalid' using errcode = '22023';
    end if;
    v_won := coalesce(p_won, false);
    v_player := '';
    v_phone := '';
    v_hand := '';
    v_settle := null;
    v_paid := null;
    v_rank := null;
    v_high := null;
    v_low := null;
  end if;

  insert into public.promotion_entries (
    promotion_id, organization_id, requirement_id, entered_on, entered_at, won, comment,
    player_name, player_phone, hand, settle, paid_on, hand_rank, hand_high, hand_low
  )
  values (
    v_promotion.id, p_organization_id, v_requirement.id, p_entered_on, p_entered_at, v_won, v_comment,
    v_player, v_phone, v_hand, v_settle, v_paid, v_rank, v_high, v_low
  )
  returning id, created_at into v_id, v_created;

  return jsonb_build_object(
    'id', v_id,
    'promotion_id', v_promotion.id,
    'requirement_id', v_requirement.id,
    'entered_on', p_entered_on,
    'entered_at', to_char(p_entered_at, 'HH24:MI'),
    'won', v_won,
    'comment', v_comment,
    'player_name', v_player,
    'player_phone', v_phone,
    'hand', v_hand,
    'settle', v_settle,
    'paid_on', v_paid,
    'hand_rank', v_rank,
    'hand_high', v_high,
    'hand_low', v_low,
    'created_at', v_created
  );
end;
$$;

create or replace function public.update_promotion_entry(
  p_organization_id uuid,
  p_id uuid,
  p_promotion_id uuid,
  p_entered_on date,
  p_entered_at time,
  p_requirement_id uuid,
  p_won boolean,
  p_comment text,
  p_player_name text,
  p_player_phone text,
  p_hand text,
  p_settle text,
  p_paid_on date,
  p_hand_rank smallint,
  p_hand_high smallint,
  p_hand_low smallint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_promotion public.promotions%rowtype;
  v_requirement public.promotion_requirements%rowtype;
  v_comment text := btrim(coalesce(p_comment, ''));
  v_player text := btrim(coalesce(p_player_name, ''));
  v_phone text := btrim(coalesce(p_player_phone, ''));
  v_hand text := btrim(coalesce(p_hand, ''));
  v_settle text := nullif(btrim(coalesce(p_settle, '')), '');
  v_paid date := p_paid_on;
  v_rank smallint := p_hand_rank;
  v_high smallint := p_hand_high;
  v_low smallint := p_hand_low;
  v_won boolean;
  v_created timestamptz;
begin
  if auth.uid() is null or not public.has_scope(p_organization_id, 'promotions') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.promotion_entries
    where id = p_id
      and promotion_id = p_promotion_id
      and organization_id = p_organization_id
  ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select * into v_promotion
  from public.promotions
  where id = p_promotion_id
    and organization_id = p_organization_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select * into v_requirement
  from public.promotion_requirements
  where id = p_requirement_id
    and promotion_id = v_promotion.id;
  if not found
    or p_entered_on is null
    or p_entered_at is null
    or p_entered_on < v_promotion.starts_on
    or p_entered_on > v_promotion.ends_on
    or char_length(v_comment) > 500
  then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if v_promotion.kind = 'besthand' then
    if v_requirement.payout is null
      or (v_settle is not null and v_settle not in ('tonight', 'call', 'called', 'settled'))
      or char_length(v_player) < 1
      or char_length(v_player) > 80
      or char_length(v_hand) < 1
      or char_length(v_hand) > 120
      or char_length(v_phone) > 40
      or (v_settle in ('call', 'called', 'settled') and char_length(v_phone) < 1)
      or (v_settle = 'settled' and (v_paid is null or v_paid < p_entered_on))
      or (v_rank is null and (v_high is not null or v_low is not null))
      or (v_rank is not null and (
        v_rank < 1 or v_rank > 10
        or (v_rank = 10 and (v_high is not null or v_low is not null))
        or (v_rank in (7, 3) and (v_high is null or v_low is null or v_high < 2 or v_high > 14 or v_low < 2 or v_low > 14 or (v_rank = 3 and v_high <= v_low) or (v_rank = 7 and v_high = v_low)))
        or (v_rank not in (10, 7, 3) and (v_high is null or v_high < 2 or v_high > 14 or v_low is not null))
      ))
    then
      raise exception 'invalid' using errcode = '22023';
    end if;
    if v_settle = 'tonight' then
      v_paid := p_entered_on;
      v_won := true;
    elsif v_settle = 'settled' then
      v_won := true;
    else
      v_paid := null;
      v_won := false;
    end if;
  elsif v_promotion.kind = 'instant' then
    if v_requirement.payout is null then
      raise exception 'invalid' using errcode = '22023';
    end if;
    v_won := true;
    v_player := '';
    v_phone := '';
    v_hand := '';
    v_settle := null;
    v_paid := null;
    v_rank := null;
    v_high := null;
    v_low := null;
  elsif v_promotion.climb_mode = 'daily' then
    if v_requirement.applies_on is distinct from p_entered_on then
      raise exception 'invalid' using errcode = '22023';
    end if;
    v_won := coalesce(p_won, false);
    v_player := '';
    v_phone := '';
    v_hand := '';
    v_settle := null;
    v_paid := null;
    v_rank := null;
    v_high := null;
    v_low := null;
  else
    v_won := coalesce(p_won, false);
    v_player := '';
    v_phone := '';
    v_hand := '';
    v_settle := null;
    v_paid := null;
    v_rank := null;
    v_high := null;
    v_low := null;
  end if;

  update public.promotion_entries
  set requirement_id = v_requirement.id,
      entered_on = p_entered_on,
      entered_at = p_entered_at,
      won = v_won,
      comment = v_comment,
      player_name = v_player,
      player_phone = v_phone,
      hand = v_hand,
      settle = v_settle,
      paid_on = v_paid,
      hand_rank = v_rank,
      hand_high = v_high,
      hand_low = v_low,
      updated_at = now()
  where id = p_id
  returning created_at into v_created;

  return jsonb_build_object(
    'id', p_id,
    'promotion_id', v_promotion.id,
    'requirement_id', v_requirement.id,
    'entered_on', p_entered_on,
    'entered_at', to_char(p_entered_at, 'HH24:MI'),
    'won', v_won,
    'comment', v_comment,
    'player_name', v_player,
    'player_phone', v_phone,
    'hand', v_hand,
    'settle', v_settle,
    'paid_on', v_paid,
    'hand_rank', v_rank,
    'hand_high', v_high,
    'hand_low', v_low,
    'created_at', v_created
  );
end;
$$;

revoke all on function public.add_promotion_entry(uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date, smallint, smallint, smallint) from public;
revoke all on function public.update_promotion_entry(uuid, uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date, smallint, smallint, smallint) from public;
revoke all on function public.set_promotion_day(uuid, uuid, date, boolean) from public;
grant execute on function public.add_promotion_entry(uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date, smallint, smallint, smallint) to authenticated;
grant execute on function public.update_promotion_entry(uuid, uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date, smallint, smallint, smallint) to authenticated;
grant execute on function public.set_promotion_day(uuid, uuid, date, boolean) to authenticated;

notify pgrst, 'reload schema';
