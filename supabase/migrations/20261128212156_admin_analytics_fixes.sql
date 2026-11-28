-- Admin analytics, fixes after the project-manager review (28 Nov 2026). Additive: nothing existing is changed or removed.
--   1. Home page counts as the map (admin_report reads path '/' as well as '/map...').
--   2. payments: the webhook never wrote a row for plans made by create-checkout (kind "custom") or the owner $1 test, and old rows are test-mode.
--      New columns livemode / is_test_sale; record_payment() (service role only) is called by the webhook; revenue counts only livemode = true and
--      not is_test_sale (old rows have livemode null and drop out). No backfill here.
--   3. Visits without the cookie bar's Accept: track_visit(null, events) works out a throwaway visitor id on the server (hash of a salt that is
--      replaced every 24 hours + IP + browser type, read from the request headers). The IP is never stored, the salt history is not kept
--      (track_salt holds one row, replaced in place). Nothing is linked to an account.
--   4. Flood: beats are one row per visitor + day + page + view with the seconds added up; hourly cap 3000 and daily cap 30000 new rows,
--      and 40 new rows a minute per server-side visitor hash (made from IP + browser, so a made-up id does not help).
--   5. Registration source: signup_source (one row per account, written once by note_signup_source() at the new account's first sign-in from the
--      visit's own source, passed with the sign-up). Sources and registrations read it; no stored visitor id is needed.
do $wrapfix$
begin
  if to_regclass('public.track_events') is null or to_regclass('public.payments') is null then
    raise notice 'tables not present, skipping';
    return;
  end if;

  execute 'alter table public.payments add column if not exists livemode boolean';
  execute 'alter table public.payments add column if not exists is_test_sale boolean not null default false';

  execute $f$
create or replace function public.record_payment(p_user uuid, p_amount integer, p_currency text, p_description text, p_invoice text, p_session text,
  p_receipt text, p_customer text, p_sub text, p_live boolean, p_test_sale boolean) returns boolean
language plpgsql security definer set search_path = public as
$b$
begin
  if p_user is null or p_amount is null or p_amount <= 0 or (p_invoice is null and p_session is null) then return false; end if;
  if not exists (select 1 from profiles where id = p_user) then return false; end if;
  insert into payments (profile_id, stripe_invoice_id, stripe_checkout_session_id, amount, currency, status, description, receipt_url,
                        stripe_customer_id, stripe_subscription_id, livemode, is_test_sale)
  values (p_user, p_invoice, p_session, p_amount, lower(coalesce(p_currency, 'usd')), 'paid', left(p_description, 120), p_receipt,
          p_customer, p_sub, p_live, coalesce(p_test_sale, false))
  on conflict do nothing;
  return true;
end $b$$f$;
  execute 'revoke all on function public.record_payment(uuid, integer, text, text, text, text, text, text, text, boolean, boolean) from public, anon, authenticated';
  execute 'grant execute on function public.record_payment(uuid, integer, text, text, text, text, text, text, text, boolean, boolean) to service_role';

  execute 'create table if not exists public.track_salt (id integer primary key check (id = 1), salt text not null, made timestamptz not null default now())';
  execute 'alter table public.track_salt enable row level security';
  execute 'revoke all on table public.track_salt from public, anon, authenticated';
  execute 'alter table public.track_events add column if not exists day date not null default ((now() at time zone ''utc'')::date)';
  execute 'alter table public.track_events add column if not exists dh text';
  execute 'create unique index if not exists track_events_beat_day on public.track_events (anon_id, day, path, (coalesce(view, ''''))) where kind = ''beat''';
  execute 'create index if not exists track_events_dh on public.track_events (dh, at)';

  execute $f$
create or replace function public._track_hash() returns text
language plpgsql security definer set search_path = public as
$b$
declare s text; hd json; ip text; ua text;
begin
  insert into track_salt (id, salt) values (1, gen_random_uuid()::text || gen_random_uuid()::text) on conflict (id) do nothing;
  update track_salt set salt = gen_random_uuid()::text || gen_random_uuid()::text, made = now() where id = 1 and made < now() - interval '24 hours';
  select salt into s from track_salt where id = 1;
  begin hd := nullif(current_setting('request.headers', true), '')::json; exception when others then hd := null; end;
  ip := coalesce(hd->>'cf-connecting-ip', btrim(split_part(coalesce(hd->>'x-forwarded-for', ''), ',', 1)), '');
  ua := coalesce(hd->>'user-agent', '');
  return substr(encode(sha256((s || '|' || ip || '|' || ua)::bytea), 'hex'), 1, 32);
end $b$$f$;
  execute 'revoke all on function public._track_hash() from public, anon, authenticated';

  execute $f$
create or replace function public.track_visit(p_anon uuid, p_events jsonb) returns void
language plpgsql security definer set search_path = public as
$b$
declare h text; vid uuid;
begin
  if p_events is null or jsonb_typeof(p_events) <> 'array' then return; end if;
  if public.analytics_is_admin() then return; end if;
  h := public._track_hash();
  vid := coalesce(p_anon, h::uuid);          -- no id from the browser: the throwaway id made here, never linked to an account
  if (select count(*) from public.track_events where dh = h and at > now() - interval '1 minute') >= 40 then return; end if;
  if (select count(*) from public.track_events where at > now() - interval '1 hour') >= 3000 then return; end if;
  if (select count(*) from public.track_events where at > now() - interval '1 day') >= 30000 then return; end if;
  with ev as materialized (
    select e->>'k' k, left(e->>'p', 120) p, left(e->>'v', 40) v, left(e->>'s', 80) s, left(e->>'c', 40) c,
           case when e->>'d' in ('phone', 'computer') then e->>'d' end d,
           case when (e->>'t') ~ '^[0-9]{1,2}$' then least((e->>'t')::int, 60) end t
    from (select value as e from jsonb_array_elements(p_events) with ordinality as x(value, n) order by n limit 10) q
    where e->>'k' in ('view', 'beat', 'map', 'chart')),
  plain as (
    insert into public.track_events (anon_id, dh, kind, path, view, src, code, device)
      select vid, h, k, p, v, s, c, d from ev where k <> 'beat' returning 1)
  insert into public.track_events (anon_id, dh, kind, path, view, secs)
    select vid, h, 'beat', p, v, least(sum(coalesce(t, 0)), 600) from ev where k = 'beat' group by p, v
  on conflict (anon_id, day, path, (coalesce(view, ''))) where kind = 'beat'
  do update set secs = least(public.track_events.secs + excluded.secs, 14400), at = now();
end $b$$f$;

  execute 'create table if not exists public.signup_source (user_id uuid primary key references auth.users(id) on delete cascade, src text not null, code text, created_at timestamptz not null default now())';
  execute 'alter table public.signup_source enable row level security';
  execute 'revoke all on table public.signup_source from public, anon, authenticated';
  execute $f$
create or replace function public.note_signup_source(p_src text, p_code text default null) returns void
language plpgsql security definer set search_path = public as
$b$
declare uid uuid := auth.uid(); made timestamptz; meta jsonb; s text; c text;
begin
  if uid is null then return; end if;
  select created_at, raw_user_meta_data into made, meta from auth.users where id = uid;
  if made is null or made < now() - interval '1 hour' then return; end if;
  s := lower(left(btrim(coalesce(nullif(p_src, ''), meta->>'src', 'unknown')), 80));
  if s !~ '^[a-z0-9._:/ -]+$' then s := 'unknown'; end if;
  c := upper(left(btrim(coalesce(nullif(p_code, ''), meta->>'code', '')), 12));
  if c !~ '^[A-Z0-9]{4,12}$' then c := null; end if;
  insert into signup_source (user_id, src, code) values (uid, s, c) on conflict (user_id) do nothing;
end $b$$f$;
  execute 'revoke all on function public.note_signup_source(text, text) from public, anon';
  execute 'grant execute on function public.note_signup_source(text, text) to authenticated';
end $wrapfix$;

do $wrapfix2$
begin
  if to_regprocedure('public.admin_report(integer)') is null or to_regclass('public.signup_source') is null or to_regclass('public.payments') is null then
    raise notice 'admin report or new tables not present, skipping';
    return;
  end if;
  execute $f$
create or replace function public.admin_report(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = public as
$b$
declare
  d integer := case when p_days in (1, 7, 30) then p_days else 7 end;
  t1 timestamptz := now(); t0 timestamptz; tp timestamptz;
  step interval; res jsonb;
begin
  if not public.analytics_is_admin() then return null; end if;
  t0 := t1 - make_interval(days => d); tp := t0 - make_interval(days => d);
  step := case when d = 1 then interval '1 hour' else interval '1 day' end;

  select jsonb_build_object(
    'days', d, 'from', t0, 'to', t1,
    'numbers', (
      select jsonb_build_object(
        'visitors', jsonb_build_array(
          (select count(distinct anon_id) from public.track_events where kind = 'view' and at >= t0),
          (select count(distinct anon_id) from public.track_events where kind = 'view' and at >= tp and at < t0)),
        'registrations', jsonb_build_array(
          (select count(*) from auth.users where created_at >= t0),
          (select count(*) from auth.users where created_at >= tp and created_at < t0)),
        'invites', jsonb_build_array(0, 0),
        'decks', jsonb_build_array(
          (select count(*) from public.ready_reports where created_at >= t0),
          (select count(*) from public.ready_reports where created_at >= tp and created_at < t0)),
        'researches', jsonb_build_array(
          (select count(*) from public.ready_reports where created_at >= t0 and result ? 'research'),
          (select count(*) from public.ready_reports where created_at >= tp and created_at < t0 and result ? 'research')),
        'revenue', jsonb_build_array(
          (select coalesce(sum(amount), 0) from public.payments where status = 'paid' and livemode is true and not is_test_sale and created_at >= t0),
          (select coalesce(sum(amount), 0) from public.payments where status = 'paid' and livemode is true and not is_test_sale and created_at >= tp and created_at < t0)))),
    'chart', (
      select coalesce(jsonb_agg(jsonb_build_object('t', g, 'visitors', (select count(distinct anon_id) from public.track_events where kind = 'view' and at >= g and at < g + step),
        'registrations', (select count(*) from auth.users where created_at >= g and created_at < g + step)) order by g), '[]')
      from generate_series(date_trunc(case when d = 1 then 'hour' else 'day' end, t0), t1, step) g),
    'maps', (
      select coalesce(jsonb_agg(jsonb_build_object('view', v, 'secs', s, 'visits', n) order by s desc), '[]')
      from (select view v, sum(secs) s, count(distinct (anon_id::text || date_trunc('day', at)::text)) n
            from public.track_events where kind = 'beat' and (path = '/' or path like '/map%') and view is not null and at >= t0 group by view) m),
    'sources', (
      select coalesce(jsonb_agg(jsonb_build_object('source', s, 'visitors', n, 'registered', r) order by n desc), '[]')
      from (select f.s, count(*) n, (select count(*) from public.signup_source q where q.created_at >= t0 and q.src = f.s) r
            from (select distinct on (anon_id) anon_id, coalesce(src, 'direct') s from public.track_events
                  where kind = 'view' and at >= t0 order by anon_id, at) f group by f.s order by n desc limit 12) x),
    'funnel', jsonb_build_object(
      'visited', (select count(distinct anon_id) from public.track_events where kind = 'view' and at >= t0),
      'registered', (select count(*) from auth.users where created_at >= t0),
      'opened', (select count(distinct balance_id) from public.check_events where kind in ('spend_free', 'spend_paid') and firm_id is not null and created_at >= t0),
      'deck', (select count(distinct user_id) from public.ready_reports where created_at >= t0),
      'paid', (select count(distinct user_id) from public.payments where status = 'paid' and livemode is true and not is_test_sale and created_at >= t0)),
    'registrations', (
      select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]') from (
        select jsonb_build_object('at', u.created_at, 'email', u.email,
          'src', (select q.src from public.signup_source q where q.user_id = u.id),
          'invite', null,
          'opened', (select count(*) from public.check_events c join public.check_balances b on b.id = c.balance_id
                     where b.user_id = u.id and c.kind in ('spend_free', 'spend_paid') and c.firm_id is not null),
          'decks', (select count(*) from public.ready_reports x where x.user_id = u.id),
          'paid', (select coalesce(sum(p.amount), 0) from public.payments p where p.user_id = u.id and p.status = 'paid' and p.livemode is true and not p.is_test_sale)) r
        from auth.users u where u.created_at >= t0 order by u.created_at desc limit 100) q),
    'deckrows', (
      select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]') from (
        select jsonb_build_object('at', x.created_at, 'email', u.email, 'file', x.deck_name, 'status', x.status,
          'stage', x.result->'company'->>'stage', 'sector', x.result->'company'->>'sector',
          'score', x.result->'scores'->>'deck', 'verdict', x.result->>'verdict', 'research', (x.result ? 'research')) r
        from public.ready_reports x left join auth.users u on u.id = x.user_id
        where x.created_at >= t0 order by x.created_at desc limit 100) q),
    'invites', '[]'::jsonb,
    'requests', (
      select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]') from (
        select jsonb_build_object('firm', fr.name, 'at', e.created_at, 'by', e.email) r
        from public.firm_request_emails e join public.firm_requests fr on fr.id = e.request_id
        where e.created_at >= t0 order by e.created_at desc limit 50) q),
    'firms', (
      select coalesce(jsonb_agg(jsonb_build_object('firm', name, 'slug', slug, 'opens', n) order by n desc), '[]') from (
        select f.name, f.slug, count(*) n from public.check_events c join public.firms f on f.id = c.firm_id
        where c.kind in ('spend_free', 'spend_paid') and c.created_at >= t0 group by f.name, f.slug order by n desc limit 10) q),
    'cost', (
      select jsonb_build_object('reports', count(*) filter (where status = 'done'),
        'researches', count(*) filter (where result ? 'research'),
        'model_usd', round((coalesce(sum(tokens_in), 0) * 4 + coalesce(sum(tokens_out), 0) * 20) / 1000000.0, 2),
        'revenue_usd', (select coalesce(sum(amount), 0) / 100.0 from public.payments where status = 'paid' and livemode is true and not is_test_sale and created_at >= t0))
      from public.ready_reports where created_at >= t0)
  ) into res;
  return res;
end $b$$f$;
  execute 'revoke all on function public.admin_report(integer) from public';
  execute 'grant execute on function public.admin_report(integer) to authenticated';
end $wrapfix2$;
