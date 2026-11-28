-- Invite friends (28 Nov 2026): the admin report reads the invites table again. Redefines admin_report on top of the live version
-- (analytics fixes of PR 563: home page as map, live-only revenue, signup source) and changes only the three invite parts:
-- the "Through an invite" number, "invite" on each registration row and the invites list. Skipped where the tables are missing.
do $wrapinv3$
begin
  if to_regprocedure('public.admin_report(integer)') is null or to_regclass('public.signup_source') is null or to_regclass('public.payments') is null or to_regclass('public.invites') is null then
    raise notice 'admin report or invites not present, skipping';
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
        'invites', jsonb_build_array(
          (select count(*) from public.invites where created_at >= t0),
          (select count(*) from public.invites where created_at >= tp and created_at < t0)),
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
          'invite', (select ui.email from public.invites i join auth.users ui on ui.id = i.inviter_id where i.friend_id = u.id),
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
    'invites', (
      select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]') from (
        select jsonb_build_object('at', i.created_at, 'by', ui.email, 'who', uf.email, 'credits', 50) r
        from public.invites i join auth.users ui on ui.id = i.inviter_id join auth.users uf on uf.id = i.friend_id
        where i.created_at >= t0 order by i.created_at desc limit 100) q),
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
end $wrapinv3$;
