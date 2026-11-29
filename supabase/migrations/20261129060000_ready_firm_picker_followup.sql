-- "Am I ready to pitch?": firm suggestions, follow-up of 28 Nov 2026 (PR 571; founder: "quality before speed"). NOT YET APPLIED TO LIVE.
-- On top of 20261129030512_ready_firm_picker_v3 (live). The site does not call v2_ready_firms_v3 yet (PR 571 is not merged).
--   * Competitor matching: by the competitor's website domain as well as its name; names compared without case, punctuation and
--     company endings ("Stripe Inc" = "Stripe"); a name that matches more than one startup counts every match as a conflict, in
--     any region. A website match is exact and wins over name-only matches for that competitor.
--     This adds a parameter (p_competitor_sites), so the 6-argument v2_ready_firms_v3 from this morning is DROPPED and
--     recreated with 7 arguments. Nothing on the live site calls it yet.
--   * statement_timeout 60s on the picker. Note: on live the caller's role limit applies (authenticated: 20s), not this one.
--   * admin_suggestions(): also lists reports that used a fallback (old picker, or sectors from the main reading) and the
--     sectors read for each new report with the reason for each sector.
do $wrapci$
begin
  if to_regprocedure('public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid)') is null
     and to_regprocedure('public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid, text[])') is null then
    raise notice 'v2_ready_firms_v3 not present, skipping';
    return;
  end if;

  execute $fn$
create or replace function public._ready_norm_name(p text)
returns text language sql immutable
as $body$
  select nullif(btrim(regexp_replace(regexp_replace(
           btrim(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', ' ', 'g')),
           '\s(inc|incorporated|ltd|limited|llc|corp|corporation|co|company|gmbh|ag|sa|sas|bv|plc|oy|ab|pte|pty)$', ''),
           '\s(inc|incorporated|ltd|limited|llc|corp|corporation|co|company|gmbh|ag|sa|sas|bv|plc|oy|ab|pte|pty)$', '')), '')
$body$$fn$;
  execute $fn$
create or replace function public._ready_norm_domain(p text)
returns text language sql immutable
as $body$
  select nullif(regexp_replace(split_part(split_part(regexp_replace(lower(btrim(coalesce(p, ''))), '^[a-z]+://', ''), '/', 1), '?', 1), '^www\.', ''), '')
$body$$fn$;
  execute 'revoke all on function public._ready_norm_name(text) from public, anon, authenticated';
  execute 'revoke all on function public._ready_norm_domain(text) from public, anon, authenticated';

  execute 'drop function if exists public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid)';
  execute $fn$
create or replace function public.v2_ready_firms_v3(p_stage text, p_sectors text[], p_country text default null,
  p_competitors text[] default null, p_ask numeric default null, p_report uuid default null, p_competitor_sites text[] default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $body$
with
wt as (select 40.0 as w_sector, 5.0 as w_extra_sector, 10.0 as max_extra, 20.0 as w_stage, 15.0 as w_country, 7.0 as w_region,
              8.0 as w_model, 8.0 as w_round_in, 4.0 as w_round_near,
              3.0 as w_up, 3.0 as w_lead, 3.0 as w_fund, 3.0 as w_spec, 2.0 as w_chain, -6.0 as w_slowed,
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
cs as (
  select s.startup_id from v2_startups s, prm where prm.c is not null and s.is_current and upper(s.st_country) = prm.c
  union
  select r.startup_id from v2_founder_facts r join v2_founder_facts c on c.founder_id = r.founder_id and c.fact = 'current_country', prm
   where prm.c is not null and r.fact = 'role' and r.startup_id is not null and upper(btrim(c.value)) = prm.c),
inp as (
  select i, public._ready_norm_name(p_competitors[i]) as nm, public._ready_norm_domain(p_competitor_sites[i]) as dom
    from generate_subscripts(coalesce(p_competitors, '{}'::text[]), 1) i
   where i <= 10 and (length(public._ready_norm_name(p_competitors[i])) >= 2 or public._ready_norm_domain(p_competitor_sites[i]) is not null)),
st as (
  select s.startup_id, s.startup_name, upper(s.st_country) as country, public._ready_norm_name(s.startup_name) as nm, public._ready_norm_domain(s.domain) as dom
    from v2_startups s where s.is_current and not coalesce(s.archived, false)),
m0 as (
  select i.i, s.startup_id, s.startup_name, s.country, (i.dom is not null and s.dom = i.dom) as by_dom
    from inp i join st s on (i.dom is not null and s.dom = i.dom) or (length(i.nm) >= 2 and s.nm = i.nm)),
-- a website match is exact: when a competitor matches by website, its name-only matches are left out
m as (select m0.* from m0 where m0.by_dom or not exists (select 1 from m0 x where x.i = m0.i and x.by_dom)),
cst as (
  select m.startup_id, min(m.startup_name) as name, min(m.country) as country,
         bool_or((select count(distinct y.startup_id) from m y where y.i = m.i) > 1) as ambiguous
    from m group by m.startup_id),
held as (
  select d.firm_id,
         bool_or(c.ambiguous or m.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', m.r)) as conflict,
         jsonb_agg(distinct jsonb_build_object('name', c.name, 'country', c.country))
           filter (where not (c.ambiguous or m.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', m.r))) as elsewhere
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
lg as (select * from ready_suggestions where created_at >= now() - interval '30 days' and report_id is distinct from p_report),
last_rep as (select report_id from lg order by created_at desc, id desc limit 1),
shown as (
  select l.firm_id, count(distinct l.report_id) as shown_30d,
         count(distinct l.report_id) filter (where l.tier in ('best', 'strong')) as top_30d,
         bool_or(l.report_id = (select report_id from last_rep) and l.tier in ('best', 'strong')) as last_top
    from lg l group by 1),
ever as (select distinct firm_id from ready_suggestions where firm_id in (select firm_id from pool)),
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
  'competitors_held', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'country', country, 'ambiguous', ambiguous)) from cst), '[]'::jsonb),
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
  'ask_rounds', (select case when count(*) >= 8 and (select count(distinct v.firm_id) from v2_deals v cross join prm
                     where v.shown and v.round = prm.stage and v.amount_currency = 'USD' and v.round_amount > 0 and v.deal_date >= current_date - 1095
                       and v.firm_id in (select firm_id from pts where match = 'narrow')) >= 3 then jsonb_build_object(
        'n', count(*),
        'lo', percentile_cont(0.25) within group (order by amt),
        'hi', percentile_cont(0.75) within group (order by amt)) end from fitrounds),
  'latest', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'name', display_name, 'date', deal_date) order by deal_date desc)
                        from (select * from lat order by deal_date desc limit 5) l), '[]'::jsonb))
$body$$fn$;
  execute 'revoke all on function public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid, text[]) from public, anon';
  execute 'grant execute on function public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid, text[]) to authenticated, service_role';
  execute 'comment on function public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid, text[]) is ''Am I ready to pitch, firm suggestions: candidates that pass the hard filters (exact stage, narrow sector or wider, a deal in 12 months, no same-market or ambiguous competitor by name or website) with points, rotation counts and the numbers for the ask check. Read-only.''';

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
  -- every report in the period that did not get the new picks or the dedicated sector reading
  out := out || jsonb_build_object('fallbacks', coalesce((
    select jsonb_agg(jsonb_build_object('at', r.created_at, 'file', r.deck_name,
             'picker', case when r.result->'picker'->>'used' = 'old' then r.result->'picker'->>'reason' end,
             'sectors', case when r.result->'sectors_read'->>'source' = 'main_reading' then r.result->'sectors_read'->>'reason' end)
             order by r.created_at desc)
      from ready_reports r
     where r.created_at >= now() - make_interval(days => d) and r.status = 'done'
       and (r.result->'picker'->>'used' = 'old' or r.result->'sectors_read'->>'source' = 'main_reading')), '[]'::jsonb));
  -- the sectors read for each report and why (not shown to the founder)
  out := out || jsonb_build_object('reads', coalesce((
    select jsonb_agg(jsonb_build_object('at', r.created_at, 'file', r.deck_name, 'source', r.result->'sectors_read'->>'source',
             'closest', coalesce((r.result->'sectors_read'->>'closest')::boolean, false), 'reasons', r.result->'sectors_read'->'reasons')
             order by r.created_at desc)
      from (select * from ready_reports r
             where r.created_at >= now() - make_interval(days => d) and r.status = 'done' and r.result ? 'sectors_read'
             order by r.created_at desc limit 50) r), '[]'::jsonb));
  return out;
end
$body$$fn$;
    execute 'revoke all on function public.admin_suggestions(integer) from public, anon';
    execute 'grant execute on function public.admin_suggestions(integer) to authenticated';
  end if;
end
$wrapci$;
