-- Best hand can carry the prize, or keep the same amount every night.

alter table public.promotions
  add column if not exists carry_over boolean not null default false;

update public.promotions
set carry_over = true
where kind = 'besthand';

create or replace function public.promotion_payload(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', promotion.id,
    'name', promotion.name,
    'kind', promotion.kind,
    'starts_on', promotion.starts_on,
    'ends_on', promotion.ends_on,
    'climb_mode', promotion.climb_mode,
    'start_amount', promotion.start_amount,
    'climb_amount', promotion.climb_amount,
    'carry_over', promotion.carry_over,
    'requirements', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', requirement.id,
          'label', requirement.label,
          'payout', requirement.payout,
          'applies_on', requirement.applies_on,
          'position', requirement.position
        )
        order by requirement.position
      )
      from public.promotion_requirements as requirement
      where requirement.promotion_id = promotion.id
    ), '[]'::jsonb)
  )
  from public.promotions as promotion
  where promotion.id = p_id;
$$;

do $$
declare
  src text;
  old_signature constant text := 'p_requirements jsonb';
  new_signature constant text := 'p_requirements jsonb, p_carry_over boolean';
  old_columns constant text := 'organization_id, name, kind, starts_on, ends_on, climb_mode, start_amount, climb_amount';
  new_columns constant text := 'organization_id, name, kind, starts_on, ends_on, climb_mode, start_amount, climb_amount, carry_over';
  old_value constant text := 'case when p_kind = ''cumulative'' then round(p_climb_amount, 2) else null end';
  new_value constant text := 'case when p_kind = ''cumulative'' then round(p_climb_amount, 2) else null end,
    case when p_kind = ''besthand'' then coalesce(p_carry_over, false) else false end';
begin
  select pg_get_functiondef('public.create_promotion(uuid, text, text, date, date, text, numeric, numeric, jsonb)'::regprocedure)
  into src;

  if position(old_signature in src) = 0
    or position(old_columns in src) = 0
    or position(old_value in src) = 0
  then
    raise exception 'create_promotion could not take the carry option';
  end if;

  src := replace(src, old_signature, new_signature);
  src := replace(src, old_columns, new_columns);
  src := replace(src, old_value, new_value);
  execute src;
end;
$$;

drop function public.create_promotion(uuid, text, text, date, date, text, numeric, numeric, jsonb);

revoke all on function public.create_promotion(uuid, text, text, date, date, text, numeric, numeric, jsonb, boolean) from public;
grant execute on function public.create_promotion(uuid, text, text, date, date, text, numeric, numeric, jsonb, boolean) to authenticated;

notify pgrst, 'reload schema';
