-- "Am I ready to pitch?": firm ranking weights (PM, PR 575, 29 Nov 2026).
-- On top of 20261129125927_ready_picker_speed (live). Same 7-argument v2_ready_firms_v3, replaced in place; grants unchanged.
-- From the founder's test (US pre-seed deck): Saama Capital (6 of 7 deals in sector, 14% at pre-seed, 2 US startups) ranked
-- above Krew Capital (9 of 18, 94% at pre-seed, 22 US startups), 54.0 to 53.8. Stage and country counted for too little.
--   * The exact-stage share weighs as much as the sector share: w_stage 40 (was 20), same smoothing prior as before.
--   * "Invested in your country" grows with how many startups: w_country * ln(1 + n) / ln(1 + 20), at most 20 (was a flat 15
--     from 2 startups). A firm based in the country counts 2 more. Where we hold under 200 startups for the country, the cap
--     is 5 startups (the old rule let 1 count there). Never below the region points (7) for a firm in the founder's region.
--   * Long shots (founder, 29 Nov: "1% is not enough"): a firm under 15% (smoothed) of its 2-year deals at the deck's exact
--     stage is marked long_shot and kept out of the main pool; at most 3 come back, last, for a group of their own.
--   * One set of numbers per firm: the answer adds n24_stage, n24_fit, n24_country (all 2 years, exact stage) and stage_share.
--   * competitors_held is sorted by name (it had no order).
--   * ready_picks_save and _ready_log take 15 firms (was 12) and keep the tiers 'held' and 'long'.
--   * Everything else is unchanged: filters, conflicts, the other points, the order of ties, the answer's shape (plus fields).
do $wrapci$
begin
  if to_regprocedure('public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid, text[])') is null
     or to_regclass('public.ready_startup_keys') is null then
    raise notice 'v2_ready_firms_v3 or ready_startup_keys not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.v2_ready_firms_v3(p_stage text, p_sectors text[], p_country text default null,
  p_competitors text[] default null, p_ask numeric default null, p_report uuid default null, p_competitor_sites text[] default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $body$
with
-- weights (PM, 29 Nov): the exact-stage share weighs as much as the sector share (40, was 20); "invested in your country"
-- grows with the number of startups there, up to w_country at country_cap (5 in a country we hold under 200 startups for)
wt as (select 40.0 as w_sector, 5.0 as w_extra_sector, 10.0 as max_extra, 40.0 as w_stage, 20.0 as w_country, 7.0 as w_region,
              20.0 as country_cap, 5.0 as country_cap_rare, 200 as rare_below, 2.0 as hq_counts_as,
              -- founder (29 Nov, "1% is not enough"): under this smoothed share of its 2-year deals at the deck's exact stage, a
              -- firm is a long shot: never best, strong or the rest; at most long_max of them, in a last group of their own
              0.15 as min_stage_share, 3 as long_max,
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
   where i <= 20 and (length(public._ready_norm_name(p_competitors[i])) >= 2 or public._ready_norm_domain(p_competitor_sites[i]) is not null)),
-- the competitors are looked up in ready_startup_keys (each startup's cleaned name and website, stored once and kept current
-- by triggers), with indexes, instead of cleaning every startup's name on every call; the result is the same rows
m0 as (
  select i.i, s.startup_id, s.startup_name, upper(s.st_country) as country, (i.dom is not null and k.dom = i.dom) as by_dom
    from inp i join ready_startup_keys k on i.dom is not null and k.dom = i.dom
    join v2_startups s on s.startup_id = k.startup_id and s.is_current and not coalesce(s.archived, false)
  union
  select i.i, s.startup_id, s.startup_name, upper(s.st_country) as country, (i.dom is not null and k.dom = i.dom) as by_dom
    from inp i join ready_startup_keys k on length(i.nm) >= 2 and k.nm = i.nm
    join v2_startups s on s.startup_id = k.startup_id and s.is_current and not coalesce(s.archived, false)),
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
           filter (where not (c.ambiguous or m.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', m.r))) as elsewhere,
         array_agg(distinct c.name) filter (where c.ambiguous or m.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', m.r)) as same_market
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
         -- the figures the report page shows, all from the same 2-year window and the deck's exact stage (PM, 29 Nov)
         count(*) filter (where d.deal_date >= current_date - 730 and d.is_exact and d.narrow is not null) as n24_fit,
         count(distinct d.startup_id) filter (where d.deal_date >= current_date - 730 and d.is_cty) as n24_cty,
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
              when x.region = (select r from myreg) then 1 else 0 end as geo,
         -- country points: w_country * ln(1 + n) / ln(1 + cap), n = startups backed in the founder's country (+2 when the firm
         -- is based there), at most w_country; never less than the region points when the firm sits in the founder's region
         case when (select c from prm) is null then 0
              else round(greatest(
                     wt.w_country * least(1.0, ln(1 + x.n_cty + case when upper(x.hq_country) = (select c from prm) then wt.hq_counts_as else 0 end)
                                              / ln(1 + case when (select count(*) from cs) < wt.rare_below then wt.country_cap_rare else wt.country_cap end)),
                     case when x.region = (select r from myreg) then wt.w_region else 0 end)::numeric, 2) end as geo_pts
    from x left join ms on ms.firm_id = x.firm_id left join held h on h.firm_id = x.firm_id left join sig sg on sg.firm_id = x.firm_id
         cross join wt
   where x.any_exact and x.n12 >= 1 and (x.any_narrow or x.any_broad)
     and not coalesce(h.conflict, false)),
pts as (
  select c.*,
         (c.match = 'narrow' and coalesce(cardinality(c.sectors), 0) > 0 and c.sectors <@ c.stopped) as feedback_only,
         -- the same smoothed share the stage points use: (deals at the stage + 0.9) / (deals + 3), so 1 of 3 is 32%, not noise
         round((c.n24_exact + wt.k_prior * wt.pr_stage) / (c.n24 + wt.k_prior), 3) as stage_share,
         ((c.n24_exact + wt.k_prior * wt.pr_stage) / (c.n24 + wt.k_prior) < wt.min_stage_share) as long_shot,
         round((
           case when c.match = 'narrow' then wt.w_sector * (c.n24_nar + wt.k_prior * wt.pr_sector) / (c.n24 + wt.k_prior)
                else wt.w_sector * 0.5 * (c.n24_brd + wt.k_prior * wt.pr_sector) / (c.n24 + wt.k_prior) end
         + least(wt.max_extra, wt.w_extra_sector * greatest(0, coalesce(cardinality(c.sectors), 0) - 1))
         + wt.w_stage * (c.n24_exact + wt.k_prior * wt.pr_stage) / (c.n24 + wt.k_prior)
         + c.geo_pts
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
  (select * from pts where match = 'narrow' and not long_shot order by score desc, n12 desc, firm_id limit 30)
  union all
  (select * from pts where match = 'wider' and not long_shot order by score desc, n12 desc, firm_id limit 15)
  union all
  (select * from pts where long_shot order by score desc, n12 desc, firm_id limit (select long_max from wt))),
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
  'competitors_held', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'country', country, 'ambiguous', ambiguous) order by name, startup_id) from cst), '[]'::jsonb),
  -- firms left out for holding a same-market competitor, with the competitors' names (the research uses it to mark a firm
  -- the report already showed)
  'conflicts', coalesce((select jsonb_object_agg(fs.slug, to_jsonb(h.same_market)) from held h join firm_summary fs on fs.firm_id = h.firm_id and fs.listed
                          where h.conflict), '{}'::jsonb),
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
      'geo', case p.geo when 2 then 'country' when 1 then 'region' end, 'n_country', p.n_cty, 'geo_pts', p.geo_pts,
      'n24_stage', p.n24_exact, 'n24_fit', p.n24_fit, 'n24_country', p.n24_cty, 'stage_share', p.stage_share, 'long_shot', p.long_shot,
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
    ) order by p.long_shot, (p.match = 'narrow') desc, p.score desc, p.n12 desc, p.firm_id)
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
  -- the stored list and the log take up to 15 firms (8 shown, 2 held, 2 "ask for feedback", 3 long shots) and keep the
  -- tiers 'held' and 'long' as they are (before: 12 firms, any other tier logged as 'rest'). Otherwise unchanged.
  if to_regprocedure('public._ready_log(uuid, integer)') is not null then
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
         case when x->>'tier' in ('best', 'strong', 'rest', 'aim', 'feedback', 'held', 'long') then x->>'tier' else 'rest' end,
         case when x->>'match' = 'wider' then 'wider' else 'narrow' end,
         case when (x->>'score') ~ '^-?[0-9.]+$' then (x->>'score')::numeric end
    from ready_report_picks p
    cross join lateral jsonb_array_elements(p.picks->'firms') with ordinality as e(x, i)
    join firm_summary fs on fs.slug = x->>'slug' and fs.listed
   where p.report_id = p_report and e.i <= 15 and (p_upto is null or e.i <= p_upto)
  on conflict (report_id, firm_id) do nothing;
  get diagnostics n = row_count;
  return n;
end
$body$$fn$;
  end if;
  if to_regprocedure('public.ready_picks_save(uuid, jsonb)') is not null then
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
    'firms', coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(p_picks->'firms') with ordinality as e(x, i) where i <= 15), '[]'::jsonb),
    'outstanding', p_picks->'outstanding', 'wider', coalesce(p_picks->'wider', 'false'::jsonb)))
  on conflict (report_id) do update set picks = excluded.picks, updated_at = now();
  if not exists (select 1 from ready_report_picks where report_id = p_report and logged_free) then
    n := _ready_log(p_report, 2);
    update ready_report_picks set logged_free = true where report_id = p_report;
  end if;
  return jsonb_build_object('status', 'ok', 'logged', n);
end
$body$$fn$;
  end if;
end
$wrapci$;
