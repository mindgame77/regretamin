-- Deck research by the owner's research bot instead of the model API, per account (founder, 4 Dec 2026).
-- ADDITIVE ONLY. Nothing that exists is changed: report_claim, report_progress, report_charge and the rest work as they do. The site
-- calls the functions below only for an account listed in the Cloudflare variable DECK_ENGINE_BOT (empty = nobody, the default).
--
--   app_settings deck_bot_ids       which bots may take deck jobs: comma-separated bots.ingest_keys.bot_id values.
--   deck_research_jobs              one row per queued research: queued -> working -> done (the bot's answers in result) | failed.
--                                   prompts = the exact questions the API path would ask for this report. Service role only.
--   report_bot_queue(report,job,prompts)  founder's own report: queues a job, or says how it stands ('queued' | 'working' |
--                                   'answered' | 'fallback' | 'busy'). 'fallback' = the bot failed or took over 15 minutes: the API
--                                   path makes the report. Owner only.
--   report_bot_claim(report)        founder's own report: takes the row for the run that finishes from the bot's answers.
--   report_bot_fallback(report)     founder's own report: takes the row for the API run after a 'fallback'.
--   deck_bot_next / deck_bot_claim / deck_bot_submit / deck_bot_fail
--                                   the bot's side, service role only (the edge function deck-research-bot checks the bot's ingest
--                                   key and deck_bot_ids, and signs the deck link).

-- Safe to apply more than once. A database without ready_reports, app_settings or bots.ingest_keys (the CI test database) skips it.
do $wrapbot$
begin
  if to_regclass('public.ready_reports') is null or to_regclass('public.app_settings') is null or to_regclass('bots.ingest_keys') is null then
    raise notice 'deck_research_bot: skipped (ready_reports, app_settings or bots.ingest_keys missing)';
    return;
  end if;
  execute $mig$
insert into public.app_settings(key, value) values ('deck_bot_ids', 'toxy-deck-bot') on conflict (key) do nothing;

create table if not exists public.deck_research_jobs (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.ready_reports(id) on delete cascade,
  user_id uuid not null,
  deck_path text not null,
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'failed')),
  bot_id text,
  prompts jsonb,
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz
);
create index if not exists deck_research_jobs_report on public.deck_research_jobs(report_id, created_at desc);
create index if not exists deck_research_jobs_open on public.deck_research_jobs(created_at) where status in ('queued', 'working');
alter table public.deck_research_jobs enable row level security;
revoke all on public.deck_research_jobs from public, anon, authenticated;
comment on table public.deck_research_jobs is 'Deck research done by the owner''s bot (accounts in DECK_ENGINE_BOT). result = the answers (RUNBOOK). Service role only. A job open longer than 15 minutes is expired and the API makes the report.';

-- A job still open after 15 minutes is expired (failed, 'timeout'): the founder's page then gets the report from the API.
create or replace function public.deck_bot_expire() returns integer
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare n integer;
begin
  update deck_research_jobs set status = 'failed', error = 'timeout: no answer within 15 minutes', finished_at = now()
   where status in ('queued', 'working') and created_at < now() - interval '15 minutes';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.deck_bot_expire() from public, anon, authenticated;

create or replace function public.report_bot_queue(p_report uuid, p_job jsonb, p_prompts jsonb default null) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare r ready_reports; j deck_research_jobs;
begin
  if auth.uid() is null then return jsonb_build_object('status', 'sign_in'); end if;
  perform deck_bot_expire();
  select * into r from ready_reports where id = p_report and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if r.status = 'done' then return jsonb_build_object('status', 'busy'); end if;
  -- a run that is alive on this row (from the bot's answers, or the API's) is left alone
  if r.status = 'working' and coalesce(r.result->'job'->>'bot', '') in ('', 'finishing', 'api')
     and coalesce(nullif(r.result->'job'->>'beat', '')::timestamptz, '-infinity'::timestamptz) >= now() - interval '4 minutes' then
    return jsonb_build_object('status', 'busy');
  end if;
  select * into j from deck_research_jobs where report_id = p_report order by created_at desc limit 1;
  -- answers that a finishing run already failed on are not used again: the API makes this report
  if found and j.status = 'done' and r.status = 'failed' then
    update deck_research_jobs set status = 'failed', error = coalesce(r.error, 'the run from these answers failed') where id = j.id;
    j.status := 'failed';
  end if;
  if found and j.status = 'failed' then return jsonb_build_object('status', 'fallback', 'job_id', j.id); end if;
  if found and j.status in ('queued', 'working') then return jsonb_build_object('status', j.status, 'job_id', j.id, 'new', false); end if;
  if found and j.status = 'done' then return jsonb_build_object('status', 'answered', 'job_id', j.id, 'answers', j.result); end if;
  insert into deck_research_jobs(report_id, user_id, deck_path, prompts)
    values (p_report, auth.uid(), r.deck_path, case when jsonb_typeof(p_prompts) = 'object' then p_prompts end) returning * into j;
  update ready_reports set status = 'working', error = null,
         result = jsonb_set(coalesce(result, '{}'::jsonb), '{job}',
                    coalesce(result->'job', '{}'::jsonb) || coalesce(case when jsonb_typeof(p_job) = 'object' then p_job end, '{}'::jsonb)
                    || jsonb_build_object('v', 1, 'kind', 'full', 'bot', 'queued', 'bot_since', now(), 'beat', now(), 'fail', null), true)
   where id = p_report;
  return jsonb_build_object('status', 'queued', 'job_id', j.id, 'new', true);
end $$;

create or replace function public.report_bot_claim(p_report uuid) returns boolean
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare n integer;
begin
  if auth.uid() is null then return false; end if;
  update ready_reports r set error = null,
         result = jsonb_set(r.result, '{job}', (r.result->'job') || jsonb_build_object('bot', 'finishing', 'beat', now(), 'fail', null), true)
   where r.id = p_report and r.user_id = auth.uid() and r.status = 'working' and r.result->'job'->>'kind' = 'full'
     and (r.result->'job'->>'bot' = 'answered'
          or (r.result->'job'->>'bot' = 'finishing' and coalesce(nullif(r.result->'job'->>'beat', '')::timestamptz, '-infinity'::timestamptz) < now() - interval '4 minutes'));
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- After a 'fallback': the API path takes the row (once). A row that already failed is taken by report_claim as today.
create or replace function public.report_bot_fallback(p_report uuid) returns boolean
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare n integer;
begin
  if auth.uid() is null then return false; end if;
  update ready_reports r set error = null,
         result = jsonb_set(r.result, '{job}', (r.result->'job') || jsonb_build_object('bot', 'api', 'beat', now(), 'fail', null), true)
   where r.id = p_report and r.user_id = auth.uid() and r.status = 'working' and r.result->'job'->>'kind' = 'full'
     and r.result->'job'->>'bot' in ('queued', 'answered', 'fallback');
  get diagnostics n = row_count;
  return n = 1;
end $$;

revoke all on function public.report_bot_queue(uuid, jsonb, jsonb), public.report_bot_claim(uuid), public.report_bot_fallback(uuid) from public, anon;
grant execute on function public.report_bot_queue(uuid, jsonb, jsonb), public.report_bot_claim(uuid), public.report_bot_fallback(uuid) to authenticated;

-- ---- the bot's side (service role only) ----------------------------------------------------------------------------------------
create or replace function public.deck_bot_allowed(p_bot text) returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select coalesce(p_bot, '') <> '' and p_bot = any(string_to_array(regexp_replace(coalesce((select value from app_settings where key = 'deck_bot_ids'), ''), '\s', '', 'g'), ','))
$$;

-- The bot_id of an ingest key (ingest_auth returns its id), only when that bot is in deck_bot_ids; otherwise null.
create or replace function public.deck_bot_of_key(p_key uuid) returns text
language sql stable security definer set search_path to 'public', 'bots', 'pg_temp' as $$
  select k.bot_id from bots.ingest_keys k where k.id = p_key and k.active and public.deck_bot_allowed(k.bot_id)
$$;

-- Jobs waiting for the bot (queued ones, and ones taken more than 10 minutes ago without an answer), with the questions to answer.
create or replace function public.deck_bot_next(p_limit integer default 5) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare out jsonb;
begin
  perform deck_bot_expire();
  select coalesce(jsonb_agg(jsonb_build_object('job_id', j.id, 'report_id', j.report_id, 'status', j.status, 'created_at', j.created_at,
           'expires_at', j.created_at + interval '15 minutes', 'deck_path', j.deck_path, 'deck_name', r.deck_name, 'note', r.note,
           'linkedin', r.linkedin, 'prompts', j.prompts) order by j.created_at), '[]'::jsonb) into out
    from (select * from deck_research_jobs
           where status = 'queued' or (status = 'working' and claimed_at < now() - interval '10 minutes')
           order by created_at limit greatest(1, least(coalesce(p_limit, 5), 20))) j
    join ready_reports r on r.id = j.report_id;
  return out;
end $$;

-- Takes one job (a 10-minute hold, renewed by claiming again) and returns it with the questions; null when it is not open.
create or replace function public.deck_bot_claim(p_job uuid, p_bot text) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare j deck_research_jobs; r ready_reports;
begin
  perform deck_bot_expire();
  update deck_research_jobs set status = 'working', bot_id = p_bot, claimed_at = now()
   where id = p_job and (status = 'queued' or (status = 'working' and (bot_id = p_bot or claimed_at < now() - interval '10 minutes')))
  returning * into j;
  if not found then return null; end if;
  select * into r from ready_reports where id = j.report_id;
  return jsonb_build_object('job_id', j.id, 'report_id', j.report_id, 'status', j.status, 'created_at', j.created_at,
    'expires_at', j.created_at + interval '15 minutes', 'deck_path', j.deck_path, 'deck_name', r.deck_name, 'note', r.note,
    'linkedin', r.linkedin, 'prompts', j.prompts);
end $$;

-- The answers, in the shape the API's model calls give. The report row is told they are in; the founder's page then presses again
-- and /api/report finishes the report from them (the same code as the API path). Refused after 15 minutes (the API has it then).
create or replace function public.deck_bot_submit(p_job uuid, p_bot text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare j deck_research_jobs;
begin
  if coalesce(jsonb_typeof(p_answers), '') <> 'object' or coalesce(jsonb_typeof(p_answers->'reading'), '') <> 'object'
     or coalesce(jsonb_typeof(p_answers->'research'), '') <> 'object' then
    return jsonb_build_object('status', 'bad_request', 'error', 'answers must be an object with reading and research objects');
  end if;
  perform deck_bot_expire();
  select * into j from deck_research_jobs where id = p_job for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if j.status not in ('queued', 'working') then return jsonb_build_object('status', 'not_open', 'job_status', j.status, 'error', j.error); end if;
  update deck_research_jobs set status = 'done', result = p_answers, bot_id = coalesce(bot_id, p_bot), finished_at = now(), error = null where id = p_job;
  update ready_reports r set result = jsonb_set(r.result, '{job}', (r.result->'job') || jsonb_build_object('bot', 'answered'), true)
   where r.id = j.report_id and r.status = 'working' and r.result->'job'->>'bot' = 'queued';
  return jsonb_build_object('status', 'ok', 'job_id', p_job, 'report_id', j.report_id);
end $$;

-- The bot cannot do it: the job fails and the report row is marked for the API ('fallback'); the founder's page presses again and
-- the API makes the report. Nothing is charged for the bot's try.
create or replace function public.deck_bot_fail(p_job uuid, p_bot text, p_error text) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare j deck_research_jobs;
begin
  select * into j from deck_research_jobs where id = p_job for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if j.status not in ('queued', 'working') then return jsonb_build_object('status', 'not_open', 'job_status', j.status); end if;
  update deck_research_jobs set status = 'failed', error = left(coalesce(p_error, 'failed'), 1200), bot_id = coalesce(bot_id, p_bot), finished_at = now() where id = p_job;
  update ready_reports r set result = jsonb_set(r.result, '{job}', (r.result->'job') || jsonb_build_object('bot', 'fallback'), true)
   where r.id = j.report_id and r.status = 'working' and r.result->'job'->>'bot' = 'queued';
  return jsonb_build_object('status', 'ok');
end $$;

revoke all on function public.deck_bot_allowed(text), public.deck_bot_of_key(uuid), public.deck_bot_next(integer), public.deck_bot_claim(uuid, text), public.deck_bot_submit(uuid, text, jsonb), public.deck_bot_fail(uuid, text, text) from public, anon, authenticated;
grant execute on function public.deck_bot_expire(), public.deck_bot_allowed(text), public.deck_bot_of_key(uuid), public.deck_bot_next(integer), public.deck_bot_claim(uuid, text), public.deck_bot_submit(uuid, text, jsonb), public.deck_bot_fail(uuid, text, text) to service_role;
$mig$;
end
$wrapbot$;
