-- People you know: the web check in the background (18 Dec 2026, Olexi: "Can we do it on the background?" - yes).
-- The page's check only ran while the founder kept the page open; the first tester left after two minutes with 60 people unchecked.
-- Now pg_cron calls li_bg_tick every minute; while an account is waiting it asks the site (/api/li-check-run, pg_net) to check a
-- few people. The site proves itself with the key the database sent (Vault secret li_bg_key), checked inside li_bg_todo and
-- li_bg_verdicts, which is why those two may be called with the public key: without the secret they return nothing.
-- New: li_uploads.check_done_at, check_tried_at; _li_todo_for, _li_bg_ok, _li_bg_waiting, li_bg_todo, li_bg_verdicts, li_bg_tick;
-- the cron job li-bg-check. Guarded: a database without the web check, Vault or pg_cron (CI) skips it.

do $guard$
begin
  if to_regprocedure('public.li_todo(int)') is null or to_regclass('vault.secrets') is null
     or not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'people_you_know_background: skipped';
    return;
  end if;
  execute $sql$
alter table public.li_uploads add column if not exists check_done_at timestamptz, add column if not exists check_tried_at timestamptz;

-- li_todo for an account given by id, taking people from the END of the list (the page's own check takes them from the start).
do $mk$
declare src text; a text := 'order by a.slug, a.kind, a.target_id limit';
begin
  select p.prosrc into src from pg_proc p where p.oid = 'public.li_todo(int)'::regprocedure;
  if position(a in src) = 0 or position('auth.uid()' in src) = 0 then raise exception 'li_todo is not the function this was written for'; end if;
  src := replace(replace(src, 'auth.uid()', 'p_user'), a, 'order by a.slug desc, a.kind, a.target_id limit');
  execute format('create or replace function public._li_todo_for(p_user uuid, p_limit int default 4) returns jsonb
    language sql stable security definer set search_path = public as %L', src);
end $mk$;

create or replace function public._li_bg_ok(p_key text) returns boolean
language plpgsql stable security definer set search_path = public as $f$
declare k text;
begin
  if p_key is null or length(p_key) < 32 then return false; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = ''li_bg_key'' limit 1' into k;
  return k is not null and k = p_key;
exception when others then return false;
end $f$;

-- An account still has people to check when it was never finished, was uploaded again since, or was finished over a week ago
-- (our own data moves, so new people can become checkable).
create or replace function public._li_bg_waiting(u public.li_uploads) returns boolean
language sql stable as $f$
  select u.check_done_at is null or u.check_done_at < u.uploaded_at or u.check_done_at < now() - interval '7 days'
$f$;

-- The next few people to check, for one account. p_user: carry on with that account; without it the account that has waited longest.
-- Null for a wrong key. {items: []} when nobody is waiting.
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
       where _li_bg_waiting(u) and (u.check_tried_at is null or u.check_tried_at < now() - interval '50 seconds')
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

-- Save the background check's answers for one account. Null for a wrong key.
create or replace function public.li_bg_verdicts(p_key text, p_user uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if not _li_bg_ok(p_key) then return null; end if;
  if p_user is null or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then return 0; end if;
  insert into li_checks (user_id, li_slug, kind, target_id, status, source_url)
  select p_user, r->>'slug', r->>'kind', (r->>'target_id')::bigint,
         case when r->>'status' in ('yes', 'no') then r->>'status' else 'unknown' end,
         case when (r->>'url') ~ '^https?://' then left(r->>'url', 500) end
  from jsonb_array_elements(p_items) r
  where r->>'kind' in ('founder', 'works') and (r->>'target_id') ~ '^\d+$'
    and exists (select 1 from li_connections c where c.user_id = p_user and c.li_slug = r->>'slug')
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 and exists (select 1 from jsonb_array_elements(p_items) r where r->>'status' = 'yes') then perform _li_refresh(p_user); end if;
  return n;
end $f$;

-- Once a minute (pg_cron): when an account is waiting, ask the site to check a few of its people.
create or replace function public.li_bg_tick() returns jsonb
language plpgsql security definer set search_path = public as $f$
declare k text; req bigint;
begin
  if not exists (select 1 from li_uploads u where _li_bg_waiting(u)) then return jsonb_build_object('skipped', 'nobody waiting'); end if;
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

revoke all on function public._li_todo_for(uuid, int), public._li_bg_ok(text), public._li_bg_waiting(public.li_uploads), public.li_bg_tick() from public, anon, authenticated;
revoke all on function public.li_bg_todo(text, int, uuid), public.li_bg_verdicts(text, uuid, jsonb) from public, authenticated;
grant execute on function public.li_bg_todo(text, int, uuid), public.li_bg_verdicts(text, uuid, jsonb) to anon;

-- The key the database sends with each request: made here, kept in Vault, never written anywhere else.
do $key$
begin
  if not exists (select 1 from vault.secrets where name = 'li_bg_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'li_bg_key', 'People you know: the background web check calls /api/li-check-run with this');
  end if;
end $key$;
  $sql$;
  perform cron.unschedule(jobid) from cron.job where jobname = 'li-bg-check';
  perform cron.schedule('li-bg-check', '* * * * *', 'select public.li_bg_tick()');
end
$guard$;
