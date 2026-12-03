-- Onboarding step 2: the numbers the new report page needs that are not stored on the report. One read function, owner only,
-- and only for a report paid as 'full' (taken from credit_log through _ready_charged, never from a field the owner can edit).
-- NOT applied to the live database: the PM applies it. Read-only; nothing existing changes.
--
--   topline  how many firms we know of that invested in this sector at this stage in the last 5 years. It is the number the
--            live map headline shows, from the same function (v2_map_summary, totals.world.firms), asked for the report's
--            stage and the map sector the report's field belongs to. The map groups the fine fields into wider sectors
--            ("Digital health" and "Medtech" are both "Health"), so this count is for the wider sector. No filter of our own.
--   fit      gold plus green firms of the report's own Investors list (the same rows the Investors page shows), nothing else.
--            Never the number of all firms on the list (claude/my-investors-rules.md).
--   peers    what the founders of the rounds the ask chart shows had. The same rounds as v2_ready_research.rounds (same stage,
--            same sector, USD, 24 months, or 60 months when 24 hold fewer than 10), every round counted: no amount threshold.
do $wrapci$
begin
  if to_regclass('public.v2_deals') is null or to_regclass('public.v2_startup_sectors') is null or to_regclass('public.v2_sector') is null
     or to_regclass('public.v2_founder_facts') is null or to_regclass('public.v2_founder_org_aliases') is null
     or to_regprocedure('public.v2_map_summary(date, date, text[], text[])') is null
     or to_regprocedure('public._mi_rows(jsonb, text)') is null or to_regprocedure('public._mi_cfg(jsonb)') is null
     or to_regprocedure('public.report_paid(uuid)') is null then
    raise notice 'tables or functions for the report view are not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.report_view_numbers(p_report uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp' set statement_timeout to '60s' as $body$
declare res jsonb; stg text; sec text; msec text; topline jsonb; fit int; peers jsonb;
begin
  if auth.uid() is null then return null; end if;
  select r.result into res from ready_reports r where r.id = p_report and r.user_id = auth.uid() and r.status = 'done' and r.result is not null;
  if res is null or not coalesce(report_paid(p_report), false) then return null; end if;
  stg := case when lower(coalesce(nullif(res->'research'->>'stage', ''), res->'company'->>'stage', '')) like 'pre%' then 'Pre-seed' else 'Seed' end;
  sec := nullif(btrim(coalesce(res->'company'->>'sector', '')), '');
  select min(sc.name) into msec from v2_startup_sectors ss join v2_sector sc using (sector_id) where ss.is_current and ss.industry_name = sec;
  -- the live map headline: the same function, the whole world, the last 5 years
  topline := (v2_map_summary((current_date - interval '5 years')::date, current_date, array[stg], case when msec is null then null else array[msec] end)->'totals'->'world'->'firms');
  select count(*) into fit from jsonb_array_elements(coalesce(_mi_rows(_mi_cfg(res), null)->'firms', '[]'::jsonb)) f where f->>'light' in ('gold', 'green');
  with sc as (select distinct startup_id from v2_startup_sectors where is_current and industry_name = sec),
  anysec as (select exists (select 1 from sc) as ok),
  rr5 as (
    select coalesce(d.event_id::text, 'd' || d.deal_id::text) as k, max(d.startup_id) as startup_id,
           count(*) filter (where d.deal_date >= current_date - 730) as n24
    from v2_deals d cross join anysec a
    where d.shown and d.deal_date >= (current_date - interval '60 months')::date and d.round = stg
      and d.round_amount > 0 and d.amount_currency = 'USD' and (not a.ok or d.startup_id in (select startup_id from sc))
    group by 1),
  win as (select case when count(*) filter (where n24 > 0) >= 10 then 24 else 60 end as months from rr5),
  rr as (select r.* from rr5 r cross join win w where w.months = 60 or r.n24 > 0),
  fo as (select distinct r.startup_id, f.founder_id from rr r join v2_founder_facts f on f.startup_id = r.startup_id and f.fact = 'role'),
  ff as (
    select fo.startup_id, f.fact, f.value, a.name as known
    from fo join v2_founder_facts f on f.founder_id = fo.founder_id and f.fact in ('past_job', 'university', 'founded_before')
    left join v2_founder_org_aliases a on a.value_norm = f.value_norm and a.kind = case f.fact when 'university' then 'uni' when 'past_job' then 'co' end)
  select jsonb_build_object(
    'rounds', (select count(*) from rr), 'months', (select months from win),
    'known', (select count(distinct startup_id) from fo),
    'uni', (select count(distinct startup_id) from ff where fact = 'university' and known is not null),
    'co', (select count(distinct startup_id) from ff where fact = 'past_job' and known is not null),
    'built', (select count(distinct startup_id) from ff where fact = 'founded_before' and value ilike 'yes:%'),
    'unis', coalesce((select jsonb_agg(u.known) from (select known from ff where fact = 'university' and known is not null group by known order by count(distinct startup_id) desc, known limit 3) u), '[]'::jsonb),
    'cos', coalesce((select jsonb_agg(u.known) from (select known from ff where fact = 'past_job' and known is not null group by known order by count(distinct startup_id) desc, known limit 3) u), '[]'::jsonb))
  into peers;
  return jsonb_build_object('v', 1, 'stage', stg, 'sector', sec, 'map_sector', msec, 'topline', topline, 'fit', fit, 'peers', peers);
end
$body$
$fn$;
  execute 'revoke all on function public.report_view_numbers(uuid) from public, anon';
  execute 'grant execute on function public.report_view_numbers(uuid) to authenticated, service_role';
end
$wrapci$;
