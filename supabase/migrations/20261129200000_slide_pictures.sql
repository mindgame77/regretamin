-- Slide pictures in the report, and removing the original deck 3 days after the report (claude/plans/slide-pictures.md,
-- founder 29 Nov 2026). Additive only: two columns on ready_reports, a private bucket for the pictures, a log table, four
-- functions for the daily job, and its schedule. Nothing existing is changed or deleted. The `decks` bucket is not touched.
--
-- The job starts in list-only mode (app_settings 'deck_retention_mode' = 'list'): it writes what it would remove to
-- deck_retention_log and removes nothing. After the founder's yes the PM switches it on with
--   update public.app_settings set value = 'delete' where key = 'deck_retention_mode';
-- The 3 days (founder, 30 Nov; was 30) are one constant, DAYS in supabase/functions/deck-retention/index.ts.
do $wrapci$
begin
  if to_regclass('public.ready_reports') is null then
    raise notice 'ready_reports not present, skipping';
    return;
  end if;

  -- What the page knows about the pictures: {"n": 12, "w": 1200, "h": 675, "bytes": [..], "at": "..."}; null when there are none.
  execute 'alter table public.ready_reports add column if not exists slides jsonb';
  -- When the daily job removed the original PDF (the report and the pictures stay).
  execute 'alter table public.ready_reports add column if not exists deck_removed_at timestamptz';

  -- The pictures: private, JPEG only, 400 KB a file at most. A founder writes, reads and deletes only under their own user id,
  -- the same rules as `decks`. Path: <user id>/<report id>/<slide number>.jpg
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    execute $q$insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
             values ('deck-slides', 'deck-slides', false, 409600, array['image/jpeg']) on conflict (id) do nothing$q$;
    execute 'drop policy if exists deck_slides_owner_insert on storage.objects';
    execute 'drop policy if exists deck_slides_owner_select on storage.objects';
    execute 'drop policy if exists deck_slides_owner_delete on storage.objects';
    execute $q$create policy deck_slides_owner_insert on storage.objects for insert to authenticated
             with check (bucket_id = 'deck-slides' and (storage.foldername(name))[1] = auth.uid()::text)$q$;
    execute $q$create policy deck_slides_owner_select on storage.objects for select to authenticated
             using (bucket_id = 'deck-slides' and (storage.foldername(name))[1] = auth.uid()::text)$q$;
    execute $q$create policy deck_slides_owner_delete on storage.objects for delete to authenticated
             using (bucket_id = 'deck-slides' and (storage.foldername(name))[1] = auth.uid()::text)$q$;
  end if;
end
$wrapci$;

-- The switch. 'list' writes what would be removed; 'delete' removes. Starts as 'list'.
do $$
begin
  if to_regclass('public.app_settings') is not null then
    insert into public.app_settings (key, value) values ('deck_retention_mode', 'list') on conflict (key) do nothing;
  end if;
end $$;

-- One row per deck the job looked at, per run: what it would do (list) or did (delete). Admin only: no grants.
create table if not exists public.deck_retention_log (
  id bigserial primary key,
  run_at timestamptz not null default now(),
  mode text not null check (mode in ('list', 'delete')),
  report_id uuid not null,
  deck_name text,
  deck_path text,
  status text,
  age_days integer,
  action text not null check (action in ('would_delete', 'deleted', 'already_gone', 'error')),
  error text
);
alter table public.deck_retention_log enable row level security;
revoke all on table public.deck_retention_log from public, anon, authenticated;
revoke all on sequence public.deck_retention_log_id_seq from public, anon, authenticated;
create index if not exists deck_retention_log_run_idx on public.deck_retention_log (run_at desc);

do $wrapci$
begin
  if to_regclass('public.ready_reports') is null then return; end if;

  -- The mode the job runs in. Anything but 'delete' is list-only.
  execute $fn$
create or replace function public.deck_retention_mode() returns text
language sql stable security definer set search_path = public as $body$
  select case when (select value from app_settings where key = 'deck_retention_mode') = 'delete' then 'delete' else 'list' end
$body$
$fn$;

  -- Every report whose original PDF is older than p_days after the report was finished (or, for a report that failed or never
  -- finished, after it was created) and is still there. Reports, whatever their status; oldest first.
  execute $fn$
create or replace function public.deck_retention_due(p_days integer, p_limit integer default 200)
returns table (report_id uuid, deck_path text, deck_name text, status text, age_days integer)
language sql stable security definer set search_path = public as $body$
  select r.id, r.deck_path, r.deck_name, r.status,
         floor(extract(epoch from (now() - coalesce(r.finished_at, r.created_at))) / 86400)::integer
  from ready_reports r
  where r.deck_removed_at is null and r.deck_path is not null and r.deck_path <> ''
    and coalesce(r.finished_at, r.created_at) < now() - make_interval(days => greatest(coalesce(p_days, 3), 1))
  order by coalesce(r.finished_at, r.created_at)
  limit greatest(1, least(coalesce(p_limit, 200), 1000))
$body$
$fn$;

  -- One line in the log. Only a 'deleted' or 'already_gone' line in delete mode marks the report (deck_removed_at); list mode
  -- never changes a report.
  execute $fn$
create or replace function public.deck_retention_record(p_report uuid, p_mode text, p_action text, p_error text default null)
returns void language plpgsql security definer set search_path = public as $body$
declare r record;
begin
  select id, deck_path, deck_name, status, floor(extract(epoch from (now() - coalesce(finished_at, created_at))) / 86400)::integer as age
    into r from ready_reports where id = p_report;
  if r.id is null then return; end if;
  insert into deck_retention_log (mode, report_id, deck_name, deck_path, status, age_days, action, error)
  values (case when p_mode = 'delete' then 'delete' else 'list' end, r.id, r.deck_name, r.deck_path, r.status, r.age, p_action, left(p_error, 500));
  if p_mode = 'delete' and p_action in ('deleted', 'already_gone') then
    update ready_reports set deck_removed_at = now() where id = p_report and deck_removed_at is null;
  end if;
end
$body$
$fn$;

  -- The key the daily schedule sends to the job (kept in Vault, never leaves the database).
  execute $fn$
create or replace function public.deck_retention_key_ok(p_key text) returns boolean
language plpgsql stable security definer set search_path = public as $body$
declare k text;
begin
  execute 'select decrypted_secret from vault.decrypted_secrets where name = ''deck_retention_key'' limit 1' into k;
  return k is not null and p_key is not null and k = p_key;
exception when others then return false;
end
$body$
$fn$;

  -- Called once a day by pg_cron: asks the deck-retention function to run (pg_net).
  execute $fn$
create or replace function public.deck_retention_tick() returns jsonb
language plpgsql security definer set search_path = public as $body$
declare k text; req bigint;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return jsonb_build_object('skipped', 'no pg_net'); end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = ''deck_retention_key'' limit 1' into k;
  if k is null then return jsonb_build_object('skipped', 'no key'); end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := jsonb_build_object(''content-type'', ''application/json'', ''x-retention-key'', $2))'
    into req using 'https://sxxgvkdwgiouyqciztec.supabase.co/functions/v1/deck-retention', k;
  return jsonb_build_object('request', req);
exception when others then
  raise warning 'deck_retention_tick: %', sqlerrm;
  return jsonb_build_object('error', sqlerrm);
end
$body$
$fn$;

  execute 'revoke all on function public.deck_retention_mode(), public.deck_retention_due(integer, integer), public.deck_retention_record(uuid, text, text, text), public.deck_retention_key_ok(text), public.deck_retention_tick() from public, anon, authenticated';
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.deck_retention_mode(), public.deck_retention_due(integer, integer), public.deck_retention_record(uuid, text, text, text), public.deck_retention_key_ok(text) to service_role';
  end if;
end
$wrapci$;

-- The schedule (Supabase only: pg_cron present): every day at 04:17 UTC. Its key is made once in Vault, never printed.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regproc('public.deck_retention_tick') is not null then
    if to_regclass('vault.secrets') is not null then
      execute 'select vault.create_secret(encode(extensions.gen_random_bytes(24), ''hex''), ''deck_retention_key'', ''pg_cron -> deck-retention'')
               where not exists (select 1 from vault.secrets where name = ''deck_retention_key'')';
    end if;
    execute $c$select cron.schedule('regretamin-deck-retention', '17 4 * * *', 'select public.deck_retention_tick()')$c$;
  end if;
end $$;

-- PM review, 30 Nov (point 3): the browser saves the pictures' list through this function, which sets `slides` and nothing
-- else, only on the caller's own report and only once. The pictures do not depend on the broad owner-update rule on
-- ready_reports (which today lets an owner change any column of their own row, `result` and `status` included).
do $wrapci$
begin
  if to_regclass('public.ready_reports') is null then return; end if;
  execute $fn$
create or replace function public.ready_slides_save(p_report uuid, p_slides jsonb) returns boolean
language plpgsql volatile security definer set search_path = public as $body$
declare uid uuid := auth.uid(); n integer; ok_rows integer;
begin
  if uid is null or p_report is null or p_slides is null or jsonb_typeof(p_slides) <> 'object' then return false; end if;
  n := case when jsonb_typeof(p_slides->'n') = 'number' then (p_slides->>'n')::numeric::integer end;
  if n is null or n < 1 or n > 40 then return false; end if;
  if jsonb_typeof(p_slides->'bytes') <> 'array' or jsonb_array_length(p_slides->'bytes') <> n then return false; end if;
  if exists (select 1 from jsonb_array_elements(p_slides->'bytes') b
             where jsonb_typeof(b) <> 'number' or (b #>> '{}')::numeric < 0 or (b #>> '{}')::numeric > 409600) then return false; end if;
  if coalesce((p_slides->>'w')::numeric, 0) not between 1 and 4000 or coalesce((p_slides->>'h')::numeric, 0) not between 1 and 12000 then return false; end if;
  update ready_reports
     set slides = jsonb_build_object('n', n, 'w', (p_slides->>'w')::numeric::integer, 'h', (p_slides->>'h')::numeric::integer,
                                     'bytes', p_slides->'bytes', 'at', now())
   where id = p_report and user_id = uid and slides is null;
  get diagnostics ok_rows = row_count;
  return ok_rows = 1;
exception when others then
  return false;
end
$body$
$fn$;
  execute 'revoke all on function public.ready_slides_save(uuid, jsonb) from public, anon';
  execute 'grant execute on function public.ready_slides_save(uuid, jsonb) to authenticated';
end
$wrapci$;
