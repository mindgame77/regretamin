-- Round 4 (founder, 29 Nov 2026 15:24): "N more firms that fit" before the research counts only firms the page can show.
-- The page no longer shows the "knows your sector" (tier feedback) and "long shots" (tier long) groups, but the count saved on
-- reports made before counted them. ready_picks_more(report) answers the right number for the founder's own report: the firms
-- held back for the research (every pick after the first 2 the report shows), without those two groups. Read-only: no log, no
-- opening, no charge. NOT applied to the live database before the PM review.
do $wrapmore$
begin
  if to_regclass('public.ready_report_picks') is null or to_regclass('public.ready_reports') is null then
    raise notice 'ready tables not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.ready_picks_more(p_report uuid)
returns integer
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
select count(*)::int
  from ready_report_picks p
  cross join lateral jsonb_array_elements(coalesce(p.picks->'firms', '[]'::jsonb)) with ordinality as e(x, i)
 where p.report_id = p_report and p.user_id = auth.uid() and auth.uid() is not null
   and e.i > 2 and coalesce(e.x->>'tier', '') not in ('feedback', 'long', 'held')
$body$$fn$;
  execute 'revoke all on function public.ready_picks_more(uuid) from public, anon';
  execute 'grant execute on function public.ready_picks_more(uuid) to authenticated, service_role';
  execute 'comment on function public.ready_picks_more(uuid) is ''Am I ready to pitch: how many firms the research will add that the page can show (not knows-your-sector, long shots or competitor holders). The owner only. Read-only.''';
end
$wrapmore$;
