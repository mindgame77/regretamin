-- Deck research rules of 6 Dec 2026 (docs/deck-research/02_research.md, "Coverage instead of limits"): the bot has no time limit, so the
-- 10-minute re-claim hold goes too. Until now a job the bot had taken but not finished became open to ANY bot again after 10 minutes of
-- silence, and next/claim still showed expires_at (created + 15 minutes) although nothing expires. Coverage research on a whole team slide
-- and every competitor can take longer than 10 minutes.
-- TWO function bodies change (names, arguments, grants and return types stay): deck_bot_next and deck_bot_claim.
--   * a job the bot took stays its own for 6 hours without an answer (claiming it again renews that), and only then is open to another bot;
--     this is a safety net for a crashed bot, not a time limit on the research
--   * expires_at is null (it was only a label: deck_bot_expire() has expired nothing since 20261204230000)
-- Nothing is deleted, no table changes. Guarded like the migrations before it: a database without the bot's tables skips it.
do $$
begin
  if to_regprocedure('public.deck_bot_next(integer)') is null or to_regprocedure('public.deck_bot_claim(uuid, text)') is null or to_regclass('public.deck_research_jobs') is null then
    raise notice 'deck_bot_no_claim_hold: skipped (deck_bot_next, deck_bot_claim or deck_research_jobs missing)';
    return;
  end if;
  execute $mig$
create or replace function public.deck_bot_next(p_limit integer default 5) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $f$
declare out jsonb;
begin
  perform deck_bot_expire();
  select coalesce(jsonb_agg(jsonb_build_object('job_id', j.id, 'report_id', j.report_id, 'status', j.status, 'created_at', j.created_at,
           'expires_at', null, 'deck_path', j.deck_path, 'deck_name', r.deck_name, 'note', r.note,
           'linkedin', r.linkedin, 'prompts', j.prompts) order by j.created_at), '[]'::jsonb) into out
    from (select * from deck_research_jobs
           where status = 'queued' or (status = 'working' and claimed_at < now() - interval '6 hours')
           order by created_at limit greatest(1, least(coalesce(p_limit, 5), 20))) j
    join ready_reports r on r.id = j.report_id;
  return out;
end $f$;

create or replace function public.deck_bot_claim(p_job uuid, p_bot text) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $f$
declare j deck_research_jobs; r ready_reports;
begin
  perform deck_bot_expire();
  update deck_research_jobs set status = 'working', bot_id = p_bot, claimed_at = now()
   where id = p_job and (status = 'queued' or (status = 'working' and (bot_id = p_bot or claimed_at < now() - interval '6 hours')))
  returning * into j;
  if not found then return null; end if;
  select * into r from ready_reports where id = j.report_id;
  return jsonb_build_object('job_id', j.id, 'report_id', j.report_id, 'status', j.status, 'created_at', j.created_at,
    'expires_at', null, 'deck_path', j.deck_path, 'deck_name', r.deck_name, 'note', r.note,
    'linkedin', r.linkedin, 'prompts', j.prompts);
end $f$;

revoke all on function public.deck_bot_next(integer), public.deck_bot_claim(uuid, text) from public, anon, authenticated;
grant execute on function public.deck_bot_next(integer), public.deck_bot_claim(uuid, text) to service_role;
  $mig$;
end $$;
