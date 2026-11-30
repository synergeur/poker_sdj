-- Overview, my information, and in-dev are separate scopes.
-- Creating or deleting a promotion also needs back-edit.

insert into public.scopes (key, description)
values
  ('overview', 'Open the establishment overview.'),
  ('my_information', 'Open my information.'),
  ('in_dev', 'See sections that are still in development.')
on conflict (key) do update
set description = excluded.description;

insert into public.role_scopes (role_id, scope_key)
select roles.id, added.scope_key
from public.roles as roles
cross join (
  values ('overview'), ('my_information')
) as added(scope_key)
on conflict do nothing;

do $$
declare
  fn record;
  src text;
  guard constant text := 'perform public.promotion_assert_write(p_organization_id, array[]::date[]);';
  replacement constant text := $sql$perform public.promotion_assert_write(p_organization_id, array[]::date[]);
  if not public.has_scope(p_organization_id, 'promotions_back_edit') then
    raise exception 'forbidden' using errcode = '42501';
  end if;$sql$;
begin
  for fn in
    select p.oid::regprocedure as sig, p.proname as name
    from pg_proc as p
    join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('create_promotion', 'delete_promotion')
  loop
    src := pg_get_functiondef(fn.sig);
    if position('promotions_back_edit' in src) > 0 then
      continue;
    end if;
    if position(guard in src) = 0 then
      raise exception 'promotion write guard was not found in %', fn.sig;
    end if;
    execute replace(src, guard, replacement);
  end loop;
end;
$$;

do $$
declare
  src text;
  marker constant text := '(v_role_id, ''promotions_back_edit'')';
  added constant text := '(v_role_id, ''promotions_back_edit''),
    (v_role_id, ''overview''),
    (v_role_id, ''my_information'')';
begin
  select pg_get_functiondef(p.oid)
    into src
  from pg_proc as p
  join pg_namespace as n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'ensure_poker_supervisor_role';

  if src is null then
    raise exception 'ensure_poker_supervisor_role was not found';
  end if;
  if position('my_information' in src) = 0 then
    if position(marker in src) = 0 then
      raise exception 'poker supervisor scope list was not found';
    end if;
    execute replace(src, marker, added);
  end if;
end;
$$;

notify pgrst, 'reload schema';
