-- My investors, step 4: Save (bookmark and cross), saved firms that are not on the list, and search for any listed firm. All new objects.
--   mi_saves   (table)            the startup's saves: startup, firm, state 'saved' or 'crossed'. Closed to writes; the owner can read.
--   mi_save(report, slug, state)  save, cross, or clear ('saved' | 'crossed' | null). Owner of a paid report only. Returns {slug, state}.
--   mi_saves(report)              the startup's saves and, for saved firms that are NOT on its list, their row (numbers, no light), in one call.
--   mi_find(report, q)            search by name over every listed firm, in one call: the numbers, and the light only when the firm is on the list.
--   _mi_rows_for(cfg, slugs)      the engine's row query (a copy of _mi_rows in 20261130180000) for a given set of firms only. It reads the
--                                 deals of those firms alone, so it can answer fast where _mi_rows reads every deal (about 30 s on live,
--                                 measured 30 Nov, for one firm or for all of them). A test keeps the two the same row for row.
-- Saves belong to the startup (mi_startups, one per user and name), not to a report, so a new deck version keeps them. They go when the startup
-- goes (on delete cascade: the account, or the forget trigger's first rule) and stay when only the facts are cleared.
-- Same gate as mi_list: the owner of a report whose 15-credit research is paid (_mi_report). Existing objects are not changed.
do $wrapsv$
begin
  if to_regclass('public.mi_startups') is null or to_regprocedure('public._mi_rows(jsonb, text)') is null
     or to_regprocedure('public._mi_startup(uuid)') is null or to_regprocedure('public._mi_report(uuid)') is null
     or to_regclass('public.firm_summary') is null then
    raise notice 'my investors save: a table or function it needs is not present, skipping';
    return;
  end if;

  execute $t$create table if not exists public.mi_saves (
    startup_id uuid not null references public.mi_startups(id) on delete cascade,
    firm_id bigint not null,
    state text not null check (state in ('saved', 'crossed')),
    updated_at timestamptz not null default now(),
    primary key (startup_id, firm_id))$t$;
  execute 'alter table public.mi_saves enable row level security';
  execute 'drop policy if exists mi_saves_owner_select on public.mi_saves';
  execute 'create policy mi_saves_owner_select on public.mi_saves for select to authenticated using (exists (select 1 from public.mi_startups s where s.id = startup_id and s.user_id = auth.uid()))';
  execute 'revoke all on public.mi_saves from public, anon, authenticated';
  execute 'grant select on public.mi_saves to authenticated';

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
      'activity', o.activity, 'signals', to_jsonb(o.signals))
      order by array_position(p_slugs, o.slug))
    from res o), '[]'::jsonb))
$body$$fn$;
  execute 'revoke all on function public._mi_rows_for(jsonb, text[]) from public, anon, authenticated';

  -- The startup of a report WITHOUT making it, for reads. Null unless the gate passes and the startup exists.
  execute $fn$
create or replace function public._mi_startup_read(p_report uuid)
returns uuid
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select s.id from mi_startups s, (select public._mi_report(p_report) as r) x
   where x.r is not null and s.user_id = auth.uid() and s.name_key = lower(btrim(coalesce(x.r->'company'->>'name', ''))) and s.name_key <> ''
$body$$fn$;
  execute 'revoke all on function public._mi_startup_read(uuid) from public, anon, authenticated';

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
  return jsonb_build_object('slug', p_slug, 'state', p_state);
end
$body$$fn$;
  execute 'revoke all on function public.mi_save(uuid, text, text) from public, anon';
  execute 'grant execute on function public.mi_save(uuid, text, text) to authenticated, service_role';
  execute 'comment on function public.mi_save(uuid, text, text) is ''My investors: save, cross or clear one firm for the report''''s startup (saved, crossed, null). Owner of a paid report only.''';

  execute $fn$
create or replace function public.mi_saves(p_report uuid)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '30s'
as $body$
  with r as (select public._mi_report(p_report) as r),
  sv as (
    select fs.slug, v.state, v.updated_at
      from mi_saves v join firm_summary fs on fs.firm_id = v.firm_id and fs.listed
     where v.startup_id = public._mi_startup_read(p_report)),
  rw as (
    select public._mi_rows_for(public._mi_cfg(r.r), array(select slug from sv where state = 'saved' order by updated_at desc, slug))->'firms' as f
      from r where r.r is not null and exists (select 1 from sv where state = 'saved'))
  select case when (select r from r) is null then null else jsonb_build_object(
    'saves', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'state', state) order by updated_at desc, slug) from sv), '[]'::jsonb),
    'extra', coalesce((select jsonb_agg(e) from rw, jsonb_array_elements(rw.f) e where e->>'light' is null), '[]'::jsonb)) end
$body$$fn$;
  execute 'revoke all on function public.mi_saves(uuid) from public, anon';
  execute 'grant execute on function public.mi_saves(uuid) to authenticated, service_role';
  execute 'comment on function public.mi_saves(uuid) is ''My investors: the startup''''s saves, and the rows (numbers, no light) of saved firms that are not on its list. Same gate as mi_list. Read-only.''';

  -- The query has no % _ or backslash in it: a name never has one, and it keeps the pattern plain.
  execute $fn$
create or replace function public.mi_find(p_report uuid, p_q text)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '30s'
as $body$
  with r as (select public._mi_report(p_report) as r),
  q as (select btrim(regexp_replace(coalesce(p_q, ''), '[%_\\]', '', 'g')) as q),
  hit as (
    select fs.slug, row_number() over (order by (lower(fs.display_name) like lower(q.q) || '%') desc, fs.deals desc nulls last, fs.display_name, fs.firm_id) as n
      from firm_summary fs, q
     where fs.listed and length(q.q) between 2 and 60 and fs.display_name ilike '%' || q.q || '%')
  select case when (select r from r) is null then null
              else jsonb_build_object('firms', coalesce(public._mi_rows_for(public._mi_cfg((select r from r)), array(select slug from hit where n <= 12 order by n))->'firms', '[]'::jsonb)) end
$body$$fn$;
  execute 'revoke all on function public.mi_find(uuid, text) from public, anon';
  execute 'grant execute on function public.mi_find(uuid, text) to authenticated, service_role';
  execute 'comment on function public.mi_find(uuid, text) is ''My investors: search by name over every listed firm, in one call: the numbers, and the light only when the firm is on the startup''''s list. Same gate as mi_list. Read-only.''';
end
$wrapsv$;
