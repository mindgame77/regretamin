-- "Am I ready to pitch?": a full research that was charged but not saved can be finished without a second charge
-- (PR 574 follow-up, 29 Nov 2026: a run took the 15 credits, stopped, saved nothing, and pressing again said "out of credits").
-- Additive: one read-only function. Credits, ready_charge and ready_credits_ok are not changed.
--   ready_research_charged(report): true when the signed-in user's balance already holds a 'research' charge for that report.
--   /api/research asks it first; when true it skips the credit check (ready_charge already returns 'ok' with cost 0 for a
--   report it charged before, so no second charge can happen either way).
do $wrapci$
begin
  if to_regprocedure('public._ready_charged(uuid, text)') is null then
    raise notice '_ready_charged not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.ready_research_charged(p_report uuid)
returns boolean
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select coalesce(_ready_charged(p_report, 'research'), false)
$body$$fn$;
  execute 'revoke all on function public.ready_research_charged(uuid) from public, anon';
  execute 'grant execute on function public.ready_research_charged(uuid) to authenticated';
end
$wrapci$;
