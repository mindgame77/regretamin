-- Step 2 fixes: the result block's phrase is chosen once at random and saved with the report, so the same phrase shows every time it opens.
-- report_phrase_save writes result.job.phrase only when none is saved yet (first one wins, so two tabs opening at once agree), for the
-- owner's own finished report paid as 'full'. It returns the saved pick. NOT applied to the live database: the PM applies it. If it is not
-- installed the page falls back to a pick made from the report's id, which is also the same every time.
do $wrapci$
begin
  if to_regprocedure('public.report_paid(uuid)') is null or to_regclass('public.ready_reports') is null then
    raise notice 'report_paid not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.report_phrase_save(p_report uuid, p_pick jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $body$
declare cur jsonb;
begin
  if auth.uid() is null or coalesce(jsonb_typeof(p_pick), '') <> 'object' or jsonb_typeof(p_pick->'p') is distinct from 'number' then return null; end if;
  if not exists (select 1 from ready_reports r where r.id = p_report and r.user_id = auth.uid() and r.status = 'done' and r.result is not null)
     or not coalesce(report_paid(p_report), false) then return null; end if;
  update ready_reports r set result = jsonb_set(r.result, '{job,phrase}',
      jsonb_build_object('k', p_pick->>'k', 'p', (p_pick->>'p')::int, 'q', case when jsonb_typeof(p_pick->'q') = 'number' then to_jsonb((p_pick->>'q')::int) else 'null'::jsonb end), true)
    where r.id = p_report and r.user_id = auth.uid() and jsonb_typeof(r.result->'job') = 'object' and (r.result->'job'->'phrase') is null;
  select r.result->'job'->'phrase' into cur from ready_reports r where r.id = p_report and r.user_id = auth.uid();
  return cur;
end
$body$
$fn$;
  execute 'revoke all on function public.report_phrase_save(uuid, jsonb) from public, anon';
  execute 'grant execute on function public.report_phrase_save(uuid, jsonb) to authenticated, service_role';
end
$wrapci$;
