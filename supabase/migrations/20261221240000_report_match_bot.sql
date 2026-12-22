-- The deck report's "You have" line on the firm cards goes to the research bot (21 Dec 2026, founder: "Go ahead"): the site no longer
-- calls Anthropic for it. A report is saved with research.match = {ok:false, waiting:'bot'}; ai_bot_todo lists done reports (last
-- 30 days) whose match is not ok, the bot answers through ai-bot (kind "report"), ai-bot checks the answer with
-- launch/functions/api/_ready/match.js and saves it with ai_report_match_save. A claim (research.match.claim_at) holds a report 5 minutes.
-- Guarded: a database without the AI jobs (CI) skips it.
do $guard$
declare d text;
begin
  if to_regprocedure('public.ai_bot_todo(int)') is null then return; end if;
  execute $sql$
create or replace function public.ai_report_match_claim(p_report uuid, p_take boolean)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $f$
declare n int;
begin
  update ready_reports r set result = jsonb_set(r.result, '{research,match}', coalesce(r.result#>'{research,match}', '{}'::jsonb)
           || jsonb_build_object('claim_at', case when p_take then to_jsonb(now()) else 'null'::jsonb end), true)
   where r.id = p_report and r.status = 'done' and coalesce(r.result#>>'{research,match,ok}', '') <> 'true'
     and (not p_take or coalesce(nullif(r.result#>>'{research,match,claim_at}', '')::timestamptz, '-infinity'::timestamptz) < now() - interval '5 minutes');
  get diagnostics n = row_count;
  return n = 1;
end $f$;
create or replace function public.ai_report_match_save(p_report uuid, p_investors jsonb, p_matched int)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $f$
declare n int;
begin
  if jsonb_typeof(p_investors) <> 'array' then return false; end if;
  update ready_reports r set result = jsonb_set(jsonb_set(r.result, '{research,investors}', p_investors, true),
           '{research,match}', jsonb_build_object('ok', true, 'matched', greatest(0, coalesce(p_matched, 0)), 'by', 'bot', 'at', now()), true)
   where r.id = p_report and r.status = 'done' and coalesce(r.result#>>'{research,match,ok}', '') <> 'true'
     and jsonb_array_length(coalesce(r.result#>'{research,investors}', '[]'::jsonb)) = jsonb_array_length(p_investors);
  get diagnostics n = row_count;
  return n = 1;
end $f$;
revoke all on function public.ai_report_match_claim(uuid, boolean), public.ai_report_match_save(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.ai_report_match_claim(uuid, boolean), public.ai_report_match_save(uuid, jsonb, int) to service_role;
  $sql$;
  d := pg_get_functiondef('public.ai_bot_todo(int)'::regprocedure);
  if position('A done report' in d) = 0 then
    execute replace(d, '  for r in select x.id, x.user_id from ready_reports x where x.status = ''done'' and x.created_at > now() - interval ''30 days''
            order by x.created_at desc limit 60 loop',
'  -- A done report whose "You have" line waits (or failed before 21 Dec), not held by a bot.
  for r in select x.id, x.user_id from ready_reports x
            where x.status = ''done'' and x.created_at > now() - interval ''30 days''
              and jsonb_typeof(x.result#>''{research,match}'') = ''object'' and coalesce(x.result#>>''{research,match,ok}'', '''') <> ''true''
              and jsonb_array_length(coalesce(x.result#>''{research,investors}'', ''[]''::jsonb)) > 0
              and coalesce(nullif(x.result#>>''{research,match,claim_at}'', '''')::timestamptz, ''-infinity''::timestamptz) < now() - interval ''5 minutes''
            order by x.created_at desc limit n loop
    exit when jsonb_array_length(res) >= n;
    res := res || jsonb_build_array(jsonb_build_object(''kind'', ''report'', ''user'', r.user_id, ''report'', r.id));
  end loop;
  for r in select x.id, x.user_id from ready_reports x where x.status = ''done'' and x.created_at > now() - interval ''30 days''
            order by x.created_at desc limit 60 loop');
  end if;
end $guard$;
