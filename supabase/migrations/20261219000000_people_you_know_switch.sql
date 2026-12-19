-- People you know: who does the web check, in order (18 Dec 2026, Olexi: "there is a Grok bot, and if it doesn't work, then you,
-- and if it doesn't work, then we buy some API").
--   1. the research bot, through the door supabase/functions/li-check-bot (li_bot_todo 'grok'): any waiting account, at once
--      (the site pings it on upload: /api/li-ping);
--   2. the second bot, a scheduled Claude session (li_bot_todo 'claude'): an account the research bot did not take within
--      10 seconds (Olexi, 18 Dec). It wakes once an hour, so in practice it takes it at its next run;
--   3. the paid model (li_bg_tick -> /api/li-check-run -> li_bg_todo): an account with no answer for 90 minutes.
-- Taking people holds the account for 10 minutes (li_uploads.bot_claim_at). li_checks.checked_by says who answered.
-- The page no longer checks anyone itself: it watches li_todo_left. Runbook for a bot: docs/people-check-bot/RUNBOOK.md.
-- Guarded: a database without the background check (CI) skips it.

do $guard$
begin
  if to_regprocedure('public._li_todo_for(uuid,int)') is null or not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'people_you_know_switch: skipped';
    return;
  end if;
  execute $sql$
alter table public.li_checks add column if not exists checked_by text;
alter table public.li_uploads add column if not exists bot_claim_at timestamptz;

-- How long an account has gone without an answer (since its upload, or since its last check).
create or replace function public._li_idle(u public.li_uploads) returns interval
language sql stable security definer set search_path = public as $f$
  select now() - greatest(u.uploaded_at, coalesce((select max(k.checked_at) from li_checks k where k.user_id = u.user_id), u.uploaded_at))
$f$;

-- The paid model's turn: nobody answered for 90 minutes and no bot holds the account; or the model took it in the last 5 minutes.
create or replace function public._li_api_turn(u public.li_uploads) returns boolean
language sql stable security definer set search_path = public as $f$
  select _li_bg_waiting(u) and ((u.check_tried_at is not null and u.check_tried_at > now() - interval '5 minutes')
    or (_li_idle(u) >= interval '90 minutes' and (u.bot_claim_at is null or u.bot_claim_at < now() - interval '10 minutes')))
$f$;

-- The next people to check, for a bot. p_tier 'grok': the research bot, any waiting account. 'claude': the second bot, an account
-- the research bot did not take within 10 seconds. Taking people holds the account for 10 minutes. p_user: carry on with the account already held.
create or replace function public.li_bot_todo(p_tier text, p_limit int default 10, p_user uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $f$
declare need interval := case p_tier when 'grok' then interval '0' when 'claude' then interval '10 seconds' end;
        uid uuid; items jsonb; tries int := 0;
begin
  if need is null then return jsonb_build_object('items', '[]'::jsonb); end if;
  loop
    if p_user is not null and tries = 0 then
      select u.user_id into uid from li_uploads u where u.user_id = p_user;
    else
      select u.user_id into uid from li_uploads u
       where _li_bg_waiting(u) and _li_idle(u) >= need and (u.bot_claim_at is null or u.bot_claim_at < now() - interval '10 minutes')
       order by u.uploaded_at limit 1 for update skip locked;
    end if;
    if uid is null then return jsonb_build_object('items', '[]'::jsonb); end if;
    items := _li_todo_for(uid, p_limit);
    if jsonb_array_length(items) > 0 then
      update li_uploads set bot_claim_at = now() where user_id = uid;
      return jsonb_build_object('user', uid, 'items', items);
    end if;
    update li_uploads set check_done_at = now() where user_id = uid;
    tries := tries + 1;
    if tries >= 5 then return jsonb_build_object('items', '[]'::jsonb); end if;
  end loop;
end $f$;

-- Save a bot's answers for one account. p_items: [{slug, kind, target_id, status, url}]. p_by: who checked ('grok', 'claude').
create or replace function public.li_bot_verdicts(p_user uuid, p_items jsonb, p_by text) returns int
language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if p_user is null or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then return 0; end if;
  insert into li_checks (user_id, li_slug, kind, target_id, status, source_url, checked_by)
  select p_user, r->>'slug', r->>'kind', (r->>'target_id')::bigint,
         case when r->>'status' = 'yes' and (r->>'url') ~ '^https?://' then 'yes' when r->>'status' = 'no' then 'no' else 'unknown' end,
         case when (r->>'url') ~ '^https?://' then left(r->>'url', 500) end, left(coalesce(p_by, 'bot'), 20)
  from jsonb_array_elements(p_items) r
  where r->>'kind' in ('founder', 'works') and (r->>'target_id') ~ '^\d+$'
    and exists (select 1 from li_connections c where c.user_id = p_user and c.li_slug = r->>'slug')
  on conflict do nothing;
  get diagnostics n = row_count;
  update li_uploads set bot_claim_at = now() where user_id = p_user;
  if n > 0 and exists (select 1 from jsonb_array_elements(p_items) r where r->>'status' = 'yes') then perform _li_refresh(p_user); end if;
  return n;
end $f$;

-- The paid model (called by the site with the database's key): now only when it is its turn.
create or replace function public.li_bg_todo(p_key text, p_limit int default 4, p_user uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $f$
declare uid uuid; items jsonb; tries int := 0;
begin
  if not _li_bg_ok(p_key) then return null; end if;
  loop
    if p_user is not null and tries = 0 then
      select u.user_id into uid from li_uploads u where u.user_id = p_user;
    else
      select u.user_id into uid from li_uploads u
       where _li_api_turn(u) and (u.check_tried_at is null or u.check_tried_at < now() - interval '50 seconds')
       order by u.check_tried_at nulls first, u.uploaded_at limit 1 for update skip locked;
    end if;
    if uid is null then return jsonb_build_object('items', '[]'::jsonb); end if;
    update li_uploads set check_tried_at = now() where user_id = uid;
    items := _li_todo_for(uid, p_limit);
    if jsonb_array_length(items) > 0 then return jsonb_build_object('user', uid, 'items', items); end if;
    update li_uploads set check_done_at = now() where user_id = uid;
    tries := tries + 1;
    if tries >= 3 or p_user is not null then return jsonb_build_object('items', '[]'::jsonb); end if;
  end loop;
end $f$;

create or replace function public.li_bg_tick() returns jsonb
language plpgsql security definer set search_path = public as $f$
declare k text; req bigint;
begin
  if not exists (select 1 from li_uploads u where _li_api_turn(u)) then return jsonb_build_object('skipped', 'not the paid model''s turn'); end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return jsonb_build_object('skipped', 'no pg_net'); end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = ''li_bg_key'' limit 1' into k;
  if k is null then return jsonb_build_object('skipped', 'no key'); end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := jsonb_build_object(''content-type'', ''application/json'', ''x-li-key'', $2), timeout_milliseconds := 58000)'
    into req using 'https://regretamin.com/api/li-check-run', k;
  return jsonb_build_object('request', req);
exception when others then
  raise warning 'li_bg_tick: %', sqlerrm;
  return jsonb_build_object('error', sqlerrm);
end $f$;

revoke all on function public._li_idle(public.li_uploads), public._li_api_turn(public.li_uploads), public.li_bot_todo(text, int, uuid), public.li_bot_verdicts(uuid, jsonb, text), public.li_bg_tick() from public, anon, authenticated;
grant execute on function public.li_bot_todo(text, int, uuid), public.li_bot_verdicts(uuid, jsonb, text) to service_role;
  $sql$;
  perform cron.unschedule(jobid) from cron.job where jobname = 'li-bg-check';
  perform cron.schedule('li-bg-check', '* * * * *', 'select public.li_bg_tick()');
end
$guard$;
