-- PROPOSAL for the PM to review and apply (or skip): the founder deletes a report, so the startup's facts, quotes and matches go.
-- Answer 4 of claude/my-investors-step3-answers.md: when the founder deletes the deck or report themselves, those rows are really removed.
-- Today "the founder deletes the deck" is one action: the delete button on My score (launch/js/app.js, sb.from('ready_reports').delete(),
-- allowed by the policy ready_reports_owner_delete). The retention job only removes the deck FILE and leaves the report, so the facts stay.
-- A new trigger on ready_reports (new object, nothing existing is changed). Account deletion needs nothing: mi_startups.user_id
-- references auth.users on delete cascade, and delete_my_account deletes the auth user, so every new table follows.
-- Rules (founder, step 3 fix):
--   1. No other paid-research report of that name is left: the startup is deleted (facts, quotes, matches follow by cascade).
--   2. Others are left, and the deleted report is the one the facts were made from (facts_report): that startup's facts, matches and
--      line ledger are deleted and facts_report is cleared, so they are remade from the newest version left.
--   3. Otherwise nothing changes.
-- "Paid research" is judged from credit_log for the report's owner, not from auth.uid(), so it also holds when the delete is not the owner's session.
do $mig$
begin
  if to_regclass('public.mi_startups') is null or to_regclass('public.ready_reports') is null then
    raise notice 'prerequisites not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public._mi_report_deleted()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
declare k text; sid uuid; fr uuid;
begin
  k := lower(btrim(coalesce(old.result->'company'->>'name', '')));
  if k = '' then return old; end if;
  select id, facts_report into sid, fr from mi_startups where user_id = old.user_id and name_key = k;
  if sid is null then return old; end if;
  if not exists (
    select 1 from ready_reports r
     where r.user_id = old.user_id and r.id <> old.id and r.result is not null
       and lower(btrim(coalesce(r.result->'company'->>'name', ''))) = k
       and exists (select 1 from credit_log l join check_balances b on b.id = l.balance_id
                    where l.report_id = r.id and l.kind = 'research' and b.user_id = old.user_id)) then
    delete from mi_startups where id = sid;
  elsif fr is not distinct from old.id then
    delete from mi_facts where startup_id = sid;
    delete from mi_line_checked where startup_id = sid;
    update mi_startups set facts_report = null, facts_at = null where id = sid;
  end if;
  return old;
end
$body$$fn$;
  execute 'revoke all on function public._mi_report_deleted() from public, anon, authenticated';
  execute 'drop trigger if exists mi_forget_on_report_delete on public.ready_reports';
  execute 'create trigger mi_forget_on_report_delete after delete on public.ready_reports for each row execute function public._mi_report_deleted()';
end
$mig$;
