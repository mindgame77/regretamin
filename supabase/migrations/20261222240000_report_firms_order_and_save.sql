-- The report's firms (founder, 22 Dec 2026).
-- 1. A new order for the My investors list, used only for reports finished after this went live (_mi_cfg_place sets order = 'v2' from
--    result.job.finished_at): gold and green together (a new fund is +5, no longer always first), then points: an office in the startup's
--    area (+15, half in a hub of 100+ firms) and deals with startups there in 2 years (up to +10, half in a hub), both only for a firm with
--    a deal in the sector at the stage in the last 12 months; based in the startup's country (+10); those sector deals (up to +10). Deals at
--    the stage in 2 years break ties, as before. The area comes from the deck's "based in" (mi_metro: Gilbert is the Phoenix area).
--    Older reports keep the old order, unchanged.
-- 2. report_firms_save: the report saves its five firms and count the first time it opens (/api/report-view), so it shows the same firms
--    every time. The first one saved wins.
-- Live: applied by hand with the founder's yes. Guarded so the CI database (which may lack these functions) skips what it does not hold.
create table if not exists public.mi_metro (area text not null, st text not null, city text not null, primary key (city, st));
comment on table public.mi_metro is 'US metro areas for the list order (founder, 22 Dec 2026): the map''s list plus a few towns and spellings.';
alter table public.mi_metro enable row level security;
insert into public.mi_metro (area, st, city) values
  ('Bay Area','CA','san francisco'), ('Bay Area','CA','menlo park'), ('Bay Area','CA','palo alto'), ('Bay Area','CA','san mateo'), ('Bay Area','CA','mountain view'), ('Bay Area','CA','pleasant hill'),
  ('Bay Area','CA','redwood city'), ('Bay Area','CA','oakland'), ('Bay Area','CA','berkeley'), ('Bay Area','CA','san jose'), ('Bay Area','CA','sunnyvale'), ('Bay Area','CA','los altos'),
  ('Bay Area','CA','woodside'), ('Bay Area','CA','burlingame'), ('Bay Area','CA','santa clara'), ('Bay Area','CA','cupertino'), ('Bay Area','CA','mill valley'), ('Bay Area','CA','portola valley'),
  ('Bay Area','CA','atherton'), ('Bay Area','CA','larkspur'), ('Bay Area','CA','san carlos'), ('Bay Area','CA','emeryville'), ('Bay Area','CA','south san francisco'), ('Bay Area','CA','foster city'),
  ('Bay Area','CA','los gatos'), ('Bay Area','CA','sausalito'), ('Bay Area','CA','danville'), ('Bay Area','CA','walnut creek'), ('Bay Area','CA','lafayette'), ('Bay Area','CA','orinda'),
  ('Bay Area','CA','san rafael'), ('Bay Area','CA','tiburon'), ('Bay Area','CA','belmont'), ('Bay Area','CA','hillsborough'), ('Bay Area','CA','saratoga'), ('Bay Area','CA','campbell'),
  ('Bay Area','CA','milpitas'), ('Bay Area','CA','fremont'), ('Bay Area','CA','pleasanton'), ('Bay Area','CA','san ramon'), ('Bay Area','CA','los altos hills'), ('Bay Area','CA','corte madera'),
  ('Bay Area','CA','ross'), ('Bay Area','CA','kentfield'), ('Bay Area','CA','san bruno'), ('Bay Area','CA','millbrae'), ('Bay Area','CA','daly city'), ('Bay Area','CA','alameda'),
  ('Bay Area','CA','piedmont'), ('Bay Area','CA','novato'), ('Bay Area','CA','half moon bay'), ('Bay Area','CA','stanford'), ('New York','NY','new york'), ('New York','NY','brooklyn'),
  ('New York','NY','queens'), ('New York','NY','long island city'), ('New York','NY','larchmont'), ('New York','NY','rye'), ('New York','NY','white plains'), ('New York','NY','scarsdale'),
  ('New York','NY','bronxville'), ('New York','NY','purchase'), ('New York','NY','armonk'), ('New York','NY','harrison'), ('New York','NY','mamaroneck'), ('New York','NY','great neck'),
  ('New York','NY','garden city'), ('New York','CT','norwalk'), ('New York','CT','stamford'), ('New York','CT','westport'), ('New York','CT','greenwich'), ('New York','CT','darien'),
  ('New York','CT','new canaan'), ('New York','NJ','jersey city'), ('New York','NJ','hoboken'), ('New York','NJ','summit'), ('New York','NJ','short hills'), ('New York','NJ','montclair'),
  ('New York','NJ','newark'), ('Boston','MA','boston'), ('Boston','MA','cambridge'), ('Boston','MA','waltham'), ('Boston','MA','wellesley'), ('Boston','MA','wellesley hills'),
  ('Boston','MA','newton'), ('Boston','MA','somerville'), ('Boston','MA','lexington'), ('Boston','MA','brookline'), ('Boston','MA','needham'), ('Boston','MA','concord'),
  ('Boston','MA','burlington'), ('Boston','MA','woburn'), ('Boston','MA','watertown'), ('Boston','MA','weston'), ('Boston','MA','framingham'), ('Boston','MA','dedham'),
  ('Boston','MA','lynn'), ('Los Angeles','CA','los angeles'), ('Los Angeles','CA','santa monica'), ('Los Angeles','CA','beverly hills'), ('Los Angeles','CA','venice'), ('Los Angeles','CA','culver city'),
  ('Los Angeles','CA','pasadena'), ('Los Angeles','CA','el segundo'), ('Los Angeles','CA','manhattan beach'), ('Los Angeles','CA','west hollywood'), ('Los Angeles','CA','malibu'), ('Los Angeles','CA','burbank'),
  ('Los Angeles','CA','glendale'), ('Los Angeles','CA','long beach'), ('Los Angeles','CA','marina del rey'), ('Los Angeles','CA','playa vista'), ('Los Angeles','CA','sherman oaks'), ('Los Angeles','CA','encino'),
  ('Los Angeles','CA','calabasas'), ('Los Angeles','CA','pacific palisades'), ('Los Angeles','CA','hermosa beach'), ('Los Angeles','CA','covina'), ('Los Angeles','CA','woodland hills'), ('Los Angeles','CA','irvine'),
  ('Los Angeles','CA','newport beach'), ('Los Angeles','CA','costa mesa'), ('Los Angeles','CA','laguna beach'), ('San Diego','CA','san diego'), ('San Diego','CA','la jolla'), ('San Diego','CA','del mar'),
  ('San Diego','CA','solana beach'), ('San Diego','CA','carlsbad'), ('San Diego','CA','encinitas'), ('Miami','FL','miami'), ('Miami','FL','miami beach'), ('Miami','FL','coral gables'),
  ('Miami','FL','fort lauderdale'), ('Miami','FL','boca raton'), ('Miami','FL','aventura'), ('Miami','FL','sunny isles beach'), ('Miami','FL','west palm beach'), ('Miami','FL','palm beach'),
  ('Miami','FL','jupiter'), ('Miami','FL','palm beach gardens'), ('Miami','FL','delray beach'), ('Tampa','FL','tampa'), ('Tampa','FL','st. petersburg'), ('Tampa','FL','saint petersburg'),
  ('Seattle','WA','seattle'), ('Seattle','WA','bellevue'), ('Seattle','WA','kirkland'), ('Seattle','WA','redmond'), ('Seattle','WA','mercer island'), ('Washington DC','DC','washington'),
  ('Washington DC','VA','arlington'), ('Washington DC','VA','mclean'), ('Washington DC','VA','reston'), ('Washington DC','VA','alexandria'), ('Washington DC','VA','vienna'), ('Washington DC','VA','tysons'),
  ('Washington DC','VA','falls church'), ('Washington DC','VA','herndon'), ('Washington DC','VA','great falls'), ('Washington DC','MD','bethesda'), ('Washington DC','MD','chevy chase'), ('Washington DC','MD','rockville'),
  ('Washington DC','MD','silver spring'), ('Washington DC','MD','potomac'), ('Denver','CO','denver'), ('Denver','CO','boulder'), ('Denver','CO','englewood'), ('Denver','CO','greenwood village'),
  ('Denver','CO','golden'), ('Denver','CO','littleton'), ('Philadelphia','PA','philadelphia'), ('Philadelphia','PA','bala cynwyd'), ('Philadelphia','PA','wayne'), ('Philadelphia','PA','radnor'),
  ('Philadelphia','PA','conshohocken'), ('Philadelphia','PA','west conshohocken'), ('Philadelphia','PA','malvern'), ('Philadelphia','PA','king of prussia'), ('Philadelphia','PA','bryn mawr'), ('Salt Lake City','UT','salt lake city'),
  ('Salt Lake City','UT','lehi'), ('Salt Lake City','UT','park city'), ('Salt Lake City','UT','provo'), ('Salt Lake City','UT','draper'), ('Salt Lake City','UT','sandy'), ('Salt Lake City','UT','orem'),
  ('Salt Lake City','UT','cottonwood heights'), ('Chicago','IL','chicago'), ('Chicago','IL','evanston'), ('Chicago','IL','northbrook'), ('Chicago','IL','oak brook'), ('Chicago','IL','lake forest'),
  ('Dallas','TX','dallas'), ('Dallas','TX','fort worth'), ('Dallas','TX','plano'), ('Dallas','TX','irving'), ('Dallas','TX','frisco'), ('Dallas','TX','southlake'),
  ('Houston','TX','houston'), ('Houston','TX','the woodlands'), ('Austin','TX','austin'), ('Atlanta','GA','atlanta'), ('Atlanta','GA','alpharetta'), ('Minneapolis','MN','minneapolis'),
  ('Minneapolis','MN','st. paul'), ('Minneapolis','MN','saint paul'), ('Minneapolis','MN','edina'), ('Minneapolis','MN','minnetonka'), ('Minneapolis','MN','wayzata'), ('Minneapolis','MN','arden hills'),
  ('St. Louis','MO','st. louis'), ('St. Louis','MO','saint louis'), ('St. Louis','MO','clayton'), ('Nashville','TN','nashville'), ('Nashville','TN','franklin'), ('Nashville','TN','brentwood'),
  ('Las Vegas','NV','las vegas'), ('Las Vegas','NV','henderson'), ('Indianapolis','IN','indianapolis'), ('Indianapolis','IN','carmel'), ('Phoenix','AZ','phoenix'), ('Phoenix','AZ','scottsdale'),
  ('Phoenix','AZ','tempe'), ('Raleigh-Durham','NC','raleigh'), ('Raleigh-Durham','NC','durham'), ('Raleigh-Durham','NC','chapel hill'), ('Raleigh-Durham','NC','cary'), ('Cincinnati','OH','cincinnati'),
  ('Cincinnati','KY','covington'), ('Portland','OR','portland'), ('Vail','CO','vail'), ('Oklahoma City','OK','oklahoma city'), ('Baltimore','MD','baltimore'), ('Des Moines','IA','des moines'),
  ('Kansas City','MO','kansas city'), ('Charleston','SC','charleston'), ('Jackson','WY','jackson'), ('Columbus','OH','columbus'), ('Ann Arbor','MI','ann arbor'), ('Sacramento','CA','sacramento'),
  ('Sacramento','CA','rocklin'), ('Aspen','CO','aspen'), ('Memphis','TN','memphis'), ('East Lansing','MI','east lansing'), ('Chattanooga','TN','chattanooga'), ('Omaha','NE','omaha'),
  ('Tulsa','OK','tulsa'), ('Bend','OR','bend'), ('Providence','RI','providence'), ('Santa Barbara','CA','santa barbara'), ('Santa Rosa','CA','santa rosa'), ('Princeton','NJ','princeton'),
  ('Dover','DE','dover'), ('Portsmouth','NH','portsmouth'), ('Pittsburgh','PA','pittsburgh'), ('Detroit','MI','detroit'), ('Charlotte','NC','charlotte'), ('Madison','WI','madison'),
  ('Milwaukee','WI','milwaukee'), ('Phoenix','AZ','gilbert'), ('Phoenix','AZ','mesa'), ('Phoenix','AZ','chandler'), ('Phoenix','AZ','glendale'), ('Phoenix','AZ','peoria'),
  ('Washington DC','DC','washington dc'), ('Washington DC','DC','washington d.c.'), ('Washington DC','DC','washington, d.c.'), ('Washington DC','DC','dc'), ('Austin','TX','round rock'), ('Bay Area','CA','sf'),
  ('New York','NY','nyc'), ('New York','NY','new york city'), ('New York','NY','manhattan')
on conflict (city, st) do update set area = excluded.area;
create index if not exists mi_metro_area on public.mi_metro (area, city);

create or replace function public._mi_area(p_city text, p_state text, p_country text) returns text
language sql stable parallel safe set search_path to 'public', 'pg_temp' as $f$
  -- The area of a place for the list order (founder, 22 Dec 2026): a US city is its metro (mi_metro: Gilbert is the Phoenix area, every
  -- spelling of DC is Washington DC); a city with no metro, or outside the US, is the city itself in lower case. Null with no city.
  select case when nullif(btrim(coalesce(p_city, '')), '') is null then null
              when upper(coalesce(p_country, '')) in ('US', '') then coalesce(
                (select m.area from mi_metro m
                  where m.city = lower(btrim(p_city)) and (nullif(btrim(coalesce(p_state, '')), '') is null or m.st = upper(btrim(p_state)))
                  order by (m.st = upper(btrim(coalesce(p_state, '')))) desc limit 1),
                lower(btrim(p_city)))
              else lower(btrim(p_city)) end
$f$;
revoke all on function public._mi_area(text, text, text) from public, anon;

do $mig$
begin
  -- the cut-off is the moment this runs: reports finished from now on get the new order
  execute format($tpl$create or replace function public._mi_cfg_place(p_result jsonb) returns jsonb
language sql immutable set search_path to 'public', 'pg_temp' as $f$
  -- The startup's city and state from the deck's "based in" ("Gilbert, AZ, US"), and the list order: 'v2' (founder, 22 Dec 2026) for a
  -- report finished after the new order went live (result.job.finished_at). A state counts only as two letters for a US startup.
  select jsonb_build_object(
    'city', nullif(btrim(split_part(coalesce(p_result->'company'->>'based_in', ''), ',', 1)), ''),
    'st', case when upper(coalesce(nullif(p_result->'read'->>'country', ''), p_result->'company'->>'country', '')) = 'US'
                and btrim(split_part(coalesce(p_result->'company'->>'based_in', ''), ',', 2)) ~ '^[A-Za-z]{2}$'
               then upper(btrim(split_part(p_result->'company'->>'based_in', ',', 2))) end,
    'order', case when coalesce(p_result->'job'->>'finished_at', '') ~ '^\d{4}-\d\d-\d\d' and (p_result->'job'->>'finished_at')::timestamptz >= %L::timestamptz then 'v2' end)
$f$;$tpl$, now());
  execute 'revoke all on function public._mi_cfg_place(jsonb) from public, anon';
  if to_regprocedure('public._mi_cfg(jsonb)') is not null then
    declare d text := pg_get_functiondef('public._mi_cfg(jsonb)'::regprocedure);
            a text := E'        else ''[]''::jsonb end)\n$function$';
    begin
      if position('_mi_cfg_place' in d) = 0 then
        if position(a in d) = 0 then raise notice '_mi_cfg: anchor not found, left as it is';
        else execute replace(d, a, E'        else ''[]''::jsonb end)\n    || public._mi_cfg_place(p_result)\n$function$'); end if;
      end if;
    end;
  end if;
end
$mig$;

do $mig$
begin
  if to_regprocedure('public._mi_rows(jsonb,text)') is null or to_regclass('public.firm_summary') is null or to_regclass('public.v2_firm_signals') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'v2_startups' and column_name = 'st_city') then
    raise notice '_mi_rows or what it reads is not present, skipping'; return;
  end if;
  execute $fn$
CREATE OR REPLACE FUNCTION public._mi_rows(p_cfg jsonb, p_slug text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '60s'
AS $function$
with
prm as (
  select case when lower(coalesce(p_cfg->>'stage', '')) like 'pre%' or lower(coalesce(p_cfg->>'stage', '')) = 'idea' then 'Pre-seed' else 'Seed' end as stage,
         array(select x from jsonb_array_elements_text(case when jsonb_typeof(p_cfg->'sectors') = 'array' then p_cfg->'sectors' else '[]'::jsonb end) with ordinality t(x, i) where i <= 5) as secs,
         nullif(upper(btrim(coalesce(p_cfg->>'country', ''))), '') as c,
         -- the list order of 22 Dec 2026 (founder) is used only for reports made after it went live (_mi_cfg sets order = v2)
         coalesce(p_cfg->>'order', '') = 'v2' as v2,
         case when coalesce(p_cfg->>'order', '') = 'v2' then public._mi_area(p_cfg->>'city', p_cfg->>'st', p_cfg->>'country') end as area),
-- v2: the startup's area (from the deck's "based in"), whether it is a hub (100 or more listed firms based there), and the startups we hold there
aream as (select m.city, m.st from mi_metro m, prm where prm.area is not null and m.area = prm.area),
afirm as (
  select fs.firm_id from firm_summary fs, prm
   where prm.area is not null and fs.listed and coalesce(fs.hq_city, '') <> ''
     and (lower(btrim(fs.hq_city)) = prm.area
          or (upper(coalesce(fs.hq_country::text, 'US')) = 'US'
              and exists (select 1 from aream m where m.city = lower(btrim(fs.hq_city)) and (fs.hq_state is null or m.st = fs.hq_state))))),
hubq as (select count(*) >= 100 as hub from afirm),
lst as (
  select distinct s.startup_id from v2_startups s, prm
   where prm.area is not null and s.is_current and coalesce(s.st_city, '') <> '' and (prm.c is null or upper(coalesce(s.st_country, prm.c)) = prm.c)
     and (lower(btrim(s.st_city)) = prm.area
          or (upper(coalesce(s.st_country::text, 'US')) = 'US' and lower(btrim(s.st_city)) in (select city from aream)))),
myreg as (select case when c is null then null else nullif(firm_summary_region(c), 'unknown') end as r from prm),
nar as (select distinct ss.industry_name as n from v2_startup_sectors ss, prm where ss.is_current and ss.industry_name = any(prm.secs)),
sec as (select distinct ss.startup_id from v2_startup_sectors ss where ss.is_current and ss.industry_name in (select n from nar)),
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
  select v.firm_id, v.startup_id, v.deal_date, (v.round = prm.stage) as is_stage, (sec.startup_id is not null) as is_sec, (cs.startup_id is not null) as is_cty,
         (lst.startup_id is not null) as is_loc
    from v2_deals v cross join prm
    left join sec on sec.startup_id = v.startup_id
    left join cs on cs.startup_id = v.startup_id
    left join lst on lst.startup_id = v.startup_id
   where v.shown and v.deal_date is not null and v.deal_date <= current_date
     and (p_slug is null or v.firm_id in (select x.firm_id from firm_summary x where x.slug = p_slug))),
f as (
  select d.firm_id,
         count(*) filter (where d.is_stage and d.deal_date >= current_date - 730) as stage2,
         count(*) filter (where d.is_stage and d.deal_date >= current_date - 1826) as stage5,
         count(*) filter (where d.is_sec and d.deal_date >= current_date - 1826) as sector5,
         count(*) filter (where d.is_sec and d.deal_date >= current_date - 730) as sector2,
         count(*) filter (where d.is_stage and d.is_sec and d.deal_date < current_date - 730 and d.deal_date >= current_date - 1826) as fit_old,
         count(*) filter (where d.is_stage and d.is_sec and d.deal_date >= current_date - 730) as fit2,
         count(*) filter (where d.is_cty and d.deal_date >= current_date - 1826) as geo5,
         bool_or(d.is_stage and d.is_sec) as any_fit,
         count(distinct d.startup_id) filter (where d.is_stage and d.is_sec and d.deal_date >= current_date - 365) as sec12,
         count(distinct d.startup_id) filter (where d.is_loc and d.deal_date >= current_date - 730) as area2
    from d cross join prm group by 1),
says as (
  select st.firm_id, min(i.source_url) as url
    from prm join v2_firm_stages st on st.is_current and not coalesce(st.archived, false) and lower(st.stage) = lower(prm.stage)
    join v2_firm_industries i on i.firm_id = st.firm_id and i.is_current and not coalesce(i.archived, false) and i.industry_text in (select n from nar)
   group by 1),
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
         coalesce(f.stage2, 0) as stage2, coalesce(f.stage5, 0) as stage5, coalesce(f.sector5, 0) as sector5, coalesce(f.sector2, 0) as sector2, coalesce(f.geo5, 0) as geo5,
         (prm.c is not null and (coalesce(f.geo5, 0) > 0 or fs.hq_country::text in (select country from gc))) as tied,
         _mi_light(h.firm_id is not null, f.fit2::integer, f.fit_old::integer,
                   api_activity_label(fs.deals, fs.dated_dates, fs.investments, fs.researched), nf.firm_id is not null, s.firm_id is not null, f.any_fit) as light,
         s.url,
         sg.deals_now, sg.deals_prev, sg.led_now,
         coalesce(f.sec12, 0) as sec12, coalesce(f.area2, 0) as area2,
         (af.firm_id is not null) as same_area
    from firm_summary fs cross join prm
    left join f on f.firm_id = fs.firm_id
    left join says s on s.firm_id = fs.firm_id
    left join held h on h.firm_id = fs.firm_id
    left join (select distinct firm_id from nf) nf on nf.firm_id = fs.firm_id
    left join v2_firm_signals sg on sg.firm_id = fs.firm_id
    left join afirm af on af.firm_id = fs.firm_id
   where fs.listed and (p_slug is null or fs.slug = p_slug)),
res0 as (select rw.*, case when rw.tied then rw.light end as lit from rw),
-- v2 points (founder, 22 Dec 2026). An office in the startup's area and deals with startups there count only for a firm with a deal
-- in its sector at its stage in the last 12 months, and half in a hub. Then: based in its country, those sector deals, and a new fund
-- (gold) as a bonus instead of always first. Deals at the stage in 2 years break ties, as before.
res as (
  select o.*, case when not prm.v2 then 0 else
           (case when o.sec12 >= 1 and o.same_area then 15 else 0 end
            + case when o.sec12 >= 1 then case when o.area2 >= 4 then 10 when o.area2 = 3 then 8 when o.area2 = 2 then 6 when o.area2 = 1 then 4 else 0 end else 0 end)
           * case when coalesce((select hub from hubq), false) then 0.5 else 1 end
           + case when prm.c is not null and upper(coalesce(o.hq_country::text, '')) = prm.c then 10 else 0 end
           + case when o.sec12 >= 7 then 10 when o.sec12 >= 4 then 7 when o.sec12 >= 2 then 5 when o.sec12 = 1 then 3 else 0 end
           + case when o.lit = 'gold' then 5 else 0 end end as pts
    from res0 o cross join prm)
select jsonb_build_object(
  'v', 1,
  'stage', (select stage from prm), 'geo', (select c from prm),
  'geo_kind', (select case when c is null then null when firm_summary_region(c) = 'europe' then 'europe' else 'country' end from prm),
  'sectors', coalesce((select jsonb_agg(n order by n) from nar), '[]'::jsonb),
  'firms', coalesce((
    select jsonb_agg(jsonb_build_object(
      'slug', o.slug, 'name', o.display_name, 'city', o.hq_city, 'state', o.hq_state, 'country', o.hq_country, 'light', o.lit,
      'stage2', o.stage2, 'stage5', o.stage5, 'sector5', o.sector5, 'sector2', o.sector2, 'geo5', o.geo5,
      'says_url', case when o.lit = 'q' then o.url end,
      'activity', o.activity, 'signals', to_jsonb(o.signals),
      'deals_now', o.deals_now, 'deals_prev', o.deals_prev, 'led_now', o.led_now)
      order by case when (select v2 from prm) then case o.lit when 'gold' then 1 when 'green' then 1 when 'blue' then 3 when 'q' then 4 when 'red' then 5 else 6 end
                    else case o.lit when 'gold' then 1 when 'green' then 2 when 'blue' then 3 when 'q' then 4 when 'red' then 5 else 6 end end,
               o.pts desc, o.stage2 desc, o.display_name, o.firm_id)
    from res o where p_slug is not null or o.lit is not null), '[]'::jsonb))
$function$
$fn$;
end
$mig$;

do $mig$
begin
  if to_regprocedure('public.report_paid(uuid)') is null or to_regclass('public.ready_reports') is null then
    raise notice 'report_paid not present, skipping'; return;
  end if;
  execute $fn$
create or replace function public.report_firms_save(p_report uuid, p_firms jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $body$
declare cur jsonb; clean jsonb;
begin
  if auth.uid() is null or coalesce(jsonb_typeof(p_firms), '') <> 'object' or jsonb_typeof(p_firms->'rows') is distinct from 'array'
     or jsonb_typeof(p_firms->'fit') is distinct from 'number' or (p_firms->>'fit')::numeric < 0 then return null; end if;
  if not exists (select 1 from ready_reports r where r.id = p_report and r.user_id = auth.uid() and r.status = 'done' and r.result is not null)
     or not coalesce(report_paid(p_report), false) then return null; end if;
  clean := jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('slug', left(q.x->>'slug', 120), 'name', left(coalesce(q.x->>'name', q.x->>'slug'), 80)) order by q.i)
                        from (select x, i from jsonb_array_elements(p_firms->'rows') with ordinality t(x, i)
                               where jsonb_typeof(x) = 'object' and coalesce(x->>'slug', '') <> '' order by i limit 5) q), '[]'::jsonb),
    'avatars', coalesce((select jsonb_agg(left(q.x #>> '{}', 80) order by q.i)
                           from (select x, i from jsonb_array_elements(case when jsonb_typeof(p_firms->'avatars') = 'array' then p_firms->'avatars' else '[]'::jsonb end) with ordinality t(x, i)
                                  where jsonb_typeof(x) = 'string' order by i limit 4) q), '[]'::jsonb),
    'fit', least(100000, floor((p_firms->>'fit')::numeric))::int);
  update ready_reports r set result = jsonb_set(r.result, '{job,firms}', clean, true)
    where r.id = p_report and r.user_id = auth.uid() and jsonb_typeof(r.result->'job') = 'object' and (r.result->'job'->'firms') is null;
  select r.result->'job'->'firms' into cur from ready_reports r where r.id = p_report and r.user_id = auth.uid();
  return cur;
end
$body$;
$fn$;
  execute 'revoke all on function public.report_firms_save(uuid, jsonb) from public, anon';
  execute 'grant execute on function public.report_firms_save(uuid, jsonb) to authenticated, service_role';
end
$mig$;

drop function if exists public._mi_rows_v2(jsonb, text);
