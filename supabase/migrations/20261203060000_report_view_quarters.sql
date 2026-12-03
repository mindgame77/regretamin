-- The ask chart becomes a line of quarterly averages (founder, 3 Dec), and a cheque is not a round (founder, 3 Dec; docs/FIELD_RULES.md).
-- Applied to the live database by the PM on 3 Dec with the founder's yes. Same function as 20261203030000_report_view_points.sql; three changes:
--   1. Rounds with one investor are left out when the amount is under $500K or equals that firm's own cheque. This is a safety net for the
--      report's numbers (ask chart and "founders who raised"); it hides nothing in v2_deals.
--   2. rounds.quarters = [[first day of the quarter, rounds in it, average amount], ...] over the same rounds.
--   3. rounds.points holds the newest 1000 rounds (was 400), so every dot of a 24-month window is drawn. Read-only.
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
declare res jsonb; raw text; stg text; rounds_of text[]; sec text; msec text; topline jsonb; fit int; peers jsonb; rd jsonb; letter text;
begin
  if auth.uid() is null then return null; end if;
  select r.result into res from ready_reports r where r.id = p_report and r.user_id = auth.uid() and r.status = 'done' and r.result is not null;
  if res is null or not coalesce(report_paid(p_report), false) then return null; end if;
  raw := lower(btrim(coalesce(nullif(res->'read'->>'stage_read', ''), res->'company'->>'stage', res->'research'->>'stage', '')));
  stg := case
    when raw like 'pre%' or raw = 'idea' then 'Pre-seed'
    when raw like 'seed%' then 'Seed'
    when raw ~ '^series\s*[a-b]\y' then 'Series ' || upper(substring(raw from '^series\s*([a-b])'))
    when raw ~ '^series\s*[c-l]\y' then 'Series C+'
    when raw like 'growth%' then 'Growth'
    else null end;
  rounds_of := case when stg is null then null
                    when stg = 'Series C+' then array['Series C','Series D','Series E','Series F','Series G','Series H','Series I','Series J','Series K','Series L']
                    else array[stg] end;
  sec := nullif(btrim(coalesce(res->'company'->>'sector', '')), '');
  select min(sc.name) into msec from v2_startup_sectors ss join v2_sector sc using (sector_id) where ss.is_current and ss.industry_name = sec;
  if stg is not null then
    -- the live map headline: the same function, the whole world, the last 5 years
    topline := (v2_map_summary((current_date - interval '5 years')::date, current_date, array[stg], case when msec is null then null else array[msec] end)->'totals'->'world'->'firms');
  end if;
  select count(*) into fit from jsonb_array_elements(coalesce(_mi_rows(_mi_cfg(res), null)->'firms', '[]'::jsonb)) f where f->>'light' in ('gold', 'green');
  if stg is not null then
    with sc as (select distinct startup_id from v2_startup_sectors where is_current and industry_name = sec),
    anysec as (select exists (select 1 from sc) as ok),
    rr5 as (
      select coalesce(d.event_id::text, 'd' || d.deal_id::text) as k, max(d.startup_id) as startup_id,
             max(d.round_amount) filter (where d.deal_date >= current_date - 730) as amt24, max(d.round_amount) as amt60, max(d.deal_date) as dt
      from v2_deals d cross join anysec a
      where d.shown and d.deal_date >= (current_date - interval '60 months')::date and d.round::text = any(rounds_of)
        and d.round_amount > 0 and d.amount_currency = 'USD' and (not a.ok or d.startup_id in (select startup_id from sc))
      group by 1
      -- a cheque is not a round (docs/FIELD_RULES.md, v2_deals): one investor, and the amount is under $500K or is that firm's own cheque
      having not (count(distinct d.firm_id) = 1 and (max(d.round_amount) < 500000 or bool_or(d.firm_amount is not null and d.firm_amount = d.round_amount)))),
    win as (select case when count(amt24) >= 10 then 24 else 60 end as months from rr5),
    rr as (select r.k, r.startup_id, r.dt, case when w.months = 24 then r.amt24 else r.amt60 end as amt from rr5 r cross join win w where w.months = 60 or r.amt24 is not null),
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
      'cos', coalesce((select jsonb_agg(u.known) from (select known from ff where fact = 'past_job' and known is not null group by known order by count(distinct startup_id) desc, known limit 3) u), '[]'::jsonb)),
      (select jsonb_build_object('n', count(*), 'p25', percentile_cont(0.25) within group (order by amt), 'p50', percentile_cont(0.5) within group (order by amt),
         'p75', percentile_cont(0.75) within group (order by amt), 'p90', percentile_cont(0.9) within group (order by amt),
         'amounts', (select coalesce(jsonb_agg(x.amt order by x.amt), '[]'::jsonb) from (select amt from rr order by amt limit 400) x), 'points', (select coalesce(jsonb_agg(jsonb_build_array(x.dt, x.amt) order by x.dt), '[]'::jsonb) from (select dt, amt from rr order by dt desc limit 1000) x),
         'quarters', (select coalesce(jsonb_agg(jsonb_build_array(q.q, q.n, q.av) order by q.q), '[]'::jsonb) from (select date_trunc('quarter', dt)::date as q, count(*) as n, round(avg(amt)) as av from rr group by 1) q),
         'months', (select months from win)) from rr)
    into peers, rd;
  end if;
  return jsonb_build_object('v', 2, 'stage', stg, 'sector', sec, 'map_sector', msec, 'topline', topline, 'fit', fit, 'peers', peers, 'rounds', case when coalesce((rd->>'n')::int, 0) > 0 then rd end);
end
$body$
$fn$;
  execute 'revoke all on function public.report_view_numbers(uuid) from public, anon';
  execute 'grant execute on function public.report_view_numbers(uuid) to authenticated, service_role';
end
$wrapci$;
