-- LinkedIn uploads on the Analytics page (founder, 22 Dec 2026: "show people who uploaded their LinkedIn, and if they failed").
-- li_upload_tries: one row per try, written by the page (home page or Investors page) with the result and two counts only: no names, no
-- file contents. A try before sign-in has no account. li_upload_try() is the only way in, with small limits. admin_linkedin() answers
-- nothing to anyone who is not an admin (analytics_is_admin). Uploads that worked before this existed come from li_uploads.
create table if not exists public.li_upload_tries (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid,
  place text not null check (place in ('home', 'investors')),
  result text not null check (result in ('worked', 'nobody', 'wrong', 'save_failed')),
  people int,
  with_company int);
alter table public.li_upload_tries enable row level security;
create index if not exists li_upload_tries_at on public.li_upload_tries (at desc);
create index if not exists li_upload_tries_user on public.li_upload_tries (user_id, at desc);

create or replace function public.li_upload_try(p_place text, p_result text, p_people int default null, p_with_company int default null) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $f$
begin
  if p_place is null or p_place not in ('home', 'investors') or p_result is null or p_result not in ('worked', 'nobody', 'wrong', 'save_failed') then return; end if;
  -- small limits: 30 a minute from signed-out visitors together, 20 an hour per account
  if auth.uid() is null then
    if (select count(*) from li_upload_tries where user_id is null and at > now() - interval '1 minute') >= 30 then return; end if;
  elsif (select count(*) from li_upload_tries where user_id = auth.uid() and at > now() - interval '1 hour') >= 20 then return; end if;
  insert into li_upload_tries (user_id, place, result, people, with_company)
  values (auth.uid(), p_place, p_result, case when p_people >= 0 then least(p_people, 1000000) end, case when p_with_company >= 0 then least(p_with_company, 1000000) end);
end
$f$;
revoke all on function public.li_upload_try(text, text, int, int) from public;
grant execute on function public.li_upload_try(text, text, int, int) to anon, authenticated, service_role;

do $mig$
begin
  if to_regprocedure('public.analytics_is_admin()') is null or to_regclass('public.li_uploads') is null or to_regclass('public.li_matches') is null
     or to_regclass('public.li_checks') is null or to_regclass('public.li_connections') is null then
    raise notice 'analytics or LinkedIn tables not present, skipping admin_linkedin'; return;
  end if;
  execute $fn$
create or replace function public.admin_linkedin(p_days int) returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $body$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 366)));
  out jsonb;
begin
  if not coalesce(analytics_is_admin(), false) then return null; end if;
  with t as (
    select x.at, x.user_id, x.place, x.result, x.people, x.with_company from li_upload_tries x where x.at >= since
       -- a save that later found nobody is one try: the "nobody" row stands for it
       and not (x.result = 'worked' and exists (select 1 from li_upload_tries z where z.user_id = x.user_id and z.result = 'nobody' and z.at between x.at and x.at + interval '2 hours'))
    union all
    -- uploads that worked before tries were recorded (or with no try saved): from the upload itself
    select u.uploaded_at, u.user_id, null, 'worked', u.row_count, null from li_uploads u
     where u.uploaded_at >= since
       and not exists (select 1 from li_upload_tries y where y.user_id = u.user_id and y.result = 'worked' and y.at between u.uploaded_at - interval '10 minutes' and u.uploaded_at + interval '10 minutes')),
  r as (
    select t.*, au.email::text as email, u.user_id is not null as kept, u.check_done_at,
           case when t.result = 'worked' and u.user_id is not null then (select count(distinct m.li_url) filter (where m.kind = 'works') from li_matches m where m.user_id = t.user_id) end as investors,
           case when t.result = 'worked' and u.user_id is not null then (select count(distinct m.li_url) filter (where m.kind = 'founder') from li_matches m where m.user_id = t.user_id) end as founders,
           case when t.result = 'worked' and u.user_id is not null then (select count(*) from li_checks c where c.user_id = t.user_id) end as checked,
           case when t.result = 'worked' and u.user_id is not null and t.with_company is null then (select count(*) filter (where coalesce(c.company, '') <> '') from li_connections c where c.user_id = t.user_id) end as with_company_now
      from t left join auth.users au on au.id = t.user_id left join li_uploads u on u.user_id = t.user_id),
  s as (
    select r.*, case when r.result = 'worked' and r.kept and r.check_done_at is null then 'checking' else r.result end as shown from r)
  select jsonb_build_object(
    'sum', jsonb_build_object(
      'tries', count(*), 'worked', count(*) filter (where shown = 'worked'), 'checking', count(*) filter (where shown = 'checking'),
      'nobody', count(*) filter (where shown = 'nobody'), 'failed', count(*) filter (where shown in ('wrong', 'save_failed'))),
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'at', s.at, 'email', s.email, 'place', s.place, 'result', s.shown, 'people', s.people,
      'with_company', coalesce(s.with_company, s.with_company_now), 'investors', s.investors, 'founders', s.founders, 'checked', s.checked)
      order by s.at desc) filter (where true), '[]'::jsonb))
    into out from (select * from s order by at desc limit 200) s;
  return out;
end
$body$;
$fn$;
  execute 'revoke all on function public.admin_linkedin(int) from public, anon';
  execute 'grant execute on function public.admin_linkedin(int) to authenticated, service_role';
end
$mig$;
