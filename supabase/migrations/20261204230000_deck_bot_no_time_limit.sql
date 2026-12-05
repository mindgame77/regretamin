-- The research bot has no time limit (founder, 4 Dec 20:48: "No backup research on the site... Only the research bot writes reports"; "We don't do
-- report of 15 min"). Until now a job still open after 15 minutes was marked failed ('timeout'), the bot's late answer was refused (not_open) and the
-- site made the report with its own research. The site no longer does that, so a job stays open until the bot submits.
-- ONE function body changes: deck_bot_expire() no longer expires anything. It keeps its name, its grants and its return type (an integer: how many
-- jobs it expired, now always 0), so report_bot_queue and deck_bot_submit, which call it, are not touched. Nothing is deleted, no table changes.
-- Guarded like the migration before it: on a database without the bot's tables (a fresh test database) it does nothing.
do $$
begin
  if to_regprocedure('public.deck_bot_expire()') is null or to_regclass('public.deck_research_jobs') is null then
    raise notice 'deck_bot_no_time_limit: skipped (deck_bot_expire or deck_research_jobs missing)';
    return;
  end if;
  execute $mig$
create or replace function public.deck_bot_expire() returns integer
language plpgsql security definer set search_path to 'public', 'pg_temp' as $f$
begin
  return 0;
end $f$;
revoke all on function public.deck_bot_expire() from public, anon, authenticated;
comment on table public.deck_research_jobs is 'Deck research done by the owner''s bot. result = the answers (RUNBOOK). Service role only. No time limit: a job stays open until the bot submits (4 Dec 2026).';
  $mig$;
end $$;
