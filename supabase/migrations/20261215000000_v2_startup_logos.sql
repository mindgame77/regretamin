-- 14 Dec 2026 (Alex: startup logos should be on record in the database, as firm logos are).
-- Startup logo pictures live in the logo storage (R2 bucket regretamin-logos) as s-<startup id>.png, served at
-- https://regretamin.com/assets/logos/s-<startup id>.png. The website publishes the ids of all startups that have one in
-- https://regretamin.com/assets/logos/startup-ids.json (made from the bucket, 10 minutes of cache). This table is the database's
-- copy of that list, and v2_startup_logos_sync() refreshes it from that file, the same way v2_firm_logos_sync() does for firms:
--   select v2_startup_logos_sync();
-- after new logos are uploaded. With the startup id on record, pages can match a logo by id rather than by name, so startups
-- whose name another startup shares get theirs too. New table and function; nothing existing changes.
-- Apply after the website change that publishes startup-ids.json is live (same pull request).
do $wrapci$
begin
  if to_regclass('public.v2_startups') is null then
    raise notice 'v2_startups is not here, nothing to do'; return;
  end if;

  create table if not exists public.v2_startup_logos (
    startup_id bigint primary key,
    file text not null,
    added_at timestamptz not null default now(),
    seen_at timestamptz not null default now());
  alter table public.v2_startup_logos enable row level security;
  comment on table public.v2_startup_logos is
    'Which startups have a logo on the website and where the picture is (path on regretamin.com). A copy of assets/logos/startup-ids.json, refreshed by v2_startup_logos_sync().';

  execute $m1$
create or replace function public.v2_startup_logos_sync()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare r record; arr jsonb; n_site int; n_rows int; n_gone int;
begin
  select status, content into r from extensions.http_get('https://regretamin.com/assets/logos/startup-ids.json');
  if r.status is distinct from 200 then return jsonb_build_object('ok', false, 'why', 'the file answered ' || coalesce(r.status::text, 'nothing')); end if;
  arr := r.content::jsonb;
  if jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) < 100 then return jsonb_build_object('ok', false, 'why', 'the file does not look like the list of startups'); end if;
  n_site := jsonb_array_length(arr);
  insert into v2_startup_logos (startup_id, file)
  select s.startup_id, 'assets/logos/s-' || s.startup_id || '.png'
  from (select distinct (x.v)::bigint id from jsonb_array_elements_text(arr) x(v) where x.v ~ '^[0-9]+$') ids
  join v2_startups s on s.startup_id = ids.id
  on conflict (startup_id) do update set file = excluded.file, seen_at = now();
  -- a logo taken off the website leaves the record too
  delete from v2_startup_logos l where not exists (select 1 from jsonb_array_elements_text(arr) x(v) where x.v = l.startup_id::text);
  get diagnostics n_gone = row_count;
  select count(*) into n_rows from v2_startup_logos;
  return jsonb_build_object('ok', true, 'on_the_website', n_site, 'on_record', n_rows, 'removed', n_gone);
end
$function$
  $m1$;
  revoke all on function public.v2_startup_logos_sync() from public, anon, authenticated;
end $wrapci$;
