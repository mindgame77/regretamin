-- Deck reports are put together on the server once the research bot has answered (21 Dec 2026, founder: "We should just post it, and
-- then when he opens, he sees it"). report_finish_todo: the one report waiting longest (bot answered over 45 seconds ago, last 3 days).
-- report_finish_tick (pg_cron, every minute): calls the edge function report-finish only when such a report exists.
-- Guarded: a database without the research bot or pg_net/pg_cron (CI) skips it.
do $guard$
begin
  if to_regclass('public.deck_research_jobs') is null then return; end if;
  execute $sql$
create or replace function public.report_finish_todo()
returns table (id uuid, user_id uuid) language sql security definer set search_path = public, pg_temp as $f$
  -- Skipped: a report whose founder had no credits at the last try (24 hours), and a second upload of the same deck by the same founder
  -- (founder, 21 Dec: it is not charged again): only the first of a founder's reports with one deck name is finished here.
  select r.id, r.user_id from ready_reports r
    join lateral (select j.finished_at from deck_research_jobs j where j.report_id = r.id and j.status = 'done' order by j.finished_at desc limit 1) j on true
   where r.status = 'working' and r.result->'job'->>'bot' = 'answered'
     and j.finished_at < now() - interval '45 seconds' and r.created_at > now() - interval '3 days'
     and coalesce(nullif(r.result->'job'->>'beat', '')::timestamptz, '-infinity'::timestamptz) < now() - interval '2 minutes'
     and coalesce(nullif(r.result->'job'->>'finish_skip', '')::timestamptz, '-infinity'::timestamptz) < now() - interval '24 hours'
     and not exists (select 1 from ready_reports o where o.user_id = r.user_id and o.id <> r.id and o.deck_name = r.deck_name
                      and (o.status = 'done' or (o.status = 'working' and o.created_at < r.created_at)))
   order by j.finished_at limit 1
$f$;
create or replace function public.report_finish_skip(p_report uuid) returns void
language sql security definer set search_path = public, pg_temp as $f$
  update ready_reports r set result = jsonb_set(r.result, '{job}', (r.result->'job') || jsonb_build_object('finish_skip', now()), true)
   where r.id = p_report and r.status = 'working'
$f$;
create or replace function public.report_finish_tick() returns jsonb
language plpgsql security definer set search_path = public as $f$
declare req bigint;
begin
  if not exists (select 1 from public.report_finish_todo()) then return jsonb_build_object('skipped', 'nothing waits'); end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return jsonb_build_object('skipped', 'no pg_net'); end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := jsonb_build_object(''content-type'', ''application/json''), timeout_milliseconds := 290000)'
    into req using 'https://sxxgvkdwgiouyqciztec.supabase.co/functions/v1/report-finish';
  return jsonb_build_object('request', req);
exception when others then
  raise warning 'report_finish_tick: %', sqlerrm;
  return jsonb_build_object('error', sqlerrm);
end $f$;
revoke all on function public.report_finish_todo(), public.report_finish_skip(uuid), public.report_finish_tick() from public, anon, authenticated;
grant execute on function public.report_finish_todo(), public.report_finish_skip(uuid) to service_role;
  $sql$;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'report-finish';
    perform cron.schedule('report-finish', '* * * * *', 'select public.report_finish_tick()');
  end if;
end $guard$;
