-- Founder, 3 Dec: "we have way more VC firms". The VC firms number on the home page is every listed firm we hold (firm_summary.listed,
-- the firms of the Investors list: 7,025 on 3 Dec), not only the firms the map counts (5,099: a place on the map and a deal since 2021).
-- Only firms.n changes. firms.week stays "firms whose first counted deal was added in the last 7 days": firm_summary.added is rewritten
-- when the table is rebuilt, so it cannot say when a firm was added. Applied to live by the PM on 3 Dec.
do $wrapci$
begin
  if to_regclass('public.v2_deals') is null or to_regclass('public.v2_legal_items') is null or to_regclass('public.v2_map_counted_places') is null or to_regclass('public.firm_summary') is null then
    raise notice 'tables for the home page counts are not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.v2_home_counts() returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp' set statement_timeout to '15s' as $body$
with d as materialized (
  select d.startup_id, d.firm_id, d.created_at
  from v2_deals d
  where d.is_current and d.shown
    and d.firm_id in (select firm_id from v2_map_counted_places where region is not null)
    and d.deal_date >= date '2021-01-01' and d.deal_date <= current_date
),
st as materialized (select startup_id, min(created_at) first_at from d group by 1),
fm as materialized (select firm_id, min(created_at) first_at from d group by 1),
lg as materialized (
  select created_at from v2_legal_items
  where is_current and not coalesce(archived, false) and not coalesce(nothing_found, false) and not coalesce(lead_only, false)
)
select jsonb_build_object(
  'deals',    jsonb_build_object('n', (select count(*) from d),  'week', (select count(*) from d  where created_at > now() - interval '7 days')),
  'firms',    jsonb_build_object('n', (select count(*) from firm_summary where listed), 'week', (select count(*) from fm where first_at > now() - interval '7 days')),
  'startups', jsonb_build_object('n', (select count(*) from st), 'week', (select count(*) from st where first_at   > now() - interval '7 days')),
  'cases',    jsonb_build_object('n', (select count(*) from lg), 'week', (select count(*) from lg where created_at > now() - interval '7 days')),
  'at', now());
$body$;
$fn$;
  execute $c$comment on function public.v2_home_counts() is 'Home page numbers and how many were added to our database in the last 7 days. Counts only. VC firms = every listed firm (firm_summary.listed), the same firms the Investors list holds; deals equal the map headline. Read through /api/home-counts (kept 15 minutes). See project doc claude/home-counts.md.'$c$;
  execute 'revoke all on function public.v2_home_counts() from public';
  execute 'grant execute on function public.v2_home_counts() to anon, authenticated, service_role';
end
$wrapci$;
