-- My investors: the filters on a startup's tab, and a saved firm joining "My firms" (1 Dec 2026).
-- 1. mi_filter(report, slugs, filters): of the firms the tab shows, the ones that pass the live Investors list's six filters (Region, Industries,
--    Investment stages, Investor status, Signals, Deals this year). The rules are the live list's own (firm_directory_page_v5, its "scored" and "m"
--    parts), copied as they are. KEEP IN STEP with firm_directory_page_v5. Read-only (STABLE, writes nothing). Same gate as mi_list.
-- 2. mi_save (my own function) also calls watch_fund(slug) when a firm is saved, so it shows in "My firms" (the watchlist). watch_fund and my_firms
--    are not changed. A refusal from watch_fund never stops the save. Un-saving leaves "My firms" alone.
-- Additive: one new function, one function of mine replaced. No table, no data.
do $wrapfilter$
begin
  if to_regprocedure('public._mi_report(uuid)') is null or to_regclass('public.firm_summary') is null or to_regclass('public.v2_firm_signals') is null
     or to_regclass('public.v2_map_firm_places') is null or to_regprocedure('public.mi_save(uuid, text, text)') is null then
    raise notice 'my investors filters: prerequisites not present, skipping';
    return;
  end if;

  execute $fn$
create or replace function public.mi_filter(p_report uuid, p_slugs text[], p_region text[], p_map_region text[], p_industry text[], p_stage text[],
                                            p_status text[], p_signals text[], p_deals_year text)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '30s'
as $body$
  with prm as (
    select extract(year from current_date)::int as y,
           extract(year from current_date)::int - case when extract(month from current_date) < 6 then 1 else 0 end as y0,
           coalesce((select array_agg(distinct btrim(t)) from unnest(coalesce(p_region, '{}'::text[])) t where btrim(coalesce(t, '')) <> ''), '{}') as regions,
           coalesce((select array_agg(distinct btrim(t)) from unnest(coalesce(p_map_region, '{}'::text[])) t where btrim(coalesce(t, '')) <> ''), '{}') as mregions,
           coalesce((select array_agg(distinct lower(btrim(t))) from unnest(coalesce(p_industry, '{}'::text[])) t where btrim(coalesce(t, '')) <> ''), '{}') as industries,
           coalesce((select array_agg(distinct lower(btrim(t))) from unnest(coalesce(p_stage, '{}'::text[])) t where btrim(coalesce(t, '')) <> ''), '{}') as stages,
           coalesce((select array_agg(distinct btrim(t)::int) from unnest(coalesce(p_status, '{}'::text[])) t where btrim(coalesce(t, '')) ~ '^[0-3]$'), '{}') as ranks,
           coalesce((select array_agg(distinct btrim(t)) from unnest(coalesce(p_signals, '{}'::text[])) t
                      where btrim(coalesce(t, '')) in ('up', 'down', 'top', 'chain', 'lead', 'spec', 'fund')), '{}') as signals,
           case when p_deals_year in ('lt5', '5', '10', '25') then p_deals_year end as dy
  ),
  scored as (
    select s.slug, s.deals, s.investments, s.researched,
           (select count(*) from unnest(s.dated_dates) x where extract(year from x) between prm.y0 and prm.y)::int as deals_this_year,
           s.firm_id, s.region, s.industry_labels, s.stage_labels, g.signals, g.deals_now
      from firm_summary s left join v2_firm_signals g on g.firm_id = s.firm_id, prm
     where s.listed and s.slug = any((coalesce(p_slugs, '{}'::text[]))[1:800])
       and (cardinality(prm.mregions) = 0 or s.firm_id in (select mp.firm_id from v2_map_firm_places mp where mp.region = any(prm.mregions) or (mp.region is null and 'Not disclosed' = any(prm.mregions))))
       and (cardinality(prm.signals) = 0 or coalesce(g.signals, '{}'::text[]) @> prm.signals)
       and (prm.dy is null or case prm.dy when 'lt5' then coalesce(g.deals_now, 0) < 5 when '5' then coalesce(g.deals_now, 0) >= 5 when '10' then coalesce(g.deals_now, 0) >= 10 else coalesce(g.deals_now, 0) >= 25 end)
       and (cardinality(prm.regions) = 0 or s.region = any(prm.regions))
       and (cardinality(prm.industries) = 0 or exists (select 1 from unnest(s.industry_labels) x where lower(x) = any(prm.industries)))
       and (cardinality(prm.stages) = 0 or exists (select 1 from unnest(s.stage_labels) x where lower(x) = any(prm.stages)))
  )
  select case when public._mi_report(p_report) is null then null else jsonb_build_object('slugs', coalesce((
    select jsonb_agg(z.slug order by z.slug) from scored z, prm
     where cardinality(prm.ranks) = 0
        or (case when z.deals_this_year >= 3 then 3 when z.deals_this_year >= 1 then 2 when z.deals > 0 or z.investments > 0 or z.researched then 1 else 0 end) = any(prm.ranks)
  ), '[]'::jsonb)) end
$body$$fn$;
  execute 'revoke all on function public.mi_filter(uuid, text[], text[], text[], text[], text[], text[], text[], text) from public, anon';
  execute 'grant execute on function public.mi_filter(uuid, text[], text[], text[], text[], text[], text[], text[], text) to authenticated, service_role';
  execute 'comment on function public.mi_filter(uuid, text[], text[], text[], text[], text[], text[], text[], text) is ''My investors: which of the given firms pass the live list''''s six filters. Same rules as firm_directory_page_v5. Same gate as mi_list. Read-only.''';

  execute $fn$
create or replace function public.mi_save(p_report uuid, p_slug text, p_state text)
returns jsonb
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; fid bigint;
begin
  if p_state is not null and p_state not in ('saved', 'crossed') then return jsonb_build_object('error', 'state'); end if;
  sid := public._mi_startup(p_report);
  if sid is null then return null; end if;
  select firm_id into fid from firm_summary where slug = p_slug and listed;
  if fid is null then return jsonb_build_object('error', 'firm'); end if;
  if p_state is null then
    delete from mi_saves where startup_id = sid and firm_id = fid;
  else
    insert into mi_saves (startup_id, firm_id, state) values (sid, fid, p_state)
      on conflict (startup_id, firm_id) do update set state = excluded.state, updated_at = now();
  end if;
  -- "My firms" (the account's saved firms) is the watchlist, filled by watch_fund(slug): a firm saved on a startup's tab is saved there too.
  -- It is the call the firm page's Save button makes, so My firms works exactly as before. Saving here never fails because of it.
  -- Un-saving or crossing out here leaves My firms alone (the person may have saved the firm on its own page).
  if p_state = 'saved' and to_regprocedure('public.watch_fund(text)') is not null then
    begin
      perform public.watch_fund(p_slug);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('slug', p_slug, 'state', p_state);
end
$body$$fn$;
  execute 'revoke all on function public.mi_save(uuid, text, text) from public, anon';
  execute 'grant execute on function public.mi_save(uuid, text, text) to authenticated, service_role';
end
$wrapfilter$;
