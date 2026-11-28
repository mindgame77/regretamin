-- Invite friends (28 Nov 2026, claude/plans/invite-friends.md).
--   * invite_codes: one personal code per account (made the first time it is asked for) and "extra": invites unlocked by friends who paid.
--     The limit is 5 + extra.
--   * invites: one row per friend who signed up through a code. A friend can be invited once (unique), never by themselves.
--   * my_invite(): the signed-in account's own code, limit, count and the emails of the friends it invited. Nothing else is readable.
--   * redeem_invite(code): called once by the page at a brand-new account's first sign-in. Checks every rule and in one go gives the friend
--     50 credits in place of the 10 sign-up credits and the inviter 50. Credits are written to check_events and credit_log with the reason.
--   * invite_friend_paid(user): called by the Stripe webhook (service role only) on a friend's first real payment: the inviter gets 5 more
--     invites, once per friend (invites.paid_at).
--   * admin_report(): "Through an invite" and "Registrations through an invite" now read the invites table (admin analytics, PR 563).
-- Additive only. Both parts skip themselves on a database without the tables they need.
do $wrapinv$
begin
  if to_regclass('public.check_balances') is null or to_regclass('public.check_events') is null or to_regclass('public.credit_log') is null then
    raise notice 'tables not present, skipping';
    return;
  end if;

  execute 'create table if not exists public.invite_codes (user_id uuid primary key references auth.users(id) on delete cascade, code text not null unique, extra integer not null default 0 check (extra >= 0), created_at timestamptz not null default now())';
  execute 'create table if not exists public.invites (id bigint generated always as identity primary key, inviter_id uuid not null references auth.users(id) on delete cascade, friend_id uuid not null unique references auth.users(id) on delete cascade, created_at timestamptz not null default now(), paid_at timestamptz, check (inviter_id <> friend_id))';
  execute 'create index if not exists invites_inviter on public.invites(inviter_id, created_at)';
  execute 'alter table public.invite_codes enable row level security';
  execute 'alter table public.invites enable row level security';
  execute 'revoke all on table public.invite_codes, public.invites from public, anon, authenticated';

  execute $f$
create or replace function public._invite_code(p_user uuid) returns public.invite_codes
language plpgsql security definer set search_path = public as
$b$
declare ic public.invite_codes; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; n int := 0;
begin
  select * into ic from invite_codes where user_id = p_user;
  if found then return ic; end if;
  loop
    c := ''; for i in 1..6 loop c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    begin
      insert into invite_codes(user_id, code) values (p_user, c) returning * into ic;
      return ic;
    exception when unique_violation then
      select * into ic from invite_codes where user_id = p_user;
      if found then return ic; end if;
      n := n + 1; if n > 20 then raise; end if;
    end;
  end loop;
end $b$$f$;
  execute 'revoke all on function public._invite_code(uuid) from public, anon, authenticated';

  execute $f$
create or replace function public.my_invite() returns jsonb
language plpgsql security definer set search_path = public as
$b$
declare uid uuid := auth.uid(); ic public.invite_codes;
begin
  if uid is null then return jsonb_build_object('status', 'sign_in'); end if;
  ic := public._invite_code(uid);
  return jsonb_build_object('status', 'ok', 'code', ic.code, 'limit', 5 + ic.extra,
    'used', (select count(*) from invites where inviter_id = uid),
    'emails', (select coalesce(jsonb_agg(u.email order by i.created_at), '[]') from invites i join auth.users u on u.id = i.friend_id where i.inviter_id = uid));
end $b$$f$;
  execute 'revoke all on function public.my_invite() from public, anon';
  execute 'grant execute on function public.my_invite() to authenticated';

  execute $f$
create or replace function public.redeem_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as
$b$
declare uid uuid := auth.uid(); c text := upper(btrim(coalesce(p_code, ''))); ic public.invite_codes; b public.check_balances;
  made timestamptz; had integer; give integer;
begin
  if uid is null then return jsonb_build_object('status', 'sign_in'); end if;
  if c !~ '^[A-Z0-9]{4,12}$' then return jsonb_build_object('status', 'bad_code'); end if;
  select * into ic from invite_codes where code = c for update;
  if not found then return jsonb_build_object('status', 'bad_code'); end if;
  if ic.user_id = uid then return jsonb_build_object('status', 'self'); end if;
  if exists (select 1 from invites where friend_id = uid) then return jsonb_build_object('status', 'already'); end if;
  select created_at into made from auth.users where id = uid;
  if made is null or made < now() - interval '48 hours' then return jsonb_build_object('status', 'not_new'); end if;
  insert into check_balances(user_id, free_left) values (uid, 0) on conflict (user_id) do nothing;
  select * into b from check_balances where user_id = uid for update;
  if exists (select 1 from check_events where balance_id = b.id and kind <> 'grant_signup') or exists (select 1 from credit_log where balance_id = b.id)
     or b.paid_left > 0 or b.plan is not null or b.stripe_customer_id is not null then
    return jsonb_build_object('status', 'not_new');
  end if;
  if (select count(*) from invites where inviter_id = ic.user_id) >= 5 + ic.extra then return jsonb_build_object('status', 'full'); end if;

  insert into invites(inviter_id, friend_id) values (ic.user_id, uid);
  had := coalesce((select sum(amount) from check_events where balance_id = b.id and kind = 'grant_signup'), 0);
  give := 50 - had;
  update check_balances set free_left = free_left + give, signup_bonus_given = true, updated_at = now() where id = b.id;
  insert into check_events(balance_id, kind, amount) values (b.id, 'grant_invite', give);
  insert into credit_log(balance_id, kind, amount, free_part, paid_part, note)
    values (b.id, 'invite_friend', 50, 50, 0, 'Invited by a friend: 50 credits in place of the ' || had || ' sign-up credits');

  insert into check_balances(user_id, free_left) values (ic.user_id, 0) on conflict (user_id) do nothing;
  select * into b from check_balances where user_id = ic.user_id for update;
  update check_balances set free_left = free_left + 50, updated_at = now() where id = b.id;
  insert into check_events(balance_id, kind, amount) values (b.id, 'grant_invite', 50);
  insert into credit_log(balance_id, kind, amount, free_part, paid_part, note)
    values (b.id, 'invite_inviter', 50, 50, 0, 'A friend you invited signed up');
  return jsonb_build_object('status', 'ok', 'credits', 50);
end $b$$f$;
  execute 'revoke all on function public.redeem_invite(text) from public, anon';
  execute 'grant execute on function public.redeem_invite(text) to authenticated';

  execute $f$
create or replace function public.invite_friend_paid(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as
$b$
declare inv uuid;
begin
  update invites set paid_at = now() where friend_id = p_user and paid_at is null returning inviter_id into inv;
  if inv is null then return false; end if;
  update invite_codes set extra = extra + 5 where user_id = inv;
  return true;
end $b$$f$;
  execute 'revoke all on function public.invite_friend_paid(uuid) from public, anon, authenticated';
  execute 'grant execute on function public.invite_friend_paid(uuid) to service_role';
end $wrapinv$;

do $wrapinv2$
begin
  if to_regprocedure('public.admin_report(integer)') is null or to_regclass('public.invites') is null then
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
          (select coalesce(sum(amount), 0) from public.payments where status = 'paid' and created_at >= t0),
          (select coalesce(sum(amount), 0) from public.payments where status = 'paid' and created_at >= tp and created_at < t0)))),
    'chart', (
      select coalesce(jsonb_agg(jsonb_build_object('t', g, 'visitors', (select count(distinct anon_id) from public.track_events where kind = 'view' and at >= g and at < g + step),
        'registrations', (select count(*) from auth.users where created_at >= g and created_at < g + step)) order by g), '[]')
      from generate_series(date_trunc(case when d = 1 then 'hour' else 'day' end, t0), t1, step) g),
    'maps', (
      select coalesce(jsonb_agg(jsonb_build_object('view', v, 'secs', s, 'visits', n) order by s desc), '[]')
      from (select view v, sum(secs) s, count(distinct (anon_id::text || date_trunc('day', at)::text)) n
            from public.track_events where kind = 'beat' and path like '/map%' and view is not null and at >= t0 group by view) m),
    'sources', (
      select coalesce(jsonb_agg(jsonb_build_object('source', s, 'visitors', n, 'registered', r) order by n desc), '[]')
      from (select f.s, count(*) n, count(*) filter (where exists (select 1 from public.check_balances b join auth.users u on u.id = b.user_id
                    where b.anon_id = f.anon_id and u.created_at >= t0)) r
            from (select distinct on (anon_id) anon_id, coalesce(src, 'direct') s from public.track_events
                  where kind = 'view' and at >= t0 order by anon_id, at) f group by f.s order by n desc limit 12) x),
    'funnel', jsonb_build_object(
      'visited', (select count(distinct anon_id) from public.track_events where kind = 'view' and at >= t0),
      'registered', (select count(*) from auth.users where created_at >= t0),
      'opened', (select count(distinct balance_id) from public.check_events where kind in ('spend_free', 'spend_paid') and firm_id is not null and created_at >= t0),
      'deck', (select count(distinct user_id) from public.ready_reports where created_at >= t0),
      'paid', (select count(distinct user_id) from public.payments where status = 'paid' and created_at >= t0)),
    'registrations', (
      select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]') from (
        select jsonb_build_object('at', u.created_at, 'email', u.email,
          'src', (select coalesce(e.src, 'direct') from public.track_events e join public.check_balances b on b.anon_id = e.anon_id
                  where b.user_id = u.id and e.kind = 'view' order by e.at limit 1),
          'invite', (select ui.email from public.invites i join auth.users ui on ui.id = i.inviter_id where i.friend_id = u.id),
          'opened', (select count(*) from public.check_events c join public.check_balances b on b.id = c.balance_id
                     where b.user_id = u.id and c.kind in ('spend_free', 'spend_paid') and c.firm_id is not null),
          'decks', (select count(*) from public.ready_reports x where x.user_id = u.id),
          'paid', (select coalesce(sum(p.amount), 0) from public.payments p where p.user_id = u.id and p.status = 'paid')) r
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
        'revenue_usd', (select coalesce(sum(amount), 0) / 100.0 from public.payments where status = 'paid' and created_at >= t0))
      from public.ready_reports where created_at >= t0)
  ) into res;
  return res;
end $b$$f$;
  execute 'revoke all on function public.admin_report(integer) from public';
  execute 'grant execute on function public.admin_report(integer) to authenticated';
end $wrapinv2$;
