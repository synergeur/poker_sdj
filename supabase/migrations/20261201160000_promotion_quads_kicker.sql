-- Four of a kind needs the quads rank and a different kicker.

do $$
declare
  r record;
  v_sql text;
  v_old text := 'or (v_rank not in (10, 7, 3) and (v_high is null or v_high < 2 or v_high > 14 or v_low is not null))';
  v_new text := 'or (v_rank = 8 and (v_high is null or v_low is null or v_high < 2 or v_high > 14 or v_low < 2 or v_low > 14 or v_high = v_low))
        or (v_rank not in (10, 7, 3, 8) and (v_high is null or v_high < 2 or v_high > 14 or v_low is not null))';
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc as p
    join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('add_promotion_entry', 'update_promotion_entry')
  loop
    v_sql := pg_get_functiondef(r.sig);
    if position(v_old in v_sql) > 0 and position('v_rank = 8 and' in v_sql) = 0 then
      execute replace(v_sql, v_old, v_new);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
