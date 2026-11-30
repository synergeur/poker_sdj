-- Overview and My information start on for each account, and a scope
-- manager can turn them off. They are not part of a role, so a built-in
-- role cannot lock them on.

delete from public.role_scopes
where scope_key in ('overview', 'my_information');

insert into public.member_scopes (organization_id, user_id, scope_key)
select member.organization_id, member.user_id, scope.key
from public.organization_members as member
cross join public.scopes as scope
where member.is_owner = false
  and scope.key in ('overview', 'my_information')
on conflict do nothing;

do $$
declare
  src text;
  addition constant text := $sql$
  insert into public.member_scopes (organization_id, user_id, scope_key)
  select p_organization_id, p_user_id, incoming.scope_key
  from unnest(array['overview', 'my_information']) as incoming(scope_key)
  on conflict do nothing;

  $sql$;
begin
  select pg_get_functiondef(p.oid)
    into src
  from pg_proc as p
  join pg_namespace as n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'create_organization_member'
    and pg_get_function_identity_arguments(p.oid) = 'p_organization_id uuid, p_user_id uuid, p_role_id uuid, p_scopes text[]';

  if src is null then
    raise exception 'create_organization_member was not found';
  end if;

  if position('array[''overview'', ''my_information'']' in src) = 0 then
    if position('insert into public.audit_logs' in src) = 0 then
      raise exception 'create_organization_member audit insert was not found';
    end if;
    execute replace(src, 'insert into public.audit_logs', addition || 'insert into public.audit_logs');
  end if;
end;
$$;

do $$
declare
  src text;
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

  src := regexp_replace(src, ',\s*\(v_role_id,\s*''overview''\)', '', 'g');
  src := regexp_replace(src, ',\s*\(v_role_id,\s*''my_information''\)', '', 'g');
  execute src;
end;
$$;

notify pgrst, 'reload schema';
