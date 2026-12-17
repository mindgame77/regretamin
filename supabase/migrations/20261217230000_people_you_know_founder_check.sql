-- People you know: a founder found by company name must be one of the founders we hold (17 Dec 2026, Olexi's rule).
-- Before: a person whose title says founder and whose company carries a backed startup's name was shown, yellow when unsure.
-- A designer who founded a studio called "Temporal" showed under the investors of Temporal the software company.
-- Now, by company name:
--   we hold the startup's founders and the person is one of them (same name)  -> shown, sure;
--   we hold the startup's founders and the person is not one of them           -> not shown: another company with the same name;
--   we hold no founders for the startup                                        -> shown, not sure (yellow).
-- A match by profile link is unchanged (sure). Only the body of li_people changes; same name, arguments and rights.
-- Guarded: a database without the people tables (CI) skips it.

do $guard$
begin
  if to_regclass('public.li_connections') is null or to_regclass('public.v2_founders') is null then
    raise notice 'people_you_know_founder_check: skipped';
    return;
  end if;
  execute $sql$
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
  -- the founders we hold for each backed startup: by profile link and by name
  known as (
    select distinct ff.startup_id, li_slug(fo.linkedin_norm) slug, lower(trim(fo.name)) nm
    from v2_founder_facts ff join v2_founders fo on fo.founder_id = ff.founder_id
    where ff.startup_id is not null),
  f_link as (
    select dl.firm_id, c.id, st.startup_id, st.sname, dl.yr, true sure
    from c join known k on k.slug = c.li_slug join st on st.startup_id = k.startup_id join dl on dl.startup_id = st.startup_id),
  -- by company name. When we hold the startup's founders, the person must be one of them (same name): then sure;
  -- if they are not, it is another company with the same name and nothing is shown. When we hold no founders
  -- for the startup, we cannot tell: shown, not sure.
  f_name as (
    select dl.firm_id, c.id, st.startup_id, st.sname, dl.yr,
           exists (select 1 from known k where k.startup_id = st.startup_id and k.nm = lower(trim(regexp_replace(c.full_name, '\s+', ' ', 'g')))) sure
    from c join st on st.sn = c.company_norm join dl on dl.startup_id = st.startup_id
    where c.is_founder and not exists (select 1 from f_link x where x.id = c.id and x.startup_id = st.startup_id)
      and (not exists (select 1 from known k where k.startup_id = st.startup_id)
           or exists (select 1 from known k where k.startup_id = st.startup_id and k.nm = lower(trim(regexp_replace(c.full_name, '\s+', ' ', 'g')))))),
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
  $sql$;
end
$guard$;
