-- People you know: where each firm on "Investors I know" is based (17 Dec 2026). One small read for the caller's own firms.
-- New: li_places. Guarded: a database without the kept list (CI) skips it.
do $guard$
begin
  if to_regclass('public.li_matches') is null then raise notice 'people_you_know_places: skipped'; return; end if;
  execute $sql$
create or replace function public.li_places()
returns table (firm_slug text, city text, state text, country text)
language sql stable security definer set search_path = public as $f$
  select distinct f.slug::text, f.hq_city::text, f.hq_state::text, f.hq_country::text
  from li_matches m join v2_firms f on f.firm_id = m.firm_id
  where m.user_id = auth.uid()
$f$;
revoke all on function public.li_places() from public, anon;
grant execute on function public.li_places() to authenticated;
  $sql$;
end
$guard$;
