-- My investors, step 2: the tabs. Additive. Not applied by hand.
-- mi_tabs() = one tab per startup name for the signed-in owner, each following the newest report whose research is paid.
-- Same gate as mi_list: owner only, research paid (_ready_charged(report,'research')). A report without paid research has no tab.
-- Returns [{report, name, at}], newest first. Nothing for anon or for a user with no paid research.
do $mig$
begin
  if to_regclass('public.ready_reports') is null or to_regprocedure('public._ready_charged(uuid, text)') is null then
    raise notice 'ready_reports or _ready_charged missing, skipping';
    return;
  end if;

  execute $fn$
create or replace function public.mi_tabs()
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select coalesce(jsonb_agg(jsonb_build_object('report', t.id, 'name', t.nm, 'at', t.at) order by t.at desc, t.id), '[]'::jsonb)
  from (
    select distinct on (lower(btrim(r.result->'company'->>'name')))
           r.id, btrim(r.result->'company'->>'name') as nm, coalesce(r.finished_at, r.created_at) as at
      from ready_reports r
     where auth.uid() is not null and r.user_id = auth.uid() and r.result is not null
       and nullif(btrim(r.result->'company'->>'name'), '') is not null
       and public._ready_charged(r.id, 'research')
     order by lower(btrim(r.result->'company'->>'name')), coalesce(r.finished_at, r.created_at) desc, r.id
  ) t
$body$$fn$;
  execute 'revoke all on function public.mi_tabs() from public, anon';
  execute 'grant execute on function public.mi_tabs() to authenticated, service_role';
end
$mig$;
