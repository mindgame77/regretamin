-- "Am I ready to pitch?": the firm picker made faster, with the same answers (PM, PR 571, 28 Nov 21:34: option 2, proof of identical picks).
-- On top of 20261129052720_ready_firm_picker_recheck (live).
-- Cause: the competitor match cleaned the name and website of every startup (79,035) once per competitor named, in a
-- nested loop: 11 competitors = 869,385 regular-expression pairs, 21 s on live. The time grew with each competitor.
-- Fix, additive:
--   * ready_startup_keys: each startup's cleaned name and website (the same _ready_norm_name / _ready_norm_domain), filled
--     here once and kept current by three statement triggers on v2_startups (insert, update, delete). Indexed. A failure in
--     a trigger raises a warning and never stops the import (PM review, 29 Nov).
--   * v2_ready_firms_v3 (same 7 arguments, replaced in place, grants unchanged): looks the competitors up in that table.
--     Nothing else in it changes; the answer is the same, firm for firm and score for score (proof in the pull request).
do $wrapci$
begin
  if to_regprocedure('public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid, text[])') is null
     or to_regclass('public.v2_startups') is null then
    raise notice 'v2_ready_firms_v3 or v2_startups not present, skipping';
    return;
  end if;

  execute $sql$
create table if not exists public.ready_startup_keys (
  startup_id bigint primary key,
  nm text,     -- public._ready_norm_name(v2_startups.startup_name)
  dom text     -- public._ready_norm_domain(v2_startups.domain)
)$sql$;
  execute 'create index if not exists ready_startup_keys_nm on public.ready_startup_keys (nm) where nm is not null';
  execute 'create index if not exists ready_startup_keys_dom on public.ready_startup_keys (dom) where dom is not null';
  execute 'alter table public.ready_startup_keys enable row level security';   -- no policies: only the picker (security definer) reads it
  execute 'revoke all on table public.ready_startup_keys from public, anon, authenticated';
  execute $sql$
insert into public.ready_startup_keys (startup_id, nm, dom)
select s.startup_id, public._ready_norm_name(s.startup_name), public._ready_norm_domain(s.domain) from public.v2_startups s
on conflict (startup_id) do update set nm = excluded.nm, dom = excluded.dom$sql$;

  -- kept current: new and changed rows are cleaned again (only rows whose keys changed are written); deleted rows are dropped
  execute $fn$
create or replace function public._ready_startup_keys_put() returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
begin
  insert into ready_startup_keys (startup_id, nm, dom)
  select n.startup_id, _ready_norm_name(n.startup_name), _ready_norm_domain(n.domain) from new_rows n
  on conflict (startup_id) do update set nm = excluded.nm, dom = excluded.dom
   where (ready_startup_keys.nm, ready_startup_keys.dom) is distinct from (excluded.nm, excluded.dom);
  return null;
exception when others then
  -- never stop an import of startups: a missed key costs one competitor match until the row changes again
  raise warning 'ready_startup_keys not updated: %', sqlerrm;
  return null;
end $body$$fn$;
  execute $fn$
create or replace function public._ready_startup_keys_drop() returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $body$
begin
  delete from ready_startup_keys k using old_rows o
   where k.startup_id = o.startup_id and not exists (select 1 from v2_startups s where s.startup_id = o.startup_id);
  return null;
exception when others then
  -- never stop a delete of startups: a stale key is harmless (the picker joins back to v2_startups)
  raise warning 'ready_startup_keys not cleaned: %', sqlerrm;
  return null;
end $body$$fn$;
  execute 'revoke all on function public._ready_startup_keys_put() from public, anon, authenticated';
  execute 'revoke all on function public._ready_startup_keys_drop() from public, anon, authenticated';
  if not exists (select 1 from pg_trigger where tgrelid = 'public.v2_startups'::regclass and tgname = 'ready_startup_keys_ins') then
    execute 'create trigger ready_startup_keys_ins after insert on public.v2_startups referencing new table as new_rows for each statement execute function public._ready_startup_keys_put()';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.v2_startups'::regclass and tgname = 'ready_startup_keys_upd') then
    execute 'create trigger ready_startup_keys_upd after update on public.v2_startups referencing new table as new_rows for each statement execute function public._ready_startup_keys_put()';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.v2_startups'::regclass and tgname = 'ready_startup_keys_del') then
    execute 'create trigger ready_startup_keys_del after delete on public.v2_startups referencing old table as old_rows for each statement execute function public._ready_startup_keys_drop()';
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
end
$wrapci$;
