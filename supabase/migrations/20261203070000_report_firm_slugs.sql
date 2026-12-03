-- Investor names on the report become links to the firms we hold (founder, 3 Dec: "investor names in competitors should be active and open
-- investor page in a new window", and the same for those who tried before). One new read-only function; nothing existing changes.
-- Applied to the live database by the PM on 3 Dec. It answers { "<lower-case name>": "<slug>" } for listed firms only, and only when
-- exactly one listed firm carries that name (display name or short name), so a name never opens the wrong firm. Names and slugs of listed
-- firms are public on the site already. Signed-in callers only; at most 60 names a call.
do $wrap$
begin
  if to_regclass('public.firm_summary') is null then raise notice 'firm_summary is not present, skipping'; return; end if;
  execute $fn$
create or replace function public.report_firm_slugs(p_names text[]) returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp' as $body$
  with asked as (select distinct lower(btrim(n)) as k from unnest((coalesce(p_names, '{}'::text[]))[1:60]) n where btrim(coalesce(n, '')) <> ''),
  hit as (
    select a.k, min(f.slug) as slug, count(distinct f.firm_id) as n
    from asked a join firm_summary f on f.listed and f.slug is not null and (lower(f.display_name) = a.k or lower(f.short_name) = a.k)
    group by a.k)
  select case when auth.uid() is null then null else coalesce((select jsonb_object_agg(k, slug) from hit where n = 1), '{}'::jsonb) end
$body$
$fn$;
  execute 'revoke all on function public.report_firm_slugs(text[]) from public, anon';
  execute 'grant execute on function public.report_firm_slugs(text[]) to authenticated, service_role';
end
$wrap$;
