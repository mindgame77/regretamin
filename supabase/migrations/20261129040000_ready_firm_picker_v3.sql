-- "Am I ready to pitch?": firm suggestions and next-step advice, step 1 (claude/plans/firm-suggestions.md, founder 28 Nov 2026).
-- NOT YET APPLIED TO LIVE. The PM applies it after review; the file is then renamed to its recorded version.
-- Everything here is new; nothing existing is changed or removed:
--   * v2_firm_signal_journal   one row per firm and signal (optional sector and stage, '' when not set), with since and evidence.
--   * v2_signal_queue          firms whose deals or firm data changed; drained every 5 minutes (no AI).
--   * v2_signals_compute()     the six existing signals (+ 'down'), the very same rule as v2_refresh_firm_signals(), for some firms or all.
--   * v2_signals_recalc()      writes those firms' rows in v2_firm_signals and their journal rows, incl. the two new sector signals.
--   * v2_signals_drain()       takes queued firms and recalculates them; triggers on v2_deals, v2_startup_sectors, v2_funds and
--                              v2_top_firms queue the affected firms (statement-level, never break the writer).
--   * ready_suggestions        the suggestion log: one row per firm shown in a report. Nobody reads it directly.
--   * v2_ready_firms_v3()      the new picker: hard filters, points, the numbers for the ask check, rotation counts. Read-only.
--   * ready_report_picks       a report's firms, out of the founder's reach until the research is paid; ready_picks_save() stores
--                              them and logs the 2 the report shows (once), ready_picks_open() opens and logs the rest (once).
--   * admin_suggestions()      the admin table; null for anyone who is not an admin.
-- v2_ready_firms_geo and v2_ready_firms stay as they are: the site falls back to them when v2_ready_firms_v3 fails.
--
-- ONE WRITER for v2_firm_signals. Today the only writer is cron job 'v2-firm-signals' (41 9 * * *, select v2_refresh_firm_signals()).
-- This file schedules no job. Right after applying, the PM runs this swap, so v2_signals_recalc() becomes the only writer:
--   select cron.unschedule('v2-firm-signals');
--   select cron.schedule('v2-signals-daily', '41 9 * * *', 'select public.v2_signals_recalc(null)');   -- same time as the old job
--   select cron.schedule('v2-signals-queue', '*/5 * * * *', 'select public.v2_signals_drain(300)');
--   select public.v2_signals_recalc(null);   -- fills the journal; v2_firm_signals gets the same values (checked: 0 of 5,796 firms differ)
-- Keeping the old job next to these is not safe: v2_firm_signals has a primary key on firm_id, so its delete-all-and-insert and a
-- drain running at the same moment make one of them fail on a duplicate key. v2_signals_recalc() takes a lock, so its own two runs
-- never overlap. Until the swap is done, the triggers only fill v2_signal_queue (nothing drains it).
do $wrapci$
begin
  if to_regclass('public.v2_deals') is null or to_regclass('public.firm_summary') is null or to_regclass('public.v2_startups') is null
     or to_regclass('public.v2_startup_sectors') is null or to_regclass('public.v2_firm_signals') is null or to_regclass('public.v2_top_firms') is null
     or to_regclass('public.v2_funds') is null or to_regclass('public.ready_reports') is null or to_regclass('public.v2_founder_facts') is null
     or to_regclass('public.v2_firm_contacts') is null or to_regclass('public.v2_investor_principles') is null
     or to_regclass('public.credit_log') is null or to_regclass('public.check_balances') is null then
    raise notice 'v2 tables not present, skipping';
    return;
  end if;

  -- ---------------------------------------------------------------- signals journal
  execute $t$
create table if not exists public.v2_firm_signal_journal (
  firm_id    bigint not null,
  signal     text   not null,             -- top, lead, up, down, chain, spec, fund, sector_slowed, sector_stopped (new ones need no schema change)
  sector     text   not null default '',  -- a narrow sector (v2_startup_sectors.industry_name), '' when the signal is about the whole firm
  stage      text   not null default '',  -- a round name, '' when not about one stage
  since      date   not null default current_date,  -- the first day the signal was seen; kept while it holds
  evidence   jsonb,
  updated_at timestamptz not null default now(),
  primary key (firm_id, signal, sector, stage))$t$;
  execute 'alter table public.v2_firm_signal_journal enable row level security';
  execute 'revoke all on table public.v2_firm_signal_journal from public, anon, authenticated';
  execute 'create index if not exists v2_firm_signal_journal_sig on public.v2_firm_signal_journal (signal, sector)';

  execute 'create table if not exists public.v2_signal_queue (firm_id bigint primary key, queued_at timestamptz not null default now())';
  execute 'alter table public.v2_signal_queue enable row level security';
  execute 'revoke all on table public.v2_signal_queue from public, anon, authenticated';
  execute 'comment on table public.v2_signal_queue is ''Firms whose signals must be recalculated (firm_id 0 = all firms). Filled by triggers, drained by v2_signals_drain().''';

  -- The six signals, exactly as v2_refresh_firm_signals() computes them, for the given firms (null = all) and day.
  execute $fn$
create or replace function public.v2_signals_compute(p_firms bigint[] default null, p_today date default current_date)
returns table (firm_id bigint, deals_now integer, deals_prev integer, led_now integer, signals text[])
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  with w as (select p_today - 30 as e, p_today - 395 as m, p_today - 760 as s),
  mine as (select distinct v.startup_id from v2_deals v where p_firms is not null and v.firm_id = any(p_firms)),
  dd as (
    select d.firm_id, d.startup_id, d.deal_date, d.lead
      from v2_deals d
     where d.is_current and d.shown and d.deal_date is not null and d.deal_date <= p_today
       and d.deal_date_precision <> 'year'
       and (p_firms is null or d.startup_id in (select startup_id from mine))),
  c as (
    select dd.firm_id,
           count(*) filter (where dd.deal_date > w.m and dd.deal_date <= w.e)::int as now_,
           count(*) filter (where dd.deal_date > w.s and dd.deal_date <= w.m)::int as prev_,
           count(*) filter (where dd.deal_date > w.m and dd.deal_date <= w.e and dd.lead = 'yes')::int as led_
      from dd cross join w where p_firms is null or dd.firm_id = any(p_firms) group by dd.firm_id),
  top as (
    select t.firm_id from v2_top_firms t
     where t.list_year = (select max(list_year) from v2_top_firms) and t.world_rank is not null),
  fd as (select dd.firm_id, dd.startup_id, min(dd.deal_date) as d from dd group by 1, 2),
  pairs as (
    select a.firm_id as early, b.firm_id as later
      from fd a join fd b on b.startup_id = a.startup_id and b.firm_id <> a.firm_id and b.d > a.d
      join top t on t.firm_id = b.firm_id
     where p_firms is null or a.firm_id = any(p_firms)
     group by 1, 2 having count(*) >= 2),
  chain as (select early as firm_id from pairs group by 1 having count(*) >= 5),
  tot as (
    select v.firm_id, count(*) as n from v2_deals v
     where v.is_current and v.shown and v.deal_date > p_today - interval '3 years' and v.deal_date <= p_today
       and (p_firms is null or v.firm_id = any(p_firms))
     group by 1 having count(*) >= 10),
  spec as (
    select distinct x.firm_id from (
      select d.firm_id, sc.name, count(*) as n
        from v2_deals d
        join v2_startup_sectors ss on ss.startup_id = d.startup_id and ss.is_current
        join v2_sector sc using (sector_id)
       where d.is_current and d.shown and d.deal_date > p_today - interval '3 years' and d.deal_date <= p_today
         and sc.name <> 'Other' and (p_firms is null or d.firm_id = any(p_firms))
       group by 1, 2) x join tot on tot.firm_id = x.firm_id where x.n > 0.5 * tot.n),
  fund as (
    select distinct f.firm_id from v2_funds f
     where f.is_current and not coalesce(f.archived, false) and not coalesce(f.nothing_found, false)
       and f.closed_on > p_today - 365 and f.closed_on <= p_today
       and (p_firms is null or f.firm_id = any(p_firms)))
  select s.firm_id, coalesce(c.now_, 0), coalesce(c.prev_, 0), coalesce(c.led_, 0),
         array_remove(array[
           case when coalesce(c.now_, 0) - coalesce(c.prev_, 0) >= 10 then 'up' end,
           case when coalesce(c.prev_, 0) - coalesce(c.now_, 0) >= 10 then 'down' end,
           case when exists (select 1 from top where top.firm_id = s.firm_id) then 'top' end,
           case when exists (select 1 from chain where chain.firm_id = s.firm_id) then 'chain' end,
           case when coalesce(c.now_, 0) >= 10 and c.led_ * 2 >= c.now_ then 'lead' end,
           case when exists (select 1 from spec where spec.firm_id = s.firm_id) then 'spec' end,
           case when exists (select 1 from fund where fund.firm_id = s.firm_id) then 'fund' end
         ], null)
    from firm_summary s left join c on c.firm_id = s.firm_id
   where s.listed and (p_firms is null or s.firm_id = any(p_firms))
$body$$fn$;

  -- The two new sector signals, per firm and narrow sector. Rules (also in the pull request):
  --   sector_slowed : 2+ deals in that sector in the 24 months before the last 12, at least one in the last 12, and the yearly pace
  --                   at most half of before (last 12 <= before / 4).
  --   sector_stopped: 2+ deals in that sector before the last 12 months, none in the last 12, and 3+ deals elsewhere in the last 12.
  execute $fn$
create or replace function public.v2_signals_sector(p_firms bigint[] default null, p_today date default current_date)
returns table (firm_id bigint, signal text, sector text, evidence jsonb)
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  with dl as (
    select d.firm_id, d.startup_id, d.deal_date from v2_deals d
     where d.is_current and d.shown and d.deal_date is not null and d.deal_date <= p_today
       and (p_firms is null or d.firm_id = any(p_firms))),
  act as (select dl.firm_id, count(*) filter (where dl.deal_date > p_today - 365) as n12 from dl group by 1),
  sx as (
    select dl.firm_id, ss.industry_name as sector,
           count(*) filter (where dl.deal_date > p_today - 365) as n12,
           count(*) filter (where dl.deal_date <= p_today - 365 and dl.deal_date > p_today - 1095) as n_prev2y,
           count(*) filter (where dl.deal_date <= p_today - 365) as n_before,
           max(dl.deal_date) as last_in
      from dl join v2_startup_sectors ss on ss.startup_id = dl.startup_id and ss.is_current and ss.industry_name is not null
     group by 1, 2)
  select sx.firm_id, 'sector_slowed' as signal, sx.sector,
         jsonb_build_object('last_12_months', sx.n12, 'the_24_months_before', sx.n_prev2y, 'last_deal', sx.last_in) as evidence
    from sx where sx.n_prev2y >= 2 and sx.n12 >= 1 and sx.n12 * 4 <= sx.n_prev2y
  union all
  select sx.firm_id, 'sector_stopped' as signal, sx.sector,
         jsonb_build_object('before', sx.n_before, 'last_12_months', 0, 'elsewhere_last_12_months', a.n12, 'last_deal', sx.last_in) as evidence
    from sx join act a on a.firm_id = sx.firm_id
   where sx.n_before >= 2 and sx.n12 = 0 and a.n12 >= 3
$body$$fn$;

  -- Recalculate some firms (null = all): their v2_firm_signals rows (same values as the daily job) and their journal rows.
  execute $fn$
create or replace function public.v2_signals_recalc(p_firms bigint[] default null)
returns integer
language plpgsql security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '170s'
as $body$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('v2_signals_recalc'));   -- the queue drain and the daily run never overlap
  create temp table if not exists _sig (firm_id bigint, deals_now int, deals_prev int, led_now int, signals text[]) on commit drop;
  truncate _sig;
  insert into _sig select * from v2_signals_compute(p_firms, current_date);
  get diagnostics n = row_count;

  if p_firms is null then delete from v2_firm_signals;
  else delete from v2_firm_signals g where g.firm_id = any(p_firms); end if;
  insert into v2_firm_signals (firm_id, deals_now, deals_prev, led_now, signals)
  select firm_id, deals_now, deals_prev, led_now, signals from _sig;

  create temp table if not exists _want (firm_id bigint, signal text, sector text, stage text, evidence jsonb) on commit drop;
  truncate _want;
  insert into _want
  select s.firm_id, x, '', '', jsonb_build_object('deals_now', s.deals_now, 'deals_prev', s.deals_prev, 'led_now', s.led_now)
    from _sig s cross join unnest(s.signals) x;
  insert into _want select z.firm_id, z.signal, z.sector, '', z.evidence from v2_signals_sector(p_firms, current_date) z
   where p_firms is not null or z.firm_id in (select firm_id from firm_summary where listed);

  insert into v2_firm_signal_journal as j (firm_id, signal, sector, stage, evidence)
  select firm_id, signal, sector, stage, evidence from _want
  on conflict (firm_id, signal, sector, stage) do update set evidence = excluded.evidence, updated_at = now();
  -- a signal that no longer holds leaves the journal (only for the firms recalculated)
  delete from v2_firm_signal_journal j
   where (p_firms is null or j.firm_id = any(p_firms))
     and not exists (select 1 from _want w where w.firm_id = j.firm_id and w.signal = j.signal and w.sector = j.sector and w.stage = j.stage);
  return n;
end
$body$$fn$;

  execute $fn$
create or replace function public.v2_signals_drain(p_max integer default 300)
returns integer
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
declare ids bigint[]; n int := 0;
begin
  if exists (select 1 from v2_signal_queue where firm_id = 0) then
    delete from v2_signal_queue;
    return v2_signals_recalc(null);
  end if;
  with taken as (
    delete from v2_signal_queue q where q.firm_id in (select firm_id from v2_signal_queue order by queued_at limit greatest(1, p_max))
    returning q.firm_id)
  select array_agg(firm_id) into ids from taken;
  if ids is not null then n := v2_signals_recalc(ids); end if;
  return n;
end
$body$$fn$;

  -- Triggers: queue the firms a change touches. A failure here never stops the write (same pattern as firm_summary_by_firm_trg).
  execute $fn$
create or replace function public.v2_signals_queue_trg()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sids bigint[]; fids bigint[];
begin
  begin
    if tg_table_name = 'v2_top_firms' then
      insert into v2_signal_queue (firm_id) values (0) on conflict do nothing;
      return null;
    end if;
    if tg_table_name in ('v2_deals', 'v2_startup_sectors') then
      if tg_op = 'INSERT' then select array_agg(distinct startup_id) into sids from new_rows;
      elsif tg_op = 'DELETE' then select array_agg(distinct startup_id) into sids from old_rows;
      else select array_agg(distinct startup_id) into sids from (select startup_id from new_rows union select startup_id from old_rows) x; end if;
      -- every firm in those startups: the order of first cheques ('chain') and sector shares can change for all of them
      select array_agg(distinct d.firm_id) into fids from v2_deals d where d.startup_id = any(sids);
    end if;
    if tg_table_name in ('v2_deals', 'v2_funds') then
      if tg_op = 'INSERT' then select array_agg(distinct firm_id) || coalesce(fids, '{}') into fids from new_rows;
      elsif tg_op = 'DELETE' then select array_agg(distinct firm_id) || coalesce(fids, '{}') into fids from old_rows;
      else select array_agg(distinct firm_id) || coalesce(fids, '{}') into fids from (select firm_id from new_rows union select firm_id from old_rows) x; end if;
    end if;
    insert into v2_signal_queue (firm_id) select distinct x from unnest(fids) x where x is not null on conflict do nothing;
  exception when others then
    raise warning 'signal queue skipped (%): %', tg_table_name, sqlerrm;
  end;
  return null;
end
$body$$fn$;
  execute 'revoke all on function public.v2_signals_queue_trg() from public, anon, authenticated';

  execute 'drop trigger if exists zz_v2_signals_ins on public.v2_deals';
  execute 'create trigger zz_v2_signals_ins after insert on public.v2_deals referencing new table as new_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_upd on public.v2_deals';
  execute 'create trigger zz_v2_signals_upd after update on public.v2_deals referencing old table as old_rows new table as new_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_del on public.v2_deals';
  execute 'create trigger zz_v2_signals_del after delete on public.v2_deals referencing old table as old_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_ins on public.v2_startup_sectors';
  execute 'create trigger zz_v2_signals_ins after insert on public.v2_startup_sectors referencing new table as new_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_upd on public.v2_startup_sectors';
  execute 'create trigger zz_v2_signals_upd after update on public.v2_startup_sectors referencing old table as old_rows new table as new_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_del on public.v2_startup_sectors';
  execute 'create trigger zz_v2_signals_del after delete on public.v2_startup_sectors referencing old table as old_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_ins on public.v2_funds';
  execute 'create trigger zz_v2_signals_ins after insert on public.v2_funds referencing new table as new_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_upd on public.v2_funds';
  execute 'create trigger zz_v2_signals_upd after update on public.v2_funds referencing old table as old_rows new table as new_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_del on public.v2_funds';
  execute 'create trigger zz_v2_signals_del after delete on public.v2_funds referencing old table as old_rows for each statement execute function public.v2_signals_queue_trg()';
  execute 'drop trigger if exists zz_v2_signals_any on public.v2_top_firms';
  execute 'create trigger zz_v2_signals_any after insert or update or delete on public.v2_top_firms for each statement execute function public.v2_signals_queue_trg()';

  execute 'revoke all on function public.v2_signals_compute(bigint[], date) from public, anon, authenticated';
  execute 'revoke all on function public.v2_signals_sector(bigint[], date) from public, anon, authenticated';
  execute 'revoke all on function public.v2_signals_recalc(bigint[]) from public, anon, authenticated';
  execute 'revoke all on function public.v2_signals_drain(integer) from public, anon, authenticated';

  -- No cron job is scheduled here: see the swap at the top of this file (the PM runs it).

  -- ---------------------------------------------------------------- suggestion log
  execute $t$
create table if not exists public.ready_suggestions (
  id         bigserial primary key,
  report_id  uuid   not null references public.ready_reports(id) on delete cascade,
  user_id    uuid   not null,
  firm_id    bigint not null,
  slug       text   not null,
  position   smallint not null,           -- 1 = first on the page
  tier       text   not null,             -- best, strong, rest (deck 8+); aim (deck under 8); feedback (knows the field, stopped)
  match      text   not null default 'narrow',  -- narrow, or wider (filled from the broad sector)
  score      numeric,
  created_at timestamptz not null default now())$t$;
  execute 'create index if not exists ready_suggestions_at on public.ready_suggestions (created_at)';
  execute 'create index if not exists ready_suggestions_firm on public.ready_suggestions (firm_id, created_at)';
  execute 'create index if not exists ready_suggestions_report on public.ready_suggestions (report_id)';
  execute 'alter table public.ready_suggestions enable row level security';
  execute 'revoke all on table public.ready_suggestions from public, anon, authenticated';
  execute 'revoke all on sequence public.ready_suggestions_id_seq from public, anon, authenticated';

  -- A firm is logged at most once per report.
  execute 'create unique index if not exists ready_suggestions_once on public.ready_suggestions (report_id, firm_id)';

  -- The firms a report picked, kept out of the founder's reach until the full research is paid for (founder, 28 Nov: "the
  -- 10-credit report ... must not give away the firm list"). The report row itself holds only the first 2.
  execute $t$
create table if not exists public.ready_report_picks (
  report_id  uuid primary key references public.ready_reports(id) on delete cascade,
  user_id    uuid not null,
  picks      jsonb not null,                -- {firms: [...in order, max 12], outstanding, wider}
  logged_free boolean not null default false,
  opened_at  timestamptz,                   -- when the full research opened them
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now())$t$;
  execute 'alter table public.ready_report_picks enable row level security';
  execute 'revoke all on table public.ready_report_picks from public, anon, authenticated';

  -- Was this report (kind 'report' or 'research') charged to the caller? Writes nothing.
  execute $fn$
create or replace function public._ready_charged(p_report uuid, p_kind text)
returns boolean
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select auth.uid() is not null and exists (
    select 1 from credit_log l join check_balances b on b.id = l.balance_id
     where l.report_id = p_report and l.kind = p_kind and b.user_id = auth.uid())
$body$$fn$;
  execute 'revoke all on function public._ready_charged(uuid, text) from public, anon, authenticated';

  -- Log firms of a report's stored picks: positions up to p_upto (null = all). Firms already logged are skipped.
  execute $fn$
create or replace function public._ready_log(p_report uuid, p_upto integer)
returns integer
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
declare n int;
begin
  insert into ready_suggestions (report_id, user_id, firm_id, slug, position, tier, match, score)
  select p.report_id, p.user_id, fs.firm_id, fs.slug, e.i::smallint,
         case when x->>'tier' in ('best', 'strong', 'rest', 'aim', 'feedback') then x->>'tier' else 'rest' end,
         case when x->>'match' = 'wider' then 'wider' else 'narrow' end,
         case when (x->>'score') ~ '^-?[0-9.]+$' then (x->>'score')::numeric end
    from ready_report_picks p
    cross join lateral jsonb_array_elements(p.picks->'firms') with ordinality as e(x, i)
    join firm_summary fs on fs.slug = x->>'slug' and fs.listed
   where p.report_id = p_report and e.i <= 12 and (p_upto is null or e.i <= p_upto)
  on conflict (report_id, firm_id) do nothing;
  get diagnostics n = row_count;
  return n;
end
$body$$fn$;
  execute 'revoke all on function public._ready_log(uuid, integer) from public, anon, authenticated';

  -- The report's owner stores the picks once the report is charged. The first 2 (the ones the report shows) are logged once,
  -- on the first save. A later save (the founder told us their country) replaces the picks until the research opens them.
  execute $fn$
create or replace function public.ready_picks_save(p_report uuid, p_picks jsonb)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
declare pk ready_report_picks; n int := 0;
begin
  if auth.uid() is null or not exists (select 1 from ready_reports r where r.id = p_report and r.user_id = auth.uid()) then
    return jsonb_build_object('status', 'not_found'); end if;
  if not _ready_charged(p_report, 'report') then return jsonb_build_object('status', 'not_charged'); end if;
  if jsonb_typeof(p_picks) <> 'object' or jsonb_typeof(p_picks->'firms') <> 'array' then return jsonb_build_object('status', 'bad_request'); end if;
  select * into pk from ready_report_picks where report_id = p_report;
  if found and pk.opened_at is not null then return jsonb_build_object('status', 'opened'); end if;
  insert into ready_report_picks (report_id, user_id, picks)
  values (p_report, auth.uid(), jsonb_build_object(
    'firms', coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(p_picks->'firms') with ordinality as e(x, i) where i <= 12), '[]'::jsonb),
    'outstanding', p_picks->'outstanding', 'wider', coalesce(p_picks->'wider', 'false'::jsonb)))
  on conflict (report_id) do update set picks = excluded.picks, updated_at = now();
  if not exists (select 1 from ready_report_picks where report_id = p_report and logged_free) then
    n := _ready_log(p_report, 2);
    update ready_report_picks set logged_free = true where report_id = p_report;
  end if;
  return jsonb_build_object('status', 'ok', 'logged', n);
end
$body$$fn$;
  execute 'revoke all on function public.ready_picks_save(uuid, jsonb) from public, anon';
  execute 'grant execute on function public.ready_picks_save(uuid, jsonb) to authenticated, service_role';

  -- Once the full research is charged, its owner gets all the picks; every firm not logged yet is logged, once.
  execute $fn$
create or replace function public.ready_picks_open(p_report uuid)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
declare pk ready_report_picks;
begin
  if auth.uid() is null then return null; end if;
  select * into pk from ready_report_picks where report_id = p_report and user_id = auth.uid();
  if not found or not _ready_charged(p_report, 'research') then return null; end if;
  if pk.opened_at is null then
    perform _ready_log(p_report, null);
    update ready_report_picks set opened_at = now() where report_id = p_report;
  end if;
  return pk.picks;
end
$body$$fn$;
  execute 'revoke all on function public.ready_picks_open(uuid) from public, anon';
  execute 'grant execute on function public.ready_picks_open(uuid) to authenticated, service_role';

  -- ---------------------------------------------------------------- the picker
  execute $fn$
create or replace function public.v2_ready_firms_v3(p_stage text, p_sectors text[], p_country text default null,
  p_competitors text[] default null, p_ask numeric default null, p_report uuid default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '8s'
as $body$
with
-- Points, in one place (also listed in the pull request). Highest total first.
wt as (select 40.0 as w_sector, 5.0 as w_extra_sector, 10.0 as max_extra, 20.0 as w_stage, 15.0 as w_country, 7.0 as w_region,
              8.0 as w_model, 8.0 as w_round_in, 4.0 as w_round_near,
              3.0 as w_up, 3.0 as w_lead, 3.0 as w_fund, 3.0 as w_spec, 2.0 as w_chain, -6.0 as w_slowed,
              -- shares count fully only after a few deals: as if every firm also had 3 more deals at the usual rate
              -- (10% in the sectors, 30% at the stage), so 1 deal out of 1 is not "100%" and 2 of 3 is still a real fit
              3.0 as k_prior, 0.10 as pr_sector, 0.30 as pr_stage),
prm as (select case when lower(coalesce(p_stage, '')) like 'pre%' then 'Pre-seed' else 'Seed' end as stage,
               nullif(upper(btrim(coalesce(p_country, ''))), '') as c,
               case when p_ask > 0 then p_ask end as ask),
myreg as (select case when c is null then null else nullif(firm_summary_region(c), 'unknown') end as r from prm),
nar as (select distinct ss.industry_name as n from v2_startup_sectors ss
         where ss.is_current and ss.industry_name = any((coalesce(p_sectors, '{}'::text[]))[1:5])),
brd as (select distinct ss.sector_id from v2_startup_sectors ss where ss.is_current and ss.industry_name in (select n from nar)),
sn as (
  select ss.startup_id,
         array_agg(distinct ss.industry_name) filter (where ss.industry_name in (select n from nar)) as narrow
    from v2_startup_sectors ss
   where ss.is_current and ss.sector_id in (select sector_id from brd)
   group by 1),
-- startups from the founder's country (same meaning as v2_ready_firms_geo)
cs as (
  select s.startup_id from v2_startups s, prm where prm.c is not null and s.is_current and upper(s.st_country) = prm.c
  union
  select r.startup_id from v2_founder_facts r join v2_founder_facts c on c.founder_id = r.founder_id and c.fact = 'current_country', prm
   where prm.c is not null and r.fact = 'role' and r.startup_id is not null and upper(btrim(c.value)) = prm.c),
-- the deck's competitors we hold (a name that only one startup carries)
inp as (select distinct lower(btrim(x)) as nm from unnest((coalesce(p_competitors, '{}'::text[]))[1:10]) x where btrim(coalesce(x, '')) <> ''),
cst as (
  select min(s.startup_id) as startup_id, min(s.startup_name) as name, min(upper(s.st_country)) as country
    from v2_startups s
   where s.is_current and not coalesce(s.archived, false) and lower(s.startup_name) in (select nm from inp)
   group by lower(s.startup_name) having count(*) = 1),
held as (
  select d.firm_id,
         bool_or(m.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', m.r)) as conflict,
         jsonb_agg(distinct jsonb_build_object('name', c.name, 'country', c.country))
           filter (where not (m.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', m.r))) as elsewhere,
         array_agg(distinct c.name) filter (where m.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', m.r)) as same_market
    from v2_deals d join cst c on c.startup_id = d.startup_id cross join myreg m
   where d.shown
   group by 1),
d as (
  select v.firm_id, v.startup_id, v.deal_date,
         (v.round in ('Pre-seed', 'Seed')) as is_early,
         (v.round = prm.stage) as is_exact,
         sn.narrow, (sn.startup_id is not null) as is_broad,
         (v.startup_id in (select startup_id from cs)) as is_cty,
         case when v.round = prm.stage and v.amount_currency = 'USD' and v.round_amount > 0 and v.deal_date >= current_date - 1095 then v.round_amount end as amt
    from v2_deals v left join sn on sn.startup_id = v.startup_id cross join prm
   where v.shown and v.deal_date is not null and v.deal_date <= current_date),
x as (
  select fs.firm_id, fs.slug, fs.display_name, fs.hq_city, fs.hq_country, fs.region, fs.deals,
         count(*) filter (where d.deal_date >= current_date - 365) as n12,
         count(*) filter (where d.deal_date >= current_date - 90) as n90,
         max(d.deal_date) as last_deal,
         bool_or(d.is_early) as any_early,
         bool_or(d.is_exact) as any_exact,
         bool_or(d.narrow is not null) as any_narrow,
         bool_or(d.is_broad) as any_broad,
         count(*) filter (where d.deal_date >= current_date - 730) as n24,
         count(*) filter (where d.deal_date >= current_date - 730 and d.narrow is not null) as n24_nar,
         count(*) filter (where d.deal_date >= current_date - 730 and d.is_broad) as n24_brd,
         count(*) filter (where d.deal_date >= current_date - 730 and d.is_exact) as n24_exact,
         count(*) filter (where d.deal_date >= current_date - 365 and d.is_early and d.narrow is not null) as n_fit,
         count(distinct d.startup_id) filter (where d.is_cty) as n_cty,
         count(d.amt) as n_amt,
         percentile_cont(0.25) within group (order by d.amt) as amt_lo,
         percentile_cont(0.75) within group (order by d.amt) as amt_hi
    from firm_summary fs join d on d.firm_id = fs.firm_id
   where fs.listed
   group by 1, 2, 3, 4, 5, 6, 7),
ms as (select d.firm_id, array_agg(distinct n order by n) as sectors from d cross join unnest(d.narrow) n group by 1),
sig as (
  select j.firm_id,
         array_agg(distinct j.signal) filter (where j.sector = '') as firm_signals,
         array_agg(distinct j.sector) filter (where j.signal = 'sector_slowed' and j.sector in (select n from nar)) as slowed,
         array_agg(distinct j.sector) filter (where j.signal = 'sector_stopped' and j.sector in (select n from nar)) as stopped
    from v2_firm_signal_journal j group by 1),
cand as (
  select x.*, ms.sectors, h.elsewhere, coalesce(sg.firm_signals, '{}') as firm_signals, coalesce(sg.slowed, '{}') as slowed, coalesce(sg.stopped, '{}') as stopped,
         case when x.any_narrow then 'narrow' else 'wider' end as match,
         case when (select c from prm) is null then 0
              when upper(x.hq_country) = (select c from prm) or x.n_cty >= 2 then 2
              when x.n_cty = 1 and (select count(*) from cs) < 200 then 2
              when x.region = (select r from myreg) then 1 else 0 end as geo
    from x left join ms on ms.firm_id = x.firm_id left join held h on h.firm_id = x.firm_id left join sig sg on sg.firm_id = x.firm_id
   where x.any_exact and x.n12 >= 1 and (x.any_narrow or x.any_broad)
     and not coalesce(h.conflict, false)),
pts as (
  select c.*,
         -- stopped in every narrow sector it knows: shown for feedback only, never in the best or strong slots
         (c.match = 'narrow' and coalesce(cardinality(c.sectors), 0) > 0 and c.sectors <@ c.stopped) as feedback_only,
         round((
           case when c.match = 'narrow' then wt.w_sector * (c.n24_nar + wt.k_prior * wt.pr_sector) / (c.n24 + wt.k_prior)
                else wt.w_sector * 0.5 * (c.n24_brd + wt.k_prior * wt.pr_sector) / (c.n24 + wt.k_prior) end
         + least(wt.max_extra, wt.w_extra_sector * greatest(0, coalesce(cardinality(c.sectors), 0) - 1))
         + wt.w_stage * (c.n24_exact + wt.k_prior * wt.pr_stage) / (c.n24 + wt.k_prior)
         + case c.geo when 2 then wt.w_country when 1 then wt.w_region else 0 end
         + case when c.elsewhere is not null then wt.w_model else 0 end
         + case when (select ask from prm) is null or c.n_amt < 5 then 0
                when (select ask from prm) between c.amt_lo and c.amt_hi then wt.w_round_in
                when (select ask from prm) between c.amt_lo / 2 and c.amt_hi * 2 then wt.w_round_near else 0 end
         + case when 'up' = any(c.firm_signals) then wt.w_up else 0 end
         + case when 'lead' = any(c.firm_signals) then wt.w_lead else 0 end
         + case when 'fund' = any(c.firm_signals) then wt.w_fund else 0 end
         + case when 'spec' = any(c.firm_signals) and c.match = 'narrow' then wt.w_spec else 0 end
         + case when 'chain' = any(c.firm_signals) then wt.w_chain else 0 end
         + case when cardinality(c.slowed) > 0 then wt.w_slowed else 0 end
         )::numeric, 2) as score
    from cand c cross join wt),
pool as (
  (select * from pts where match = 'narrow' order by score desc, n12 desc, firm_id limit 30)
  union all
  (select * from pts where match = 'wider' order by score desc, n12 desc, firm_id limit 15)),
-- rotation counts from the suggestion log (last 30 days)
lg as (select * from ready_suggestions where created_at >= now() - interval '30 days' and report_id is distinct from p_report),
last_rep as (select report_id from lg order by created_at desc, id desc limit 1),
shown as (
  select l.firm_id, count(distinct l.report_id) as shown_30d,
         count(distinct l.report_id) filter (where l.tier in ('best', 'strong')) as top_30d,
         bool_or(l.report_id = (select report_id from last_rep) and l.tier in ('best', 'strong')) as last_top
    from lg l group by 1),
ever as (select distinct firm_id from ready_suggestions where firm_id in (select firm_id from pool)),
-- the ask check: rounds at this stage of the firms that fit (narrow candidates), last 3 years, one amount per round
fitrounds as (
  select v.startup_id, v.deal_date, max(v.round_amount) as amt
    from v2_deals v cross join prm
   where v.shown and v.round = prm.stage and v.amount_currency = 'USD' and v.round_amount > 0 and v.deal_date >= current_date - 1095
     and v.firm_id in (select firm_id from pts where match = 'narrow')
   group by 1, 2),
lat as (
  select distinct on (fs.firm_id) fs.slug, fs.display_name, v.deal_date
    from v2_deals v join firm_summary fs on fs.firm_id = v.firm_id and fs.listed cross join prm
   where v.shown and v.deal_date is not null and v.deal_date <= current_date and v.round = prm.stage
     and v.startup_id in (select startup_id from sn where narrow is not null)
   order by fs.firm_id, v.deal_date desc)
select jsonb_build_object(
  'v', 3,
  'stage', (select stage from prm), 'country', (select c from prm), 'region', (select r from myreg),
  'sectors', coalesce((select jsonb_agg(n order by n) from nar), '[]'::jsonb),
  'competitors_held', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'country', country)) from cst), '[]'::jsonb),
  'decks_30d', (select count(distinct report_id) from lg),
  'narrow_n', (select count(*) from pts where match = 'narrow'),
  'firms', coalesce((
    select jsonb_agg(jsonb_build_object(
      'firm_id', p.firm_id, 'slug', p.slug, 'name', p.display_name, 'city', p.hq_city, 'country', p.hq_country,
      'match', p.match, 'score', p.score, 'feedback_only', p.feedback_only,
      'sectors', coalesce(to_jsonb(p.sectors), '[]'::jsonb), 'n24', p.n24, 'n24_sector', case when p.match = 'narrow' then p.n24_nar else p.n24_brd end,
      'fit', p.n_fit, 'n12', p.n12, 'n90', p.n90, 'last_deal', p.last_deal,
      'stage_pct', case when p.n24 > 0 then round(100.0 * p.n24_exact / p.n24) end,
      'sector_pct', case when p.n24 > 0 then round(100.0 * (case when p.match = 'narrow' then p.n24_nar else p.n24_brd end) / p.n24) end,
      'geo', case p.geo when 2 then 'country' when 1 then 'region' end, 'n_country', p.n_cty,
      'hq_same', (upper(p.hq_country) = (select c from prm)),
      'elsewhere', coalesce(p.elsewhere, '[]'::jsonb),
      'signals', to_jsonb(p.firm_signals), 'slowed', to_jsonb(p.slowed), 'stopped', to_jsonb(p.stopped),
      'rounds', case when p.n_amt >= 5 then jsonb_build_object('n', p.n_amt, 'lo', p.amt_lo, 'hi', p.amt_hi) end,
      'shown_30d', coalesce(s.shown_30d, 0), 'top_30d', coalesce(s.top_30d, 0), 'last_top', coalesce(s.last_top, false),
      'ever', exists (select 1 from ever e where e.firm_id = p.firm_id),
      'apply', (select c.apply_link from v2_firm_contacts c
                 where c.firm_id = p.firm_id and coalesce(c.is_current, true) and not coalesce(c.archived, false) and c.apply_link ~* '^https?://'
                 order by c.created_at desc limit 1),
      'summary', (
        select jsonb_build_object('text', i.summary, 'who', i.investor_name, 'title', i.investor_title, 'year', extract(year from i.published_at))
          from v2_investor_principles i
         where i.firm_id = p.firm_id and coalesce(i.is_current, true) and not coalesce(i.archived, false) and i.summary is not null
         order by (i.investor_title = 'Firm') desc, i.display_order nulls last limit 1)
    ) order by (p.match = 'narrow') desc, p.score desc, p.n12 desc, p.firm_id)
    from pool p left join shown s on s.firm_id = p.firm_id), '[]'::jsonb),
  -- shown only from 8 rounds of 3 or more firms (fewer: the check stays silent)
  'ask_rounds', (select case when count(*) >= 8 and (select count(distinct v.firm_id) from v2_deals v cross join prm
                     where v.shown and v.round = prm.stage and v.amount_currency = 'USD' and v.round_amount > 0 and v.deal_date >= current_date - 1095
                       and v.firm_id in (select firm_id from pts where match = 'narrow')) >= 3 then jsonb_build_object(
        'n', count(*),
        'lo', percentile_cont(0.25) within group (order by amt),
        'hi', percentile_cont(0.75) within group (order by amt)) end from fitrounds),
  'latest', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'name', display_name, 'date', deal_date) order by deal_date desc)
                        from (select * from lat order by deal_date desc limit 5) l), '[]'::jsonb))
$body$$fn$;
  execute 'revoke all on function public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid) from public, anon';
  execute 'grant execute on function public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid) to authenticated, service_role';
  execute 'comment on function public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid) is ''Am I ready to pitch, firm suggestions step 1: candidates that pass the hard filters (stage, narrow sector or wider, a deal in 12 months, no same-market competitor) with points, rotation counts and the numbers for the ask check. Read-only.''';

  -- ---------------------------------------------------------------- admin table
  if to_regprocedure('public.analytics_is_admin()') is not null then
    execute $fn$
create or replace function public.admin_suggestions(p_days integer default 30)
returns jsonb
language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
declare d int := case when p_days in (1, 7, 30) then p_days else 30 end; out jsonb;
begin
  if not public.analytics_is_admin() then return null; end if;
  with lg as (select * from ready_suggestions where created_at >= now() - make_interval(days => d)),
  dk as (select count(distinct report_id) as n from lg)
  select jsonb_build_object('days', d, 'decks', (select n from dk), 'firms', coalesce(jsonb_agg(r order by (r->>'times')::int desc, r->>'last' desc), '[]'::jsonb)) into out
    from (select jsonb_build_object('slug', fs.slug, 'name', fs.display_name,
                   'times', count(distinct l.report_id),
                   'top', count(distinct l.report_id) filter (where l.tier in ('best', 'strong')),
                   'best', count(distinct l.report_id) filter (where l.tier = 'best'),
                   'wider', count(distinct l.report_id) filter (where l.match = 'wider'),
                   'share', round(100.0 * count(distinct l.report_id) / greatest(1, (select n from dk))),
                   'last', max(l.created_at)) as r
            from lg l join firm_summary fs on fs.firm_id = l.firm_id
           group by fs.slug, fs.display_name
           order by count(distinct l.report_id) desc, max(l.created_at) desc
           limit 200) t;
  return out;
end
$body$$fn$;
    execute 'revoke all on function public.admin_suggestions(integer) from public, anon';
    execute 'grant execute on function public.admin_suggestions(integer) to authenticated';
  end if;
end
$wrapci$;
