-- The four numbers on the new home page (/home-new/), and how many of each were added in the last 7 days. Founder, 3 Dec.
-- A NEW read-only function. Nothing that exists is changed. It returns counts only: no names, no ids, no rows.
-- Full description for people and bots: project doc claude/home-counts.md.
--
--   deals     one firm's part in one round, exactly the deals the map counts: v2_deals that are is_current and shown, of a firm that is on
--             the map with a region (v2_map_counted_places), dated from 1 Jan 2021 to today. Same number as the map headline
--             (v2_map_summary totals.world.deals).
--   firms     the firms in those deals. Same number as the map headline (totals.world.firms).
--   startups  the startups in those deals.
--   cases     legal cases we found: v2_legal_items that are is_current and not archived, leaving out "we looked and found nothing" lines
--             (nothing_found) and unconfirmed leads (lead_only).
--   week      added to OUR database in the last 7 days (created_at), not "happened in the last 7 days". For a firm or a startup: its first
--             counted deal was added in the last 7 days.
--
-- The page does not call this directly: /api/home-counts reads it and keeps the answer for 15 minutes, so a visit does not cost a count.
do $wrapci$
begin
  if to_regclass('public.v2_deals') is null or to_regclass('public.v2_legal_items') is null or to_regclass('public.v2_map_counted_places') is null then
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
  'firms',    jsonb_build_object('n', (select count(*) from fm), 'week', (select count(*) from fm where first_at   > now() - interval '7 days')),
  'startups', jsonb_build_object('n', (select count(*) from st), 'week', (select count(*) from st where first_at   > now() - interval '7 days')),
  'cases',    jsonb_build_object('n', (select count(*) from lg), 'week', (select count(*) from lg where created_at > now() - interval '7 days')),
  'at', now());
$body$;
$fn$;
  execute $c$comment on function public.v2_home_counts() is 'Home page numbers (deals, firms, startups, legal cases) and how many were added to our database in the last 7 days. Counts only. Deals and firms equal the map headline. Read through /api/home-counts (kept 15 minutes). See project doc claude/home-counts.md.'$c$;
  execute 'revoke all on function public.v2_home_counts() from public';
  execute 'grant execute on function public.v2_home_counts() to anon, authenticated, service_role';
end
$wrapci$;
