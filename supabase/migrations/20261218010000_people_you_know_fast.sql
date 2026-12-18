-- People you know: the page reads a kept answer instead of working the matching out on every load (17 Dec 2026).
-- li_people took about 8 seconds for one real account: it joined the account's connections with every firm, startup, deal
-- and founder each time the page opened, and again for every card. Now the matching runs when something changes (an upload,
-- a confirmed web check, or once a day because our own data moves) and is kept in li_matches; li_people reads that.
-- Same rules, same rows. New: li_matches, li_uploads.matched_at, _li_match, _li_refresh, li_touch.
-- Replaced bodies of this feature's own functions: li_people, li_save, li_verdicts, li_delete.
-- Guarded: a database without the people tables (CI) skips it.

do $guard$
begin
  if to_regclass('public.li_connections') is null or to_regclass('public.li_checks') is null or to_regclass('public.li_messages') is null then
    raise notice 'people_you_know_fast: skipped';
    return;
  end if;
  execute $sql$
create table if not exists public.li_matches (
  user_id uuid not null references auth.users(id) on delete cascade,
  firm_id bigint not null, firm_slug text, firm_name text, kind text not null, person text,
  title text, startup text, deal_year int, li_url text);
create index if not exists li_matches_user_firm on public.li_matches (user_id, firm_id);
alter table public.li_matches enable row level security;
revoke all on public.li_matches from public, anon, authenticated;
alter table public.li_uploads add column if not exists matched_at timestamptz;

-- The matching itself (the body li_people had), for one account given by id. Internal: no client may call it.
do $mk$
declare src text;
begin
  if to_regprocedure('public._li_match(uuid,bigint[])') is null then
    select replace(p.prosrc, 'auth.uid()', 'p_user') into src from pg_proc p where p.oid = 'public.li_people(bigint[])'::regprocedure;
    if src not like '%li_connections%' or src like '%auth.uid()%' then raise exception 'li_people is not the matching body'; end if;
    execute format('create function public._li_match(p_user uuid, p_firm_ids bigint[] default null)
      returns table (firm_id bigint, firm_slug text, firm_name text, kind text, person text, title text, startup text, deal_year int, li_url text, sure boolean)
      language sql stable security definer set search_path = public as %L', src);
  end if;
end $mk$;

create or replace function public._li_refresh(p_user uuid) returns void
language plpgsql security definer set search_path = public as $f$
begin
  delete from li_matches where user_id = p_user;
  insert into li_matches (user_id, firm_id, firm_slug, firm_name, kind, person, title, startup, deal_year, li_url)
  select p_user, m.firm_id, m.firm_slug, m.firm_name, m.kind, m.person, m.title, m.startup, m.deal_year, m.li_url from _li_match(p_user, null) m;
  update li_uploads set matched_at = now() where user_id = p_user;
end $f$;
revoke all on function public._li_match(uuid, bigint[]), public._li_refresh(uuid) from public, anon, authenticated;

-- What the page reads: the kept answer.
create or replace function public.li_people(p_firm_ids bigint[] default null)
returns table (firm_id bigint, firm_slug text, firm_name text, kind text, person text,
               title text, startup text, deal_year int, li_url text, sure boolean)
language sql stable security definer set search_path = public as $f$
  select m.firm_id, m.firm_slug, m.firm_name, m.kind, m.person, m.title, m.startup, m.deal_year, m.li_url, true
  from li_matches m
  where m.user_id = auth.uid() and (p_firm_ids is null or m.firm_id = any(p_firm_ids))
  order by m.firm_id, m.kind, m.person, m.startup
$f$;

-- Our own data moves (new firms, deals, founders): the kept answer is worked out again when it is older than a day.
create or replace function public.li_touch() returns boolean
language plpgsql security definer set search_path = public as $f$
declare u uuid := auth.uid(); t timestamptz;
begin
  if u is null then return false; end if;
  select matched_at into t from li_uploads where user_id = u;
  if not found or (t is not null and t > now() - interval '24 hours') then return false; end if;
  perform _li_refresh(u);
  return true;
end $f$;
revoke all on function public.li_touch() from public, anon;
grant execute on function public.li_touch() to authenticated;

create or replace function public.li_save(p_rows jsonb) returns integer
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
  perform _li_refresh(u);
  return n;
end $f$;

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
  if n > 0 and exists (select 1 from jsonb_array_elements(p_items) r where r->>'status' = 'yes') then perform _li_refresh(u); end if;
  return n;
end $f$;

create or replace function public.li_delete() returns void
language plpgsql security definer set search_path = public as $f$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'sign in first'; end if;
  delete from li_connections where user_id = u;
  delete from li_uploads where user_id = u;
  delete from li_checks where user_id = u;
  delete from li_messages where user_id = u;
  delete from li_matches where user_id = u;
end $f$;

-- Accounts that uploaded before today get their kept answer now.
do $fill$ declare r record; begin for r in select user_id from li_uploads where matched_at is null loop perform _li_refresh(r.user_id); end loop; end $fill$;
  $sql$;
end
$guard$;
