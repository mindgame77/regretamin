-- PROPOSAL for the PM to review and apply (or skip): the founder deletes a report, so the startup's facts, quotes and matches go.
-- Answer 4 of claude/my-investors-step3-answers.md: when the founder deletes the deck or report themselves, those rows are really removed.
-- Today "the founder deletes the deck" is one action: the delete button on My score (launch/js/app.js, sb.from('ready_reports').delete(),
-- allowed by the policy ready_reports_owner_delete). The retention job only removes the deck FILE and leaves the report, so the facts stay.
-- A new trigger on ready_reports (new object, nothing existing is changed). Account deletion needs nothing: mi_startups.user_id
-- references auth.users on delete cascade, and delete_my_account deletes the auth user, so every new table follows.
-- Choice made here: deleting ANY version of a startup removes that startup's facts (the next researched version makes them again).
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
begin
  delete from mi_startups where user_id = old.user_id and name_key = lower(btrim(coalesce(old.result->'company'->>'name', ''))) and name_key <> '';
  return old;
end
$body$$fn$;
  execute 'revoke all on function public._mi_report_deleted() from public, anon, authenticated';
  execute 'drop trigger if exists mi_forget_on_report_delete on public.ready_reports';
  execute 'create trigger mi_forget_on_report_delete after delete on public.ready_reports for each row execute function public._mi_report_deleted()';
end
$mig$;
