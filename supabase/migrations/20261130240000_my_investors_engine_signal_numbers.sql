-- My investors: the signal numbers (30 Nov 2026). Each firm in the engine's answer also carries deals_now, deals_prev and led_now
-- (v2_firm_signals, the same three numbers the live Investors list sends), so the signal icons on a startup's tab can show the live
-- list's hover text with the firm's own numbers ("Speeding up: 14 deals in the last 12 months, 3 in the 12 before.").
-- Replaces the bodies of _mi_rows and _mi_rows_for (my own functions; same names, arguments and rights). Three keys are added to each firm;
-- nothing else in the answer changes. No table, no data. null when the firm has no row in v2_firm_signals (the live list does the same).
do $wrapnum$
begin
  if to_regprocedure('public._mi_rows(jsonb, text)') is null or to_regprocedure('public._mi_light(boolean, integer, integer, text, boolean, boolean, boolean)') is null
     or to_regprocedure('public._mi_in_geo(text, text)') is null or to_regclass('public.v2_firm_signals') is null then
    raise notice 'my investors engine is not present, skipping';
    return;
  end if;

  execute $fn$
create or replace function public._mi_rows(p_cfg jsonb, p_slug text default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $body$
with
prm as (
  select case when lower(coalesce(p_cfg->>'stage', '')) like 'pre%' or lower(coalesce(p_cfg->>'stage', '')) = 'idea' then 'Pre-seed' else 'Seed' end as stage,
         array(select x from jsonb_array_elements_text(case when jsonb_typeof(p_cfg->'sectors') = 'array' then p_cfg->'sectors' else '[]'::jsonb end) with ordinality t(x, i) where i <= 5) as secs,
         nullif(upper(btrim(coalesce(p_cfg->>'country', ''))), '') as c),
myreg as (select case when c is null then null else nullif(firm_summary_region(c), 'unknown') end as r from prm),
nar as (select distinct ss.industry_name as n from v2_startup_sectors ss, prm where ss.is_current and ss.industry_name = any(prm.secs)),
sec as (select distinct ss.startup_id from v2_startup_sectors ss where ss.is_current and ss.industry_name in (select n from nar)),
-- Geo, worked out once per distinct country text instead of once per startup row. The rule is still _mi_in_geo, unchanged:
-- a country text counts when _mi_in_geo says so, and a startup, a founder fact or a firm counts when its text is in that set.
gc as (
  select q.x as country
    from (select s.st_country::text as x from v2_startups s where s.is_current
          union select btrim(c.value) from v2_founder_facts c where c.fact = 'current_country'
          union select fs.hq_country::text from firm_summary fs where fs.listed) q, prm
   where prm.c is not null and q.x is not null and _mi_in_geo(prm.c, q.x)),
cs as (
  select s.startup_id from v2_startups s where s.is_current and s.st_country::text in (select country from gc)
  union
  select r.startup_id from v2_founder_facts r join v2_founder_facts c on c.founder_id = r.founder_id and c.fact = 'current_country'
   where r.fact = 'role' and r.startup_id is not null and btrim(c.value) in (select country from gc)),
-- competitors: the picker's own lookup and rule (v2_ready_firms_v3), so a red firm here is a firm the report left out
inp as (
  select i, public._ready_norm_name(nm) as nm, public._ready_norm_domain(site) as dom
    from (select i, p_cfg->'competitors'->>(i - 1) as nm, p_cfg->'sites'->>(i - 1) as site
            from generate_series(1, least(10, greatest(coalesce(jsonb_array_length(case when jsonb_typeof(p_cfg->'competitors') = 'array' then p_cfg->'competitors' end), 0), 0))) i) q
   where length(public._ready_norm_name(nm)) >= 2 or public._ready_norm_domain(site) is not null),
m0 as (
  select i.i, s.startup_id, s.startup_name, upper(s.st_country) as country, (i.dom is not null and k.dom = i.dom) as by_dom
    from inp i join ready_startup_keys k on i.dom is not null and k.dom = i.dom
    join v2_startups s on s.startup_id = k.startup_id and s.is_current and not coalesce(s.archived, false)
  union
  select i.i, s.startup_id, s.startup_name, upper(s.st_country) as country, (i.dom is not null and k.dom = i.dom) as by_dom
    from inp i join ready_startup_keys k on length(i.nm) >= 2 and k.nm = i.nm
    join v2_startups s on s.startup_id = k.startup_id and s.is_current and not coalesce(s.archived, false)),
m as (select m0.* from m0 where m0.by_dom or not exists (select 1 from m0 x where x.i = m0.i and x.by_dom)),
cst as (
  select m.startup_id, min(m.country) as country,
         bool_or((select count(distinct y.startup_id) from m y where y.i = m.i) > 1) as ambiguous
    from m group by m.startup_id),
held as (
  select d.firm_id
    from v2_deals d join cst c on c.startup_id = d.startup_id cross join myreg g
   where d.shown
   group by 1
  having bool_or(c.ambiguous or g.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', g.r))),
d as (
  select v.firm_id, v.deal_date, (v.round = prm.stage) as is_stage, (sec.startup_id is not null) as is_sec, (cs.startup_id is not null) as is_cty
    from v2_deals v cross join prm
    left join sec on sec.startup_id = v.startup_id
    left join cs on cs.startup_id = v.startup_id
   where v.shown and v.deal_date is not null and v.deal_date <= current_date
     and (p_slug is null or v.firm_id in (select x.firm_id from firm_summary x where x.slug = p_slug))),
f as (
  select d.firm_id,
         count(*) filter (where d.is_stage and d.deal_date >= current_date - 730) as stage2,
         count(*) filter (where d.is_stage and d.deal_date >= current_date - 1826) as stage5,
         count(*) filter (where d.is_sec and d.deal_date >= current_date - 1826) as sector5,
         count(*) filter (where d.is_stage and d.is_sec and d.deal_date < current_date - 730 and d.deal_date >= current_date - 1826) as fit_old,
         count(*) filter (where d.is_stage and d.is_sec and d.deal_date >= current_date - 730) as fit2,
         count(*) filter (where d.is_cty and d.deal_date >= current_date - 1826) as geo5,
         bool_or(d.is_stage and d.is_sec) as any_fit
    from d cross join prm group by 1),
says as (
  select st.firm_id, min(i.source_url) as url
    from prm join v2_firm_stages st on st.is_current and not coalesce(st.archived, false) and lower(st.stage) = lower(prm.stage)
    join v2_firm_industries i on i.firm_id = st.firm_id and i.is_current and not coalesce(i.archived, false) and i.industry_text in (select n from nar)
   group by 1),
-- a new fund: a fund closed or a fund announced in the last 2 years (current records only). The live "fund" signal is narrower
-- (closed funds, last 365 days); the rules file asks for closed or announced in 2 years, so this is the rules file's.
nf as (
  select firm_id from v2_funds
   where is_current and not coalesce(archived, false) and not coalesce(nothing_found, false) and closed_on > current_date - 730 and closed_on <= current_date
  union
  select firm_id from firm_fund_announcements
   where is_current and not coalesce(archived, false) and announced_on > current_date - 730 and announced_on <= current_date),
rw as (
  select fs.slug, fs.display_name, fs.hq_city, fs.hq_state, fs.hq_country, fs.firm_id,
         api_activity_label(fs.deals, fs.dated_dates, fs.investments, fs.researched) as activity,
         coalesce(sg.signals, '{}') as signals,
         coalesce(f.stage2, 0) as stage2, coalesce(f.stage5, 0) as stage5, coalesce(f.sector5, 0) as sector5, coalesce(f.geo5, 0) as geo5,
         (prm.c is not null and (coalesce(f.geo5, 0) > 0 or fs.hq_country::text in (select country from gc))) as tied,
         _mi_light(h.firm_id is not null, f.fit2::integer, f.fit_old::integer,
                   api_activity_label(fs.deals, fs.dated_dates, fs.investments, fs.researched), nf.firm_id is not null, s.firm_id is not null, f.any_fit) as light,
         s.url,
         sg.deals_now, sg.deals_prev, sg.led_now
    from firm_summary fs cross join prm
    left join f on f.firm_id = fs.firm_id
    left join says s on s.firm_id = fs.firm_id
    left join held h on h.firm_id = fs.firm_id
    left join (select distinct firm_id from nf) nf on nf.firm_id = fs.firm_id
    left join v2_firm_signals sg on sg.firm_id = fs.firm_id
   where fs.listed and (p_slug is null or fs.slug = p_slug)),
res as (select rw.*, case when rw.tied then rw.light end as lit from rw)
select jsonb_build_object(
  'v', 1,
  'stage', (select stage from prm), 'geo', (select c from prm),
  'geo_kind', (select case when c is null then null when firm_summary_region(c) = 'europe' then 'europe' else 'country' end from prm),
  'sectors', coalesce((select jsonb_agg(n order by n) from nar), '[]'::jsonb),
  'firms', coalesce((
    select jsonb_agg(jsonb_build_object(
      'slug', o.slug, 'name', o.display_name, 'city', o.hq_city, 'state', o.hq_state, 'country', o.hq_country, 'light', o.lit,
      'stage2', o.stage2, 'stage5', o.stage5, 'sector5', o.sector5, 'geo5', o.geo5,
      'says_url', case when o.lit = 'q' then o.url end,
      'activity', o.activity, 'signals', to_jsonb(o.signals),
      'deals_now', o.deals_now, 'deals_prev', o.deals_prev, 'led_now', o.led_now)
      order by case o.lit when 'gold' then 1 when 'green' then 2 when 'blue' then 3 when 'q' then 4 when 'red' then 5 else 6 end, o.stage2 desc, o.display_name, o.firm_id)
    from res o where p_slug is not null or o.lit is not null), '[]'::jsonb))
$body$$fn$;

  if to_regprocedure('public._mi_rows_for(jsonb, text[])') is not null then
    execute $fn$
create or replace function public._mi_rows_for(p_cfg jsonb, p_slugs text[])
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $body$
with
prm as (
  select case when lower(coalesce(p_cfg->>'stage', '')) like 'pre%' or lower(coalesce(p_cfg->>'stage', '')) = 'idea' then 'Pre-seed' else 'Seed' end as stage,
         array(select x from jsonb_array_elements_text(case when jsonb_typeof(p_cfg->'sectors') = 'array' then p_cfg->'sectors' else '[]'::jsonb end) with ordinality t(x, i) where i <= 5) as secs,
         nullif(upper(btrim(coalesce(p_cfg->>'country', ''))), '') as c),
myreg as (select case when c is null then null else nullif(firm_summary_region(c), 'unknown') end as r from prm),
nar as (select distinct ss.industry_name as n from v2_startup_sectors ss, prm where ss.is_current and ss.industry_name = any(prm.secs)),
sec as (select distinct ss.startup_id from v2_startup_sectors ss where ss.is_current and ss.industry_name in (select n from nar)),
-- Geo, worked out once per distinct country text instead of once per startup row. The rule is still _mi_in_geo, unchanged:
-- a country text counts when _mi_in_geo says so, and a startup, a founder fact or a firm counts when its text is in that set.
gc as (
  select q.x as country
    from (select s.st_country::text as x from v2_startups s where s.is_current
          union select btrim(c.value) from v2_founder_facts c where c.fact = 'current_country'
          union select fs.hq_country::text from firm_summary fs where fs.listed) q, prm
   where prm.c is not null and q.x is not null and _mi_in_geo(prm.c, q.x)),
cs as (
  select s.startup_id from v2_startups s where s.is_current and s.st_country::text in (select country from gc)
  union
  select r.startup_id from v2_founder_facts r join v2_founder_facts c on c.founder_id = r.founder_id and c.fact = 'current_country'
   where r.fact = 'role' and r.startup_id is not null and btrim(c.value) in (select country from gc)),
-- competitors: the picker's own lookup and rule (v2_ready_firms_v3), so a red firm here is a firm the report left out
inp as (
  select i, public._ready_norm_name(nm) as nm, public._ready_norm_domain(site) as dom
    from (select i, p_cfg->'competitors'->>(i - 1) as nm, p_cfg->'sites'->>(i - 1) as site
            from generate_series(1, least(10, greatest(coalesce(jsonb_array_length(case when jsonb_typeof(p_cfg->'competitors') = 'array' then p_cfg->'competitors' end), 0), 0))) i) q
   where length(public._ready_norm_name(nm)) >= 2 or public._ready_norm_domain(site) is not null),
m0 as (
  select i.i, s.startup_id, s.startup_name, upper(s.st_country) as country, (i.dom is not null and k.dom = i.dom) as by_dom
    from inp i join ready_startup_keys k on i.dom is not null and k.dom = i.dom
    join v2_startups s on s.startup_id = k.startup_id and s.is_current and not coalesce(s.archived, false)
  union
  select i.i, s.startup_id, s.startup_name, upper(s.st_country) as country, (i.dom is not null and k.dom = i.dom) as by_dom
    from inp i join ready_startup_keys k on length(i.nm) >= 2 and k.nm = i.nm
    join v2_startups s on s.startup_id = k.startup_id and s.is_current and not coalesce(s.archived, false)),
m as (select m0.* from m0 where m0.by_dom or not exists (select 1 from m0 x where x.i = m0.i and x.by_dom)),
cst as (
  select m.startup_id, min(m.country) as country,
         bool_or((select count(distinct y.startup_id) from m y where y.i = m.i) > 1) as ambiguous
    from m group by m.startup_id),
held as (
  select d.firm_id
    from v2_deals d join cst c on c.startup_id = d.startup_id cross join myreg g
   where d.shown
   group by 1
  having bool_or(c.ambiguous or g.r is null or coalesce(firm_summary_region(c.country), 'unknown') in ('unknown', g.r))),
d as (
  select v.firm_id, v.deal_date, (v.round = prm.stage) as is_stage, (sec.startup_id is not null) as is_sec, (cs.startup_id is not null) as is_cty
    from v2_deals v cross join prm
    left join sec on sec.startup_id = v.startup_id
    left join cs on cs.startup_id = v.startup_id
   where v.shown and v.deal_date is not null and v.deal_date <= current_date
     and v.firm_id in (select x.firm_id from firm_summary x where x.slug = any(p_slugs))),
f as (
  select d.firm_id,
         count(*) filter (where d.is_stage and d.deal_date >= current_date - 730) as stage2,
         count(*) filter (where d.is_stage and d.deal_date >= current_date - 1826) as stage5,
         count(*) filter (where d.is_sec and d.deal_date >= current_date - 1826) as sector5,
         count(*) filter (where d.is_stage and d.is_sec and d.deal_date < current_date - 730 and d.deal_date >= current_date - 1826) as fit_old,
         count(*) filter (where d.is_stage and d.is_sec and d.deal_date >= current_date - 730) as fit2,
         count(*) filter (where d.is_cty and d.deal_date >= current_date - 1826) as geo5,
         bool_or(d.is_stage and d.is_sec) as any_fit
    from d cross join prm group by 1),
says as (
  select st.firm_id, min(i.source_url) as url
    from prm join v2_firm_stages st on st.is_current and not coalesce(st.archived, false) and lower(st.stage) = lower(prm.stage)
    join v2_firm_industries i on i.firm_id = st.firm_id and i.is_current and not coalesce(i.archived, false) and i.industry_text in (select n from nar)
   group by 1),
-- a new fund: a fund closed or a fund announced in the last 2 years (current records only). The live "fund" signal is narrower
-- (closed funds, last 365 days); the rules file asks for closed or announced in 2 years, so this is the rules file's.
nf as (
  select firm_id from v2_funds
   where is_current and not coalesce(archived, false) and not coalesce(nothing_found, false) and closed_on > current_date - 730 and closed_on <= current_date
  union
  select firm_id from firm_fund_announcements
   where is_current and not coalesce(archived, false) and announced_on > current_date - 730 and announced_on <= current_date),
rw as (
  select fs.slug, fs.display_name, fs.hq_city, fs.hq_state, fs.hq_country, fs.firm_id,
         api_activity_label(fs.deals, fs.dated_dates, fs.investments, fs.researched) as activity,
         coalesce(sg.signals, '{}') as signals,
         coalesce(f.stage2, 0) as stage2, coalesce(f.stage5, 0) as stage5, coalesce(f.sector5, 0) as sector5, coalesce(f.geo5, 0) as geo5,
         (prm.c is not null and (coalesce(f.geo5, 0) > 0 or fs.hq_country::text in (select country from gc))) as tied,
         _mi_light(h.firm_id is not null, f.fit2::integer, f.fit_old::integer,
                   api_activity_label(fs.deals, fs.dated_dates, fs.investments, fs.researched), nf.firm_id is not null, s.firm_id is not null, f.any_fit) as light,
         s.url,
         sg.deals_now, sg.deals_prev, sg.led_now
    from firm_summary fs cross join prm
    left join f on f.firm_id = fs.firm_id
    left join says s on s.firm_id = fs.firm_id
    left join held h on h.firm_id = fs.firm_id
    left join (select distinct firm_id from nf) nf on nf.firm_id = fs.firm_id
    left join v2_firm_signals sg on sg.firm_id = fs.firm_id
   where fs.listed and fs.slug = any(p_slugs)),
res as (select rw.*, case when rw.tied then rw.light end as lit from rw)
select jsonb_build_object(
  'v', 1,
  'stage', (select stage from prm), 'geo', (select c from prm),
  'geo_kind', (select case when c is null then null when firm_summary_region(c) = 'europe' then 'europe' else 'country' end from prm),
  'sectors', coalesce((select jsonb_agg(n order by n) from nar), '[]'::jsonb),
  'firms', coalesce((
    select jsonb_agg(jsonb_build_object(
      'slug', o.slug, 'name', o.display_name, 'city', o.hq_city, 'state', o.hq_state, 'country', o.hq_country, 'light', o.lit,
      'stage2', o.stage2, 'stage5', o.stage5, 'sector5', o.sector5, 'geo5', o.geo5,
      'says_url', case when o.lit = 'q' then o.url end,
      'activity', o.activity, 'signals', to_jsonb(o.signals),
      'deals_now', o.deals_now, 'deals_prev', o.deals_prev, 'led_now', o.led_now)
      order by array_position(p_slugs, o.slug))
    from res o), '[]'::jsonb))
$body$$fn$;
  end if;
end
$wrapnum$;
