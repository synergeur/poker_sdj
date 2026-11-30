-- A best hand can have several winners on the same day.
-- Called is separate from paid: the won date stays, and the paid date is recorded when the money goes out.

drop index if exists public.promotion_entries_besthand_day_idx;

alter table public.promotion_entries
  add column if not exists paid_on date;

alter table public.promotion_entries drop constraint if exists promotion_entries_settle;
alter table public.promotion_entries
  add constraint promotion_entries_settle check (settle is null or settle in ('tonight', 'call', 'called', 'settled'));

update public.promotion_entries
set paid_on = entered_on
where settle in ('tonight', 'settled')
  and paid_on is null;

drop function if exists public.add_promotion_entry(uuid, uuid, date, time, uuid, boolean, text, text, text, text, text);
drop function if exists public.update_promotion_entry(uuid, uuid, uuid, date, time, uuid, boolean, text, text, text, text, text);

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
  p_paid_on date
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
      or v_settle not in ('tonight', 'call')
      or char_length(v_player) < 1
      or char_length(v_player) > 80
      or char_length(v_hand) < 1
      or char_length(v_hand) > 120
      or char_length(v_phone) > 40
      or (v_settle = 'call' and char_length(v_phone) < 1)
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
  end if;

  insert into public.promotion_entries (
    promotion_id, organization_id, requirement_id, entered_on, entered_at, won, comment, player_name, player_phone, hand, settle, paid_on
  )
  values (
    v_promotion.id, p_organization_id, v_requirement.id, p_entered_on, p_entered_at, v_won, v_comment, v_player, v_phone, v_hand, v_settle, v_paid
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
  p_paid_on date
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
      or v_settle not in ('tonight', 'call', 'called', 'settled')
      or char_length(v_player) < 1
      or char_length(v_player) > 80
      or char_length(v_hand) < 1
      or char_length(v_hand) > 120
      or char_length(v_phone) > 40
      or (v_settle <> 'tonight' and char_length(v_phone) < 1)
      or (v_settle = 'settled' and (v_paid is null or v_paid < p_entered_on))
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
  else
    v_won := coalesce(p_won, false);
    v_player := '';
    v_phone := '';
    v_hand := '';
    v_settle := null;
    v_paid := null;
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
    'created_at', v_created
  );
end;
$$;

revoke all on function public.add_promotion_entry(uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date) from public;
revoke all on function public.update_promotion_entry(uuid, uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date) from public;
grant execute on function public.add_promotion_entry(uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date) to authenticated;
grant execute on function public.update_promotion_entry(uuid, uuid, uuid, date, time, uuid, boolean, text, text, text, text, text, date) to authenticated;

notify pgrst, 'reload schema';
