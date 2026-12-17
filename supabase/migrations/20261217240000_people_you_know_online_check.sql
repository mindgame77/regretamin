-- People you know: only confirmed people are shown, and the rest are checked online (17 Dec 2026, Olexi's rules).
-- Plan: claude/plans/people-you-know-build.md.
--   In our database (same profile link)                       -> shown.
--   Their LinkedIn company is one of our firms (name or nickname) -> shown.
--   A founder found by company name: one of the founders we hold -> shown; we hold the founders and it is not them -> not shown.
--   Everything else (a founder we cannot confirm, a firm name two of our firms carry) -> checked on the web by /api/li-check;
--     shown only when the check says yes. No yellow, no "not sure".
-- New: table li_checks (the answers, per account), li_todo (who still needs a check), li_verdicts (save answers).
-- Replaced bodies of this feature's own functions: li_people, li_delete. Nothing else changes.
-- Guarded: a database without the people tables (CI) skips it.

do $guard$
begin
  if to_regclass('public.li_connections') is null or to_regclass('public.v2_founders') is null then
    raise notice 'people_you_know_online_check: skipped';
    return;
  end if;
  execute $sql$
create table if not exists public.li_checks (
  user_id uuid not null references auth.users(id) on delete cascade,
  li_slug text not null,
  kind text not null check (kind in ('founder', 'works')),
  target_id bigint not null,
  status text not null check (status in ('yes', 'no', 'unknown')),
  source_url text,
  checked_at timestamptz not null default now(),
  primary key (user_id, li_slug, kind, target_id));
alter table public.li_checks enable row level security;
revoke all on public.li_checks from public, anon, authenticated;

create or replace function public.li_delete() returns void
language plpgsql security definer set search_path = public as $f$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'sign in first'; end if;
  delete from li_connections where user_id = u;
  delete from li_uploads where user_id = u;
  delete from li_checks where user_id = u;
end $f$;

-- The caller's people who still need a check on the web, a few at a time. Each item: the person, what their LinkedIn says,
-- and the startup or firm to check them against. Nothing once the account has 1,000 answers (a safety limit).
create or replace function public.li_todo(p_limit int default 4) returns jsonb
language sql stable security definer set search_path = public as $f$
  with c as (select * from li_connections where user_id = auth.uid() and li_slug is not null),
  firms as (
    select f.firm_id, f.display_name::text name, f.website_url::text site,
           lower(trim(f.display_name)) n1, nullif(lower(trim(f.short_name)), '') n2,
           f.display_name ~* '\m(capital|ventures?|partners?|vc|funds?|seed|invest\w*|angels?|accelerator|equity|kapital|venture)\M' fundlike
    from v2_firms f join v2_firm_live fl on fl.firm_id = f.firm_id
    where coalesce(f.archived, false) = false),
  fn as (select n, count(distinct firm_id) k from (select firm_id, n1 n from firms union select firm_id, n2 from firms where n2 is not null) z group by 1),
  ours as (
    select c.id, r.firm_id
    from c join v2_people p on li_slug(p.linkedin_url_norm) = c.li_slug and coalesce(p.archived, false) = false
           join v2_person_firm_roles r on r.person_id = p.person_id and coalesce(r.archived, false) = false and r.left_year is null),
  st as (
    select distinct on (s.startup_id) s.startup_id, s.startup_name::text sname, li_company_norm(s.startup_name) sn, s.domain::text site
    from v2_startups s where coalesce(s.archived, false) = false order by s.startup_id),
  backed as (select distinct d.startup_id from v2_deals d join firms fi on fi.firm_id = d.firm_id where coalesce(d.archived, false) = false),
  known as (select distinct ff.startup_id from v2_founder_facts ff where ff.startup_id is not null),
  cand as (
    select c.li_slug slug, c.full_name person, c.position title, c.company, 'founder'::text kind, st.startup_id target_id, st.sname target, st.site
    from c join st on st.sn = c.company_norm join backed b on b.startup_id = st.startup_id
    where c.is_founder and not exists (select 1 from known k where k.startup_id = st.startup_id)
    union all
    select c.li_slug, c.full_name, c.position, c.company, 'works', fi.firm_id, fi.name, fi.site
    from c join firms fi on c.company_norm in (fi.n1, fi.n2) join fn on fn.n = c.company_norm
    where fn.k > 1
      and (fi.fundlike or (coalesce(c.position, '') ~* '\m(partner|principal|investor|investment|investments|venture|ventures|associate|analyst|scout|managing director|founder|co-?founder|cofounder|president|ceo|platform)\M' and coalesce(c.position, '') !~* '(sales|account|channel|alliance|customer|solution|marketing|recruit|talent|human|engineer|developer|product|business partner|partner (manager|success|program|development))'))
      and not exists (select 1 from ours o where o.id = c.id and o.firm_id = fi.firm_id))
  select case when (select count(*) from li_checks where user_id = auth.uid()) >= 1000 then '[]'::jsonb
    else coalesce((select jsonb_agg(to_jsonb(x)) from (
      select distinct a.slug, a.person, a.title, a.company, a.kind, a.target_id, a.target, a.site from cand a
      where not exists (select 1 from li_checks k where k.user_id = auth.uid() and k.li_slug = a.slug and k.kind = a.kind and k.target_id = a.target_id)
      order by a.slug, a.kind, a.target_id limit greatest(1, least(coalesce(p_limit, 4), 10))) x), '[]'::jsonb) end
$f$;

-- Save answers for the caller's own people. p_items: [{slug, kind, target_id, status, url}]. An answer is kept once.
create or replace function public.li_verdicts(p_items jsonb) returns int
language plpgsql security definer set search_path = public as $f$
declare u uuid := auth.uid(); n int;
begin
  if u is null then raise exception 'sign in first'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then raise exception 'bad list'; end if;
  insert into li_checks (user_id, li_slug, kind, target_id, status, source_url)
  select u, r->>'slug', r->>'kind', (r->>'target_id')::bigint,
         case when r->>'status' in ('yes', 'no') then r->>'status' else 'unknown' end,
         case when (r->>'url') ~ '^https?://' then left(r->>'url', 500) end
  from jsonb_array_elements(p_items) r
  where r->>'kind' in ('founder', 'works') and (r->>'target_id') ~ '^\d+$'
    and exists (select 1 from li_connections c where c.user_id = u and c.li_slug = r->>'slug')
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $f$;

create or replace function public.li_people(p_firm_ids bigint[] default null)
returns table (firm_id bigint, firm_slug text, firm_name text, kind text, person text,
               title text, startup text, deal_year int, li_url text, sure boolean)
language sql stable security definer set search_path = public as $f$
  with c as (select * from li_connections where user_id = auth.uid()),
  ok as (select li_slug, kind, target_id from li_checks where user_id = auth.uid() and status = 'yes'),
  firms as (
    select f.firm_id, f.slug::text slug, f.display_name::text name,
           lower(trim(f.display_name)) n1, nullif(lower(trim(f.short_name)), '') n2,
           f.display_name ~* '\m(capital|ventures?|partners?|vc|funds?|seed|invest\w*|angels?|accelerator|equity|kapital|venture)\M' fundlike
    from v2_firms f join v2_firm_live fl on fl.firm_id = f.firm_id
    where coalesce(f.archived, false) = false),
  -- how many live firms carry each name
  fn as (select n, count(distinct firm_id) k from (select firm_id, n1 n from firms union select firm_id, n2 from firms where n2 is not null) z group by 1),
  -- in our database: the person's current firms, by profile link. Shown.
  ours as (
    select c.id, fi.firm_id, coalesce(nullif(r.title, ''), c.position) title
    from c join v2_people p on li_slug(p.linkedin_url_norm) = c.li_slug and coalesce(p.archived, false) = false
           join v2_person_firm_roles r on r.person_id = p.person_id and coalesce(r.archived, false) = false and r.left_year is null
           join firms fi on fi.firm_id = r.firm_id),
  -- their LinkedIn company is one of our firms (its name or its short name). One firm by that name: shown.
  -- Several firms by that name: shown at the one the web check confirmed.
  theirs as (
    select c.id, fi.firm_id, c.position title
    from c join firms fi on c.company_norm in (fi.n1, fi.n2)
           join fn on fn.n = c.company_norm
    where (fi.fundlike or (coalesce(c.position, '') ~* '\m(partner|principal|investor|investment|investments|venture|ventures|associate|analyst|scout|managing director|founder|co-?founder|cofounder|president|ceo|platform)\M' and coalesce(c.position, '') !~* '(sales|account|channel|alliance|customer|solution|marketing|recruit|talent|human|engineer|developer|product|business partner|partner (manager|success|program|development))'))
      and (fn.k = 1 or exists (select 1 from ok where ok.li_slug = c.li_slug and ok.kind = 'works' and ok.target_id = fi.firm_id))),
  works as (
    select firm_id, id, title from ours
    union all
    select t.firm_id, t.id, t.title from theirs t where not exists (select 1 from ours o where o.id = t.id and o.firm_id = t.firm_id)),
  st as (
    select distinct s.startup_id, s.startup_name::text sname, li_company_norm(s.startup_name) sn
    from v2_startups s where coalesce(s.archived, false) = false),
  dl as (
    select d.startup_id, d.firm_id, max(extract(year from d.deal_date))::int yr
    from v2_deals d join firms fi on fi.firm_id = d.firm_id where coalesce(d.archived, false) = false group by 1, 2),
  -- the founders we hold for each backed startup: by profile link and by name
  known as (
    select distinct ff.startup_id, li_slug(fo.linkedin_norm) slug, lower(trim(fo.name)) nm
    from v2_founder_facts ff join v2_founders fo on fo.founder_id = ff.founder_id
    where ff.startup_id is not null),
  f_link as (
    select dl.firm_id, c.id, st.startup_id, st.sname, dl.yr
    from c join known k on k.slug = c.li_slug join st on st.startup_id = k.startup_id join dl on dl.startup_id = st.startup_id),
  -- by company name: one of the founders we hold (same name), or confirmed by the web check. Otherwise not shown.
  f_name as (
    select dl.firm_id, c.id, st.startup_id, st.sname, dl.yr
    from c join st on st.sn = c.company_norm join dl on dl.startup_id = st.startup_id
    where c.is_founder and not exists (select 1 from f_link x where x.id = c.id and x.startup_id = st.startup_id)
      and (exists (select 1 from known k where k.startup_id = st.startup_id and k.nm = lower(trim(regexp_replace(c.full_name, '\s+', ' ', 'g'))))
           or exists (select 1 from ok where ok.li_slug = c.li_slug and ok.kind = 'founder' and ok.target_id = st.startup_id))),
  hits as (
    select firm_id, id, 'works'::text kind, title, null::text sname, null::int yr from works
    union all select firm_id, id, 'founder', null, sname, yr from f_link
    union all select firm_id, id, 'founder', null, sname, yr from f_name)
  select distinct on (fi.firm_id, h.kind, c.id, h.sname)
         fi.firm_id, fi.slug, fi.name, h.kind, c.full_name,
         coalesce(h.title, c.position), h.sname, h.yr, c.li_url, true
  from hits h join c on c.id = h.id join firms fi on fi.firm_id = h.firm_id
  where p_firm_ids is null or fi.firm_id = any(p_firm_ids)
  order by fi.firm_id, h.kind, c.id, h.sname
$f$;

revoke all on function public.li_todo(int), public.li_verdicts(jsonb) from public, anon;
grant execute on function public.li_todo(int), public.li_verdicts(jsonb) to authenticated;
  $sql$;
end
$guard$;
