-- One report, one price (build plan claude/plans/onboarding-redesign-build.md, step 1; founder, 2 Dec 2026).
-- The new job /api/report makes the report and the research in one run and charges 25 credits once, kind 'full'.
-- ADDITIVE ONLY. The old functions (ready_credits_ok, ready_charge, ready_picks_save, ready_picks_open, ready_research_charged,
-- _balance, mi_list, mi_firm, _mi_report) are not changed, not replaced and not called by anything below except the private
-- helpers _ready_charged and _ready_log, which are only read from. The old two-part path keeps working as it does today.
-- Not applied by the Developer: the PM reviews it and applies it. Safe to apply more than once.
--
--   report_credits_ok()          can this signed-in user afford one report now? Changes nothing. Cost 25.
--                                The 30 charges per 24 hours count all three kinds together: 'report', 'research' and 'full'.
--   report_charge(report)        takes the 25 credits once per report (kind 'full'; a second call returns cost 0, already).
--                                Paid credits first, then free ones, the same way ready_charge does it.
--   report_paid(report)          true when this user's balance holds a 'full' charge for that report (the check the new page
--                                reads behind; a field on the report row can never stand for it, the owner may edit their row).
--   report_claim(report)         the one job at a time: takes the report row for this run unless another run is alive
--                                (its heartbeat is under 4 minutes old). Returns true or false.
--   report_progress(report, job) merges a small object into result.job (the progress the reading screen shows, and after the
--                                charge the draft a second press finishes from). Owner only.
--   report_picks_log(report, picks)  after the charge: stores the final firm list in the private store, opened, and writes the
--                                suggestion log the picker's rotation reads (the same log ready_picks_save / _open write).
--
-- Nothing here gives a visitor anything they have not paid for: report_picks_log and report_progress need the owner's own
-- report; report_picks_log also needs the 'full' charge.
do $wrapone$
begin
  if to_regclass('public.check_balances') is null or to_regclass('public.ready_reports') is null or to_regclass('public.credit_log') is null
     or to_regprocedure('public._balance(uuid)') is null or to_regprocedure('public._ready_charged(uuid, text)') is null
     or to_regprocedure('public._ready_log(uuid, integer)') is null or to_regclass('public.ready_report_picks') is null then
    raise notice 'credits or picker tables not present, skipping';
    return;
  end if;

  execute $fn$
create or replace function public.report_credits_ok() returns jsonb
language plpgsql security definer set search_path to 'public' as $body$
declare b public.check_balances; cost integer := 25; n integer;
begin
  if auth.uid() is null then return jsonb_build_object('status', 'sign_in'); end if;
  b := _balance(null);
  select count(*) into n from credit_log where balance_id = b.id and kind in ('report', 'research', 'full') and created_at > now() - interval '24 hours';
  if n >= 30 then return jsonb_build_object('status', 'limit', 'need', cost, 'left', b.free_left + b.paid_left); end if;
  if b.free_left + b.paid_left < cost then return jsonb_build_object('status', 'out', 'need', cost, 'left', b.free_left + b.paid_left); end if;
  return jsonb_build_object('status', 'ok', 'need', cost, 'left', b.free_left + b.paid_left);
end $body$$fn$;

  execute $fn$
create or replace function public.report_charge(p_report uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $body$
declare uid uuid := auth.uid(); b public.check_balances; cost integer := 25; n integer; pp integer; fp integer;
begin
  if uid is null then return jsonb_build_object('status', 'sign_in'); end if;
  if not exists (select 1 from ready_reports where id = p_report and user_id = uid) then return jsonb_build_object('status', 'not_found'); end if;
  b := _balance(null);
  if exists (select 1 from credit_log where balance_id = b.id and report_id = p_report and kind = 'full') then
    return jsonb_build_object('status', 'ok', 'cost', 0, 'left', b.free_left + b.paid_left, 'already', true);
  end if;
  select count(*) into n from credit_log where balance_id = b.id and kind in ('report', 'research', 'full') and created_at > now() - interval '24 hours';
  if n >= 30 then return jsonb_build_object('status', 'limit', 'need', cost, 'left', b.free_left + b.paid_left); end if;
  if b.free_left + b.paid_left < cost then return jsonb_build_object('status', 'out', 'need', cost, 'left', b.free_left + b.paid_left); end if;
  pp := least(b.paid_left, cost);
  fp := cost - pp;
  update check_balances set paid_left = paid_left - pp, free_left = free_left - fp, updated_at = now() where id = b.id;
  insert into credit_log(balance_id, report_id, kind, amount, free_part, paid_part) values (b.id, p_report, 'full', -cost, fp, pp);
  return jsonb_build_object('status', 'ok', 'cost', cost, 'left', b.free_left + b.paid_left - cost);
end $body$$fn$;

  execute $fn$
create or replace function public.report_paid(p_report uuid) returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp' as $body$
  select coalesce(_ready_charged(p_report, 'full'), false)
$body$$fn$;

  execute $fn$
create or replace function public.report_claim(p_report uuid) returns boolean
language plpgsql security definer set search_path to 'public', 'pg_temp' as $body$
declare n integer;
begin
  if auth.uid() is null then return false; end if;
  update ready_reports r set status = 'working', error = null,
         result = jsonb_set(coalesce(r.result, '{}'::jsonb), '{job}',
                    coalesce(r.result->'job', '{}'::jsonb) || jsonb_build_object('v', 1, 'kind', 'full', 'beat', now(), 'fail', null), true)
   where r.id = p_report and r.user_id = auth.uid()
     and (r.status in ('new', 'failed')
          or (r.status = 'working' and coalesce(nullif(r.result->'job'->>'beat', '')::timestamptz, '-infinity'::timestamptz) < now() - interval '4 minutes'
              and r.result->'job'->>'kind' = 'full'));
  get diagnostics n = row_count;
  return n = 1;
end $body$$fn$;

  execute $fn$
create or replace function public.report_progress(p_report uuid, p_job jsonb) returns boolean
language plpgsql security definer set search_path to 'public', 'pg_temp' as $body$
declare n integer;
begin
  if auth.uid() is null or coalesce(jsonb_typeof(p_job), '') <> 'object' then return false; end if;
  update ready_reports r
     set result = jsonb_set(coalesce(r.result, '{}'::jsonb), '{job}', coalesce(r.result->'job', '{}'::jsonb) || p_job || jsonb_build_object('beat', now()), true)
   where r.id = p_report and r.user_id = auth.uid() and r.status = 'working' and r.result->'job'->>'kind' = 'full';
  get diagnostics n = row_count;
  return n = 1;
end $body$$fn$;

  execute $fn$
create or replace function public.report_picks_log(p_report uuid, p_picks jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $body$
declare n int := 0;
begin
  if auth.uid() is null or not exists (select 1 from ready_reports r where r.id = p_report and r.user_id = auth.uid()) then
    return jsonb_build_object('status', 'not_found'); end if;
  if not _ready_charged(p_report, 'full') then return jsonb_build_object('status', 'not_charged'); end if;
  if coalesce(jsonb_typeof(p_picks), '') <> 'object' or coalesce(jsonb_typeof(p_picks->'firms'), '') <> 'array' then return jsonb_build_object('status', 'bad_request'); end if;
  insert into ready_report_picks (report_id, user_id, picks, logged_free, opened_at)
  values (p_report, auth.uid(), jsonb_build_object(
    'firms', coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(p_picks->'firms') with ordinality as e(x, i) where i <= 15), '[]'::jsonb),
    'outstanding', p_picks->'outstanding', 'wider', coalesce(p_picks->'wider', 'false'::jsonb)), true, now())
  on conflict (report_id) do update set picks = excluded.picks, logged_free = true, opened_at = coalesce(ready_report_picks.opened_at, now()), updated_at = now();
  n := _ready_log(p_report, null);
  return jsonb_build_object('status', 'ok', 'logged', n);
end $body$$fn$;

  execute 'revoke all on function public.report_credits_ok(), public.report_charge(uuid), public.report_paid(uuid), public.report_claim(uuid), public.report_progress(uuid, jsonb), public.report_picks_log(uuid, jsonb) from public, anon';
  execute 'grant execute on function public.report_credits_ok(), public.report_charge(uuid), public.report_paid(uuid), public.report_claim(uuid), public.report_progress(uuid, jsonb), public.report_picks_log(uuid, jsonb) to authenticated';
  execute 'comment on function public.report_charge(uuid) is ''One report: takes 25 credits once per report (credit_log kind full). Counts with report and research against the 30 per 24 hours.''';
end
$wrapone$;
