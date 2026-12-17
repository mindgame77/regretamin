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
-- kind 'founder' = founder of a startup the firm backed. sure = false when the
-- startup was found by a name that more than one startup carries.
-- p_firm_ids: only these firms; null = every firm.
create or replace function public.li_people(p_firm_ids bigint[] default null)
returns table (firm_id bigint, firm_slug text, firm_name text, kind text, person text,
               title text, startup text, deal_year int, li_url text, sure boolean)
language sql stable security definer set search_path = public as $f$
  with c as (select * from li_connections where user_id = auth.uid()),
  firms as (
    select f.firm_id, f.slug::text slug, f.display_name::text name,
           lower(trim(f.display_name)) n1, lower(trim(f.short_name)) n2
    from v2_firms f join v2_firm_live fl on fl.firm_id = f.firm_id
    where coalesce(f.archived, false) = false
      and (p_firm_ids is null or f.firm_id = any(p_firm_ids))),
  w_link as (
    select fi.firm_id, c.id, coalesce(nullif(r.title, ''), c.position) title
    from c join v2_people p on li_slug(p.linkedin_url_norm) = c.li_slug and coalesce(p.archived, false) = false
           join v2_person_firm_roles r on r.person_id = p.person_id and coalesce(r.archived, false) = false and r.left_year is null
           join firms fi on fi.firm_id = r.firm_id),
  w_name as (
    select fi.firm_id, c.id, c.position title
    from c join firms fi on c.company_norm in (fi.n1, fi.n2)
    where not exists (select 1 from w_link w where w.id = c.id and w.firm_id = fi.firm_id)),
  st as (
    select distinct s.startup_id, s.startup_name::text sname, li_company_norm(s.startup_name) sn
    from v2_startups s where coalesce(s.archived, false) = false),
  dl as (
    select d.startup_id, d.firm_id, max(extract(year from d.deal_date))::int yr
    from v2_deals d where coalesce(d.archived, false) = false group by 1, 2),
  f_link as (
    select dl.firm_id, c.id, st.sname, dl.yr
    from c join v2_founders fo on li_slug(fo.linkedin_norm) = c.li_slug
           join (select distinct founder_id, startup_id from v2_founder_facts where startup_id is not null) ff on ff.founder_id = fo.founder_id
           join st on st.startup_id = ff.startup_id
           join dl on dl.startup_id = st.startup_id
           join firms fi on fi.firm_id = dl.firm_id),
  names as (
    select st.sn, count(distinct st.startup_id) n
    from st join dl on dl.startup_id = st.startup_id group by 1),
  f_name as (
    select dl.firm_id, c.id, st.sname, dl.yr, (names.n = 1) sure
    from c join st on st.sn = c.company_norm
           join names on names.sn = st.sn
           join dl on dl.startup_id = st.startup_id
           join firms fi on fi.firm_id = dl.firm_id
    where c.is_founder and not exists (select 1 from f_link x where x.id = c.id)),
  hits as (
    select w.firm_id, w.id, 'works'::text kind, w.title, null::text sname, null::int yr, true sure from w_link w
    union all select w.firm_id, w.id, 'works', w.title, null, null, true from w_name w
    union all select x.firm_id, x.id, 'founder', null, x.sname, x.yr, true from f_link x
    union all select x.firm_id, x.id, 'founder', null, x.sname, x.yr, x.sure from f_name x)
  select distinct on (fi.firm_id, h.kind, c.id, h.sname)
         fi.firm_id, fi.slug, fi.name, h.kind, c.full_name,
         coalesce(h.title, c.position), h.sname, h.yr, c.li_url, h.sure
  from hits h join c on c.id = h.id join firms fi on fi.firm_id = h.firm_id
  order by fi.firm_id, h.kind, c.id, h.sname, h.sure desc
$f$;

revoke all on function public.li_save(jsonb), public.li_delete(), public.li_people(bigint[]) from public, anon;
grant execute on function public.li_save(jsonb), public.li_delete(), public.li_people(bigint[]) to authenticated;
  $sql$;
end
$guard$;
