-- Best-hand climb can be set after the promotion exists, including one that already has a log.

create or replace function public.set_promotion_climb(
  p_organization_id uuid,
  p_promotion_id uuid,
  p_climb_amount numeric
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_climb numeric;
begin
  perform public.promotion_assert_write(p_organization_id, array[]::date[]);

  if p_climb_amount is null
    or p_climb_amount < 0
    or p_climb_amount > 999999.99
    or p_climb_amount <> round(p_climb_amount, 2)
  then
    raise exception 'invalid' using errcode = '22023';
  end if;

  v_climb := round(p_climb_amount, 2);

  update public.promotions
  set climb_amount = v_climb
  where id = p_promotion_id
    and organization_id = p_organization_id
    and kind = 'besthand';

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  return v_climb;
end;
$$;

revoke all on function public.set_promotion_climb(uuid, uuid, numeric) from public;
grant execute on function public.set_promotion_climb(uuid, uuid, numeric) to authenticated;

notify pgrst, 'reload schema';
