-- People you know, step 1 (17 Dec 2026). Plan: claude/plans/people-you-know-build.md.
-- Additions only: two private tables and three functions. Nothing existing changes.
-- An account's LinkedIn connections are private to that account. No row is ever written
-- to the public people, founder, startup or firm tables.
-- Guarded: a database without accounts or deals (CI) skips it.

do $guard$
begin
  if to_regclass('auth.users') is null or to_regclass('public.v2_deals') is null
     or to_regclass('public.v2_founders') is null or to_regclass('public.v2_people') is null then
    raise notice 'people_you_know: skipped (accounts, deals, founders or people missing)';
    return;
  end if;
  execute $sql$
create table if not exists public.li_uploads (
  user_id uuid primary key references auth.users(id) on delete cascade,
  row_count int not null default 0,
  uploaded_at timestamptz not null default now());
alter table public.li_uploads enable row level security;

create table if not exists public.li_connections (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  company text,
  company_norm text,
  position text,
  is_founder boolean not null default false,
  li_slug text,
  li_url text,
  connected_on date);
create index if not exists li_connections_user on public.li_connections(user_id);
alter table public.li_connections enable row level security;

drop policy if exists li_uploads_own on public.li_uploads;
create policy li_uploads_own on public.li_uploads for select to authenticated using (user_id = auth.uid());
drop policy if exists li_connections_own on public.li_connections;
create policy li_connections_own on public.li_connections for select to authenticated using (user_id = auth.uid());
revoke all on public.li_uploads, public.li_connections from public, anon, authenticated;
grant select on public.li_uploads, public.li_connections to authenticated;

-- The part of a LinkedIn profile address after /in/, lower case.
create or replace function public.li_slug(p_url text) returns text
language sql immutable set search_path = public as $f$
  select nullif(lower(substring(coalesce(p_url, '') from 'linkedin\.com/in/([^/?#]+)')), '')
$f$;

-- A company name as we compare it: lower case, no "Inc", "LLC" and the like at the end.
create or replace function public.li_company_norm(p_name text) returns text
language sql immutable set search_path = public as $f$
  select nullif(regexp_replace(regexp_replace(lower(trim(coalesce(p_name, ''))),
         '[,.]?\s+(inc|llc|ltd|corp|co|gmbh|limited)\.?$', ''), '\s+', ' ', 'g'), '')
$f$;

-- Save the caller's connections, replacing what they had. p_rows: a JSON list of
-- {first, last, url, company, position, connected}. At most 30,000 rows a file.
create or replace function public.li_save(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $f$
declare u uuid := auth.uid(); n int;
begin
  if u is null then raise exception 'sign in first'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'not a list'; end if;
  if jsonb_array_length(p_rows) > 30000 then raise exception 'too many rows'; end if;
  delete from li_connections where user_id = u;
  insert into li_connections (user_id, full_name, company, company_norm, position, is_founder, li_slug, li_url, connected_on)
  select u,
         left(trim(coalesce(r->>'first', '') || ' ' || coalesce(r->>'last', '')), 200),
         nullif(left(trim(r->>'company'), 200), ''),
         li_company_norm(r->>'company'),
         nullif(left(trim(r->>'position'), 200), ''),
         coalesce(r->>'position', '') ~* '\m(co-?\s?founder|cofounder|founder)\M'
           and coalesce(r->>'position', '') !~* 'founder''?s? (associate|office)|founding (engineer|member|team)|chief of staff to',
         li_slug(r->>'url'),
         case when li_slug(r->>'url') is not null then 'https://www.linkedin.com/in/' || li_slug(r->>'url') end,
         case when (r->>'connected') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'connected')::date end
  from jsonb_array_elements(p_rows) r
  where trim(coalesce(r->>'first', '') || ' ' || coalesce(r->>'last', '')) <> '';
  get diagnostics n = row_count;
  insert into li_uploads (user_id, row_count, uploaded_at) values (u, n, now())
  on conflict (user_id) do update set row_count = excluded.row_count, uploaded_at = excluded.uploaded_at;
  return n;
end $f$;

-- Delete the caller's connections.
create or replace function public.li_delete() returns void
language plpgsql security definer set search_path = public as $f$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'sign in first'; end if;
  delete from li_connections where user_id = u;
  delete from li_uploads where user_id = u;
end $f$;

-- Who the caller knows, firm by firm. kind 'works' = works at the firm;
-- kind 'founder' = founder of a startup the firm backed. People are matched by profile
-- link or by company, never by their own name. sure = false ("not sure", shown yellow) when:
--   the file and our record disagree about where the person works;
--   the firm was found by its short name, or more than one firm carries the name;
--   more than one backed startup carries the company's name;
--   we know the startup's founders and this person is not one of them.
-- A firm whose name does not read like a fund (Salesforce, Amazon) lists a person found
-- by company name only when their title is an investor's.
-- p_firm_ids: only these firms; null = every firm.
create or replace function public.li_people(p_firm_ids bigint[] default null)
returns table (firm_id bigint, firm_slug text, firm_name text, kind text, person text,
               title text, startup text, deal_year int, li_url text, sure boolean)
language sql stable security definer set search_path = public as $f$
  with c as (select * from li_connections where user_id = auth.uid()),
  firms as (
    select f.firm_id, f.slug::text slug, f.display_name::text name,
           lower(trim(f.display_name)) n1, nullif(lower(trim(f.short_name)), '') n2,
           f.display_name ~* '\m(capital|ventures?|partners?|vc|funds?|seed|invest\w*|angels?|accelerator|equity|kapital|venture)\M' fundlike
    from v2_firms f join v2_firm_live fl on fl.firm_id = f.firm_id
    where coalesce(f.archived, false) = false),
  -- how many live firms carry each name
  fn as (select n, count(distinct firm_id) k from (select firm_id, n1 n from firms union select firm_id, n2 from firms where n2 is not null) z group by 1),
  -- our own record: the person's current firms, by profile link
  ours as (
    select c.id, fi.firm_id, coalesce(nullif(r.title, ''), c.position) title
    from c join v2_people p on li_slug(p.linkedin_url_norm) = c.li_slug and coalesce(p.archived, false) = false
           join v2_person_firm_roles r on r.person_id = p.person_id and coalesce(r.archived, false) = false and r.left_year is null
           join firms fi on fi.firm_id = r.firm_id),
  -- the file: the person's company is the name of one of our firms
  theirs as (
    select c.id, fi.firm_id, c.position title,
           (fi.n1 = c.company_norm and fn.k = 1) exact_one
    from c join firms fi on c.company_norm in (fi.n1, fi.n2)
           join fn on fn.n = c.company_norm
    where fi.fundlike or (coalesce(c.position, '') ~* '\m(partner|principal|investor|investment|investments|venture|ventures|associate|analyst|scout|managing director|founder|co-?founder|cofounder|president|ceo|platform)\M' and coalesce(c.position, '') !~* '(sales|account|channel|alliance|customer|solution|marketing|recruit|talent|human|engineer|developer|product|business partner|partner (manager|success|program|development))')
          or exists (select 1 from ours o where o.id = c.id and o.firm_id = fi.firm_id)),
  works as (
    -- both agree, or the file names no company: sure
    select o.firm_id, o.id, o.title, true sure from ours o join c on c.id = o.id
     where c.company_norm is null or exists (select 1 from theirs t where t.id = o.id and t.firm_id = o.firm_id)
    union all
    -- our record says this firm, the file says something else that is not one of our firms: not sure
    select o.firm_id, o.id, o.title, false from ours o join c on c.id = o.id
     where c.company_norm is not null and not exists (select 1 from theirs t where t.id = o.id)
    union all
    -- the file names a firm and we hold no record for this person there
    select t.firm_id, t.id, t.title,
           t.exact_one and not exists (select 1 from ours o where o.id = t.id) from theirs t
     where not exists (select 1 from ours o where o.id = t.id and o.firm_id = t.firm_id)),
  st as (
    select distinct s.startup_id, s.startup_name::text sname, li_company_norm(s.startup_name) sn
    from v2_startups s where coalesce(s.archived, false) = false),
  dl as (
    select d.startup_id, d.firm_id, max(extract(year from d.deal_date))::int yr
    from v2_deals d join firms fi on fi.firm_id = d.firm_id where coalesce(d.archived, false) = false group by 1, 2),
  known as (
    select distinct ff.startup_id, li_slug(fo.linkedin_norm) slug
    from v2_founder_facts ff join v2_founders fo on fo.founder_id = ff.founder_id
    where ff.startup_id is not null and fo.linkedin_norm is not null),
  f_link as (
    select dl.firm_id, c.id, st.startup_id, st.sname, dl.yr, true sure
    from c join known k on k.slug = c.li_slug join st on st.startup_id = k.startup_id join dl on dl.startup_id = st.startup_id),
  names as (select st.sn, count(distinct st.startup_id) n from st join dl on dl.startup_id = st.startup_id group by 1),
  f_name as (
    select dl.firm_id, c.id, st.startup_id, st.sname, dl.yr,
           (names.n = 1 and not exists (select 1 from known k where k.startup_id = st.startup_id)) sure
    from c join st on st.sn = c.company_norm join names on names.sn = st.sn join dl on dl.startup_id = st.startup_id
    where c.is_founder and not exists (select 1 from f_link x where x.id = c.id and x.startup_id = st.startup_id)),
  hits as (
    select firm_id, id, 'works'::text kind, title, null::text sname, null::int yr, sure from works
    union all select firm_id, id, 'founder', null, sname, yr, sure from f_link
    union all select firm_id, id, 'founder', null, sname, yr, sure from f_name)
  select distinct on (fi.firm_id, h.kind, c.id, h.sname)
         fi.firm_id, fi.slug, fi.name, h.kind, c.full_name,
         coalesce(h.title, c.position), h.sname, h.yr, c.li_url, h.sure
  from hits h join c on c.id = h.id join firms fi on fi.firm_id = h.firm_id
  where p_firm_ids is null or fi.firm_id = any(p_firm_ids)
  order by fi.firm_id, h.kind, c.id, h.sname, h.sure desc
$f$;

revoke all on function public.li_save(jsonb), public.li_delete(), public.li_people(bigint[]) from public, anon;
grant execute on function public.li_save(jsonb), public.li_delete(), public.li_people(bigint[]) to authenticated;
  $sql$;
end
$guard$;
