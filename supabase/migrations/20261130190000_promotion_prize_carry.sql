-- Best hand adds the prize again after a closed night with no four of a kind.
-- It does not keep a separate climb amount.

do $$
declare
  src text;
  original text;
  old_check constant text := $old$or p_climb_amount is null
      or p_climb_amount < 0
      or p_climb_amount > 999999.99
      or v_count <> 1$old$;
  new_check constant text := $new$or v_count <> 1$new$;
  old_insert constant text := $old$case when p_kind in ('cumulative', 'besthand') then round(p_climb_amount, 2) else null end$old$;
  new_insert constant text := $new$case when p_kind = 'cumulative' then round(p_climb_amount, 2) else null end$new$;
begin
  select pg_get_functiondef(p.oid)
  into src
  from pg_proc as p
  join pg_namespace as n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'create_promotion';

  original := src;
  if position(old_check in src) = 0 or position(old_insert in src) = 0 then
    raise exception 'best-hand climb check was not found in create_promotion';
  end if;
  src := replace(src, old_check, new_check);
  src := replace(src, old_insert, new_insert);
  if src = original then
    raise exception 'create_promotion was not rewritten';
  end if;
  execute src;
end;
$$;
