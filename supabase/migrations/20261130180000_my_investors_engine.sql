-- My investors, step 1: the engine (claude/plans/my-investors-build.md, answers in claude/my-investors-step0-answers.md, 30 Nov 2026).
-- All new functions, nothing existing changes, no table, no data written. Not applied: the PM applies it after review.
--
--   mi_list(report)        the startup's full list of firms with the light and the four numbers, best first. Owner only, and only
--                          after the 15-credit research is paid (null otherwise). Locked firms are never in the answer.
--   mi_firm(report, slug)  one row for ANY listed firm (search on the startup's tab): the numbers, and the light only when the
--                          firm is on the list. Same gate.
--   _mi_rows(cfg, slug)    the one query behind both. Internal: nobody but the two functions above can call it.
--   _mi_light(...)         the four light rules, in one place.
--   _mi_in_geo(geo, country)  the Geo rule, in one place (ties a firm to the startup, and the "Geo 5y" column).
--
-- The lock is the check that opens the firms today: _ready_charged(report, 'research'), the same one ready_picks_open uses (credit_log
-- holds a 'research' charge for this report on the caller's balance). Credits and locks are not changed. The owner check is
-- ready_reports.user_id = auth.uid().
--
-- The inputs come from the report row the way pickArgs (rules.js) hands them to the picker: stage (read.stage_read, "Idea" counts
-- as Pre-seed), the narrow sectors (first 5), the country, and the first 10 competitor names and sites. Red is the picker's rule
-- (same market), copied from v2_ready_firms_v3 so the report and the list agree.
do $wrapci$
begin
  if to_regclass('public.v2_deals') is null or to_regclass('public.firm_summary') is null or to_regclass('public.ready_reports') is null
     or to_regclass('public.v2_funds') is null or to_regclass('public.firm_fund_announcements') is null
     or to_regclass('public.ready_startup_keys') is null or to_regprocedure('public._ready_charged(uuid, text)') is null
     or to_regprocedure('public.api_activity_label(integer, date[], integer, boolean)') is null then
    raise notice 'my investors engine: a table or function it reads is not present, skipping';
    return;
  end if;

  -- The lights. One place: change a rule here and nothing else moves. The rules are in claude/my-investors-rules.md (founder approved 30 Nov).
  -- Each firm gets one light, the highest it qualifies for. "Matching deal" = a deal at the startup's stage in one of its sectors.
  -- p_label is the live activity label (api_activity_label): 'Active' = 3 or more deals this year, 'Low activity' = 1 or 2.
  --   red    the firm backs a competitor (the picker's same-market rule, decided by the caller); wins over the others
  --   gold   matching deal in the last 2 years, Active, and a new fund (closed or announced) in the last 2 years
  --   green  matching deal in the last 2 years, Active
  --   blue   matching deal in the last 2 years with Low activity, or a matching deal 2 to 5 years ago and Active or Low activity
  --   q      the firm says it invests at this stage and in this sector, is Active or Low activity, and has no matching deal on record
  --   none   anything else, for example a matching deal in the last 2 years and no deal this year: not on the list
  execute $fn$
create or replace function public._mi_light(p_red boolean, p_fit2 integer, p_fit_old integer, p_label text, p_new_fund boolean, p_says boolean, p_any_fit boolean)
returns text
language sql immutable
set search_path to 'pg_temp'
as $body$
  select case
    when coalesce(p_red, false) then 'red'
    when coalesce(p_fit2, 0) > 0 and p_label = 'Active' and coalesce(p_new_fund, false) then 'gold'
    when coalesce(p_fit2, 0) > 0 and p_label = 'Active' then 'green'
    when (coalesce(p_fit2, 0) > 0 and p_label = 'Low activity')
      or (coalesce(p_fit_old, 0) > 0 and p_label in ('Active', 'Low activity')) then 'blue'
    when coalesce(p_says, false) and not coalesce(p_any_fit, false) and p_label in ('Active', 'Low activity') then 'q'
  end
$body$$fn$;
  execute 'revoke all on function public._mi_light(boolean, integer, integer, text, boolean, boolean, boolean) from public, anon, authenticated';

  -- Geo (founder, 30 Nov). p_geo is the startup's country; p_country is where a firm or a startup sits.
  --   founder in Europe: any European country (the same list the live Region filter calls Europe: firm_summary_region = 'europe')
  --   anywhere else, the US included for now: the founder's own country. US founders get "your state" once startups have a state.
  execute $fn$
create or replace function public._mi_in_geo(p_geo text, p_country text)
returns boolean
language sql stable
set search_path to 'public', 'pg_temp'
as $body$
  select case
    when nullif(btrim(coalesce(p_geo, '')), '') is null or nullif(btrim(coalesce(p_country, '')), '') is null then false
    when public.firm_summary_region(p_geo) = 'europe' then public.firm_summary_region(p_country) = 'europe'
    else upper(btrim(p_country)) = upper(btrim(p_geo)) end
$body$$fn$;
  execute 'revoke all on function public._mi_in_geo(text, text) from public, anon, authenticated';

  -- What the engine needs from a finished report, the way pickArgs gives it to the picker. No auth here: the caller checks.
  execute $fn$
create or replace function public._mi_cfg(p_result jsonb)
returns jsonb
language sql immutable
set search_path to 'public', 'pg_temp'
as $body$
  select jsonb_build_object(
    'stage', coalesce(nullif(p_result->'read'->>'stage_read', ''), p_result->'company'->>'stage'),
    'sectors', case when jsonb_typeof(p_result->'company'->'sectors') = 'array' and jsonb_array_length(p_result->'company'->'sectors') > 0
                    then p_result->'company'->'sectors'
                    else jsonb_build_array(coalesce(p_result->'company'->>'sector', 'Other')) end,
    'country', coalesce(nullif(p_result->'read'->>'country', ''), p_result->'company'->>'country'),
    'competitors', case when jsonb_typeof(p_result->'competitors_named') = 'array' then
        coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(p_result->'competitors_named') with ordinality t(x, i) where i <= 10), '[]'::jsonb)
        else '[]'::jsonb end,
    'sites', case when jsonb_typeof(p_result->'competitor_sites') = 'array' then
        coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(p_result->'competitor_sites') with ordinality t(x, i) where i <= 10), '[]'::jsonb)
        else '[]'::jsonb end)
$body$$fn$;
  execute 'revoke all on function public._mi_cfg(jsonb) from public, anon, authenticated';

  -- The one query. p_slug null: every listed firm on the list. p_slug set: that firm's row whether or not it is on the list.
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
cs as (
  select s.startup_id from v2_startups s, prm where prm.c is not null and s.is_current and _mi_in_geo(prm.c, s.st_country)
  union
  select r.startup_id from v2_founder_facts r join v2_founder_facts c on c.founder_id = r.founder_id and c.fact = 'current_country', prm
   where prm.c is not null and r.fact = 'role' and r.startup_id is not null and _mi_in_geo(prm.c, btrim(c.value))),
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
   where v.shown and v.deal_date is not null and v.deal_date <= current_date),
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
         (prm.c is not null and (coalesce(f.geo5, 0) > 0 or _mi_in_geo(prm.c, fs.hq_country))) as tied,
         _mi_light(h.firm_id is not null, f.fit2::integer, f.fit_old::integer,
                   api_activity_label(fs.deals, fs.dated_dates, fs.investments, fs.researched), nf.firm_id is not null, s.firm_id is not null, f.any_fit) as light,
         s.url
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
      'activity', o.activity, 'signals', to_jsonb(o.signals))
      order by case o.lit when 'gold' then 1 when 'green' then 2 when 'blue' then 3 when 'q' then 4 when 'red' then 5 else 6 end, o.stage2 desc, o.display_name, o.firm_id)
    from res o where p_slug is not null or o.lit is not null), '[]'::jsonb))
$body$$fn$;
  execute 'revoke all on function public._mi_rows(jsonb, text) from public, anon, authenticated';

  -- The gate, in one place: the caller owns the report and has paid its research (the check ready_picks_open uses).
  -- Returns the stored report, or null. Locked or foreign reports give nothing.
  execute $fn$
create or replace function public._mi_report(p_report uuid)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select r.result from ready_reports r
   where r.id = p_report and r.user_id = auth.uid() and auth.uid() is not null and r.result is not null
     and public._ready_charged(p_report, 'research')
$body$$fn$;
  execute 'revoke all on function public._mi_report(uuid) from public, anon, authenticated';

  execute $fn$
create or replace function public.mi_list(p_report uuid)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $body$
  select public._mi_rows(public._mi_cfg(x.r), null) from (select public._mi_report(p_report) as r) x where x.r is not null
$body$$fn$;
  execute 'revoke all on function public.mi_list(uuid) from public, anon';
  execute 'grant execute on function public.mi_list(uuid) to authenticated, service_role';
  execute 'comment on function public.mi_list(uuid) is ''My investors: the startup''''s full list of firms with the light (gold, green, blue, q, red) and the numbers. The owner of a report whose research is paid only; null otherwise. Read-only.''';

  execute $fn$
create or replace function public.mi_firm(p_report uuid, p_slug text)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '60s'
as $body$
  select y.a->'firms'->0 from (select public._mi_rows(public._mi_cfg(x.r), p_slug) as a from (select public._mi_report(p_report) as r) x where x.r is not null) y
   where jsonb_array_length(y.a->'firms') > 0
$body$$fn$;
  execute 'revoke all on function public.mi_firm(uuid, text) from public, anon';
  execute 'grant execute on function public.mi_firm(uuid, text) to authenticated, service_role';
  execute 'comment on function public.mi_firm(uuid, text) is ''My investors: one row (numbers, and the light when the firm is on the list) for any listed firm, for search on the startup''''s tab. Same gate as mi_list. Read-only.''';
end
$wrapci$;
