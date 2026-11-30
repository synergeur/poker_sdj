-- Promotions has three scopes. Entries opens the page and covers the current day.
-- Stats shows the stats panel. Back-edit is required to change an earlier day.

insert into public.scopes (key, description)
values
  ('promotions_entries', 'Open promotions and log the current day.'),
  ('promotions_stats', 'See the promotions stats panel.'),
  ('promotions_back_edit', 'Edit promotion entries from before today.')
on conflict (key) do update
set description = excluded.description;

insert into public.role_scopes (role_id, scope_key)
select granted.role_id, added.scope_key
from public.role_scopes as granted
cross join (
  values ('promotions_entries'), ('promotions_stats'), ('promotions_back_edit')
) as added(scope_key)
where granted.scope_key = 'promotions'
on conflict do nothing;

insert into public.member_scopes (organization_id, user_id, scope_key)
select granted.organization_id, granted.user_id, added.scope_key
from public.member_scopes as granted
cross join (
  values ('promotions_entries'), ('promotions_stats'), ('promotions_back_edit')
) as added(scope_key)
where granted.scope_key = 'promotions'
on conflict do nothing;

create or replace function public.promotion_today()
returns date
language sql
stable
as $$
  select (timezone('America/Toronto', clock_timestamp()))::date;
$$;

create or replace function public.promotion_assert_write(p_organization_id uuid, p_dates date[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public.promotion_today();
begin
  if auth.uid() is null or not public.has_scope(p_organization_id, 'promotions_entries') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_dates, array[]::date[])) as day
    where day < v_today
  ) and not public.has_scope(p_organization_id, 'promotions_back_edit') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.promotion_today() from public;
revoke all on function public.promotion_assert_write(uuid, date[]) from public;

do $$
declare
  fn record;
  src text;
  original text;
  guard constant text := $guard$if auth.uid() is null or not public.has_scope(p_organization_id, 'promotions') then
    raise exception 'forbidden' using errcode = '42501';
  end if;$guard$;
  replacement text;
begin
  for fn in
    select p.oid::regprocedure as sig, p.proname as name
    from pg_proc as p
    join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'create_promotion',
        'delete_promotion',
        'add_promotion_entry',
        'update_promotion_entry',
        'delete_promotion_entry',
        'set_promotion_day',
        'ensure_poker_supervisor_role'
      )
  loop
    src := pg_get_functiondef(fn.sig);
    original := src;
    if fn.name = 'ensure_poker_supervisor_role' then
      src := replace(
        src,
        '(v_role_id, ''promotions'')',
        '(v_role_id, ''promotions_entries''),
    (v_role_id, ''promotions_stats''),
    (v_role_id, ''promotions_back_edit'')'
      );
    else
      replacement := case fn.name
        when 'create_promotion' then 'perform public.promotion_assert_write(p_organization_id, array[]::date[]);'
        when 'delete_promotion' then 'perform public.promotion_assert_write(p_organization_id, array[]::date[]);'
        when 'add_promotion_entry' then 'perform public.promotion_assert_write(p_organization_id, array[p_entered_on]);'
        when 'set_promotion_day' then 'perform public.promotion_assert_write(p_organization_id, array[p_entered_on]);'
        when 'update_promotion_entry' then 'perform public.promotion_assert_write(p_organization_id, array[p_entered_on, (select entered_on from public.promotion_entries where id = p_id and organization_id = p_organization_id)]);'
        when 'delete_promotion_entry' then 'perform public.promotion_assert_write(p_organization_id, array(select entered_on from public.promotion_entries where id = p_id and organization_id = p_organization_id));'
        else null
      end;
      if replacement is null or position(guard in src) = 0 then
        raise exception 'scope guard was not found in %', fn.sig;
      end if;
      src := replace(src, guard, replacement);
    end if;
    if src = original then
      raise exception 'scope guard was not rewritten for %', fn.sig;
    end if;
    execute src;
  end loop;
end;
$$;

drop policy if exists promotions_select on public.promotions;
create policy promotions_select
on public.promotions
for select
to authenticated
using (public.has_scope(organization_id, 'promotions_entries'));

drop policy if exists promotion_requirements_select on public.promotion_requirements;
create policy promotion_requirements_select
on public.promotion_requirements
for select
to authenticated
using (public.has_scope(organization_id, 'promotions_entries'));

drop policy if exists promotion_entries_select on public.promotion_entries;
create policy promotion_entries_select
on public.promotion_entries
for select
to authenticated
using (public.has_scope(organization_id, 'promotions_entries'));

drop policy if exists promotion_days_select on public.promotion_days;
create policy promotion_days_select
on public.promotion_days
for select
to authenticated
using (public.has_scope(organization_id, 'promotions_entries'));

delete from public.scopes where key = 'promotions';

notify pgrst, 'reload schema';
