-- My investors, step 3: the startup's facts and their matches with the firms' lines ("They want / You have").
-- Additive; not applied by hand. Founder's system (claude/my-investors-rules.md, claude/my-investors-step3-answers.md):
--   * A startup (one per user and name key, the key mi_tabs groups by) has a saved list of FACTS made from its deck record.
--     Each fact keeps a quote that the endpoint verified is really in the record. A new deck version: same facts keep their matches,
--     a changed fact replaces the old one, a new fact is queued, a fact that is gone stops showing. Nothing is deleted here: the old
--     rows keep a status. The one place rows are deleted is the owner's own delete (the proposal in the next migration file, and the
--     account delete, which reaches these tables through the foreign key to auth.users).
--   * A LINE is one current row of v2_investor_principles of a firm. Matches are saved per (fact, line, line text hash).
--     mi_line_checked says up to which fact a line was judged, so a new fact is judged against all lines, a new or edited line
--     against all facts, and nothing twice.
-- Every function checks the same gate as mi_list: the caller owns the report and its research is paid (_mi_report).
-- Nobody writes the tables directly; the owner can read their own rows.
do $mig$
begin
  if to_regclass('public.v2_investor_principles') is null or to_regclass('public.firm_summary') is null or to_regclass('public.ready_reports') is null
     or to_regprocedure('public._mi_report(uuid)') is null or to_regprocedure('public._mi_rows(jsonb, text)') is null or to_regclass('auth.users') is null then
    raise notice 'prerequisites not present, skipping';
    return;
  end if;

  execute $t$create table if not exists public.mi_startups (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    name_key text not null,
    name text,
    facts_report uuid,
    facts_at timestamptz,
    created_at timestamptz not null default now(),
    unique (user_id, name_key))$t$;
  execute $t$create table if not exists public.mi_facts (
    id uuid primary key default gen_random_uuid(),
    startup_id uuid not null references public.mi_startups(id) on delete cascade,
    topic text,
    have text not null,
    quote text not null,
    slide text,
    norm text not null,
    status text not null default 'current' check (status in ('current', 'replaced', 'gone')),
    replaced_by uuid,
    first_report uuid,
    last_report uuid,
    created_at timestamptz not null default clock_timestamp())$t$;
  execute 'create index if not exists mi_facts_startup_idx on public.mi_facts (startup_id, status)';
  execute 'create index if not exists mi_facts_norm_idx on public.mi_facts (startup_id, norm)';
  execute $t$create table if not exists public.mi_fact_matches (
    fact_id uuid not null references public.mi_facts(id) on delete cascade,
    principle_id bigint not null,
    text_hash text not null,
    startup_id uuid not null references public.mi_startups(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (fact_id, principle_id, text_hash))$t$;
  execute 'create index if not exists mi_fact_matches_line_idx on public.mi_fact_matches (startup_id, principle_id)';
  execute $t$create table if not exists public.mi_line_checked (
    startup_id uuid not null references public.mi_startups(id) on delete cascade,
    principle_id bigint not null,
    text_hash text not null,
    facts_upto timestamptz not null,
    checked_at timestamptz not null default now(),
    primary key (startup_id, principle_id))$t$;
  execute $t$create table if not exists public.mi_claims (
    startup_id uuid not null references public.mi_startups(id) on delete cascade,
    kind text not null,
    until timestamptz not null,
    primary key (startup_id, kind))$t$;

  execute 'alter table public.mi_startups enable row level security';
  execute 'alter table public.mi_facts enable row level security';
  execute 'alter table public.mi_fact_matches enable row level security';
  execute 'alter table public.mi_line_checked enable row level security';
  execute 'alter table public.mi_claims enable row level security';
  execute 'drop policy if exists mi_startups_owner_select on public.mi_startups';
  execute 'create policy mi_startups_owner_select on public.mi_startups for select to authenticated using (user_id = auth.uid())';
  execute 'drop policy if exists mi_facts_owner_select on public.mi_facts';
  execute 'create policy mi_facts_owner_select on public.mi_facts for select to authenticated using (exists (select 1 from public.mi_startups s where s.id = startup_id and s.user_id = auth.uid()))';
  execute 'drop policy if exists mi_fact_matches_owner_select on public.mi_fact_matches';
  execute 'create policy mi_fact_matches_owner_select on public.mi_fact_matches for select to authenticated using (exists (select 1 from public.mi_startups s where s.id = startup_id and s.user_id = auth.uid()))';
  execute 'revoke all on public.mi_startups, public.mi_facts, public.mi_fact_matches, public.mi_line_checked, public.mi_claims from public, anon, authenticated';
  execute 'grant select on public.mi_startups, public.mi_facts, public.mi_fact_matches to authenticated';

  -- The startup of a report (made on first need). Null unless the gate passes.
  execute $fn$
create or replace function public._mi_startup(p_report uuid)
returns uuid
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare r jsonb; k text; sid uuid;
begin
  r := public._mi_report(p_report);
  if r is null then return null; end if;
  k := lower(btrim(coalesce(r->'company'->>'name', '')));
  if k = '' then return null; end if;
  insert into mi_startups (user_id, name_key, name) values (auth.uid(), k, btrim(r->'company'->>'name'))
    on conflict (user_id, name_key) do nothing;
  select id into sid from mi_startups where user_id = auth.uid() and name_key = k;
  return sid;
end
$body$$fn$;
  execute 'revoke all on function public._mi_startup(uuid) from public, anon, authenticated';

  -- The newest researched report of this startup (the one the tab follows): the same choice mi_tabs makes.
  execute $fn$
create or replace function public._mi_newest(p_user uuid, p_key text)
returns uuid
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select r.id from ready_reports r
   where r.user_id = p_user and r.result is not null and lower(btrim(coalesce(r.result->'company'->>'name', ''))) = p_key
     and public._ready_charged(r.id, 'research')
   order by coalesce(r.finished_at, r.created_at) desc, r.id limit 1
$body$$fn$;
  execute 'revoke all on function public._mi_newest(uuid, text) from public, anon, authenticated';

  -- What the endpoint needs to decide about the facts.
  execute $fn$
create or replace function public.mi_facts_state(p_report uuid)
returns jsonb
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; s mi_startups; r jsonb;
begin
  sid := public._mi_startup(p_report);
  if sid is null then return null; end if;
  select * into s from mi_startups where id = sid;
  r := public._mi_report(p_report);
  return jsonb_build_object(
    'startup', sid,
    'newest', public._mi_newest(auth.uid(), s.name_key) = p_report,
    'facts_report', s.facts_report,
    'has_record', length(coalesce(r->>'record', '')) > 200,
    'current', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'topic', f.topic, 'have', f.have, 'norm', f.norm) order by f.created_at, f.id)
                           from mi_facts f where f.startup_id = sid and f.status = 'current'), '[]'::jsonb),
    'gone', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'norm', f.norm)) from mi_facts f where f.startup_id = sid and f.status = 'gone'), '[]'::jsonb));
end
$body$$fn$;
  execute 'revoke all on function public.mi_facts_state(uuid) from public, anon';
  execute 'grant execute on function public.mi_facts_state(uuid) to authenticated, service_role';

  -- Applies the facts of a deck version. p_facts: [{topic, have, quote, slide, norm, kind: same|changed|new|revive, of}].
  -- A current fact not mentioned is gone. Only the newest researched version may do this, once per version.
  execute $fn$
create or replace function public.mi_apply_facts(p_report uuid, p_facts jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; s mi_startups; x jsonb; nid uuid; oid uuid; kind text; c_same int := 0; c_chg int := 0; c_new int := 0; c_rev int := 0; c_gone int := 0; n int;
begin
  sid := public._mi_startup(p_report);
  if sid is null then return null; end if;
  select * into s from mi_startups where id = sid for update;
  if public._mi_newest(auth.uid(), s.name_key) is distinct from p_report or s.facts_report is not distinct from p_report then
    return jsonb_build_object('skipped', true);
  end if;
  if jsonb_typeof(p_facts) <> 'array' then return jsonb_build_object('skipped', true); end if;
  for x in select e from jsonb_array_elements(p_facts) e limit 80 loop
    kind := x->>'kind';
    oid := case when (x->>'of') ~ '^[0-9a-f-]{36}$' then (x->>'of')::uuid end;
    if coalesce(btrim(x->>'have'), '') = '' or coalesce(btrim(x->>'quote'), '') = '' or coalesce(btrim(x->>'norm'), '') = '' then continue; end if;
    if kind = 'same' and oid is not null then
      update mi_facts set last_report = p_report, quote = left(x->>'quote', 400), slide = left(x->>'slide', 24)
       where id = oid and startup_id = sid and status = 'current';
      get diagnostics n = row_count; c_same := c_same + n;
    elsif kind = 'revive' and oid is not null then
      update mi_facts set status = 'current', last_report = p_report, created_at = clock_timestamp(), quote = left(x->>'quote', 400), slide = left(x->>'slide', 24)
       where id = oid and startup_id = sid and status = 'gone';
      get diagnostics n = row_count; c_rev := c_rev + n;
    elsif kind in ('changed', 'new') then
      insert into mi_facts (startup_id, topic, have, quote, slide, norm, first_report, last_report)
        values (sid, left(x->>'topic', 60), left(x->>'have', 200), left(x->>'quote', 400), left(x->>'slide', 24), left(x->>'norm', 500), p_report, p_report)
        returning id into nid;
      if kind = 'changed' and oid is not null then
        update mi_facts set status = 'replaced', replaced_by = nid where id = oid and startup_id = sid and status = 'current';
        c_chg := c_chg + 1;
      else
        c_new := c_new + 1;
      end if;
    end if;
  end loop;
  update mi_facts set status = 'gone' where startup_id = sid and status = 'current' and last_report is distinct from p_report;
  get diagnostics c_gone = row_count;
  update mi_startups set facts_report = p_report, facts_at = now() where id = sid;
  return jsonb_build_object('same', c_same, 'changed', c_chg, 'new', c_new, 'revived', c_rev, 'gone', c_gone);
end
$body$$fn$;
  execute 'revoke all on function public.mi_apply_facts(uuid, jsonb) from public, anon';
  execute 'grant execute on function public.mi_apply_facts(uuid, jsonb) to authenticated, service_role';

  -- The lines of firms, in the shape both the page and the matcher use. Text for matching = the quote when it is at most 200
  -- characters, else the summary (what the report's "You have" already uses). Same selection as v2_ready_firm_tips: current,
  -- not archived, with a summary and an https source.
  execute $fn$
create or replace function public._mi_lines(p_slugs text[])
returns table (slug text, id bigint, quote text, summary text, text text, hash text, who text, title text, year int, src text, stype text)
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select fs.slug, i.id, nullif(btrim(i.quote), ''), btrim(i.summary),
         case when nullif(btrim(i.quote), '') is not null and char_length(btrim(i.quote)) <= 200 then btrim(i.quote) else btrim(i.summary) end,
         md5(case when nullif(btrim(i.quote), '') is not null and char_length(btrim(i.quote)) <= 200 then btrim(i.quote) else btrim(i.summary) end),
         i.investor_name, i.investor_title, extract(year from i.published_at)::int, i.source_url, i.source_type
    from v2_investor_principles i join firm_summary fs on fs.firm_id = i.firm_id
   where fs.slug = any(p_slugs) and coalesce(i.is_current, true) and not coalesce(i.archived, false)
     and nullif(btrim(i.summary), '') is not null and i.source_url ~* '^https?://'
$body$$fn$;
  execute 'revoke all on function public._mi_lines(text[]) from public, anon, authenticated';

  -- The firms of the list (the engine's rows) plus the slugs the page asks for: the scope of matching.
  execute $fn$
create or replace function public._mi_scope(p_report uuid, p_extra text[])
returns text[]
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
  select coalesce(array_agg(distinct s), '{}') from (
    select f->>'slug' as s from jsonb_array_elements(coalesce(public._mi_rows(public._mi_cfg(public._mi_report(p_report)), null)->'firms', '[]'::jsonb)) f
    union select unnest((coalesce(p_extra, '{}'::text[]))[1:600])) u where s is not null
$body$$fn$;
  execute 'revoke all on function public._mi_scope(uuid, text[]) from public, anon, authenticated';

  -- The next batch of matching work: lines that have not been judged against some current facts, with those facts.
  -- All lines in a batch share the same missing facts (same facts_upto), so one model call covers them.
  execute $fn$
create or replace function public.mi_todo(p_report uuid, p_limit int default 150, p_extra text[] default '{}')
returns jsonb
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; k timestamptz; sc text[]; res jsonb; upto text;
begin
  sid := public._mi_startup(p_report);
  if sid is null then return null; end if;
  if not exists (select 1 from mi_facts where startup_id = sid and status = 'current') then
    return jsonb_build_object('facts', '[]'::jsonb, 'lines', '[]'::jsonb, 'pending', 0);
  end if;
  sc := public._mi_scope(p_report, p_extra);
  create temporary table if not exists _mi_t (slug text, id bigint, hash text, text text, grp timestamptz) on commit drop;
  delete from _mi_t;
  insert into _mi_t
    select l.slug, l.id, l.hash, l.text,
           case when c.principle_id is not null and c.text_hash = l.hash then c.facts_upto else '-infinity'::timestamptz end
      from public._mi_lines(sc) l left join mi_line_checked c on c.startup_id = sid and c.principle_id = l.id;
  delete from _mi_t t where t.grp >= (select max(f.created_at) from mi_facts f where f.startup_id = sid and f.status = 'current');
  select t.grp into k from _mi_t t order by t.slug, t.id limit 1;
  if k is null then return jsonb_build_object('facts', '[]'::jsonb, 'lines', '[]'::jsonb, 'pending', 0); end if;
  select max(f.created_at)::text into upto from mi_facts f where f.startup_id = sid and f.status = 'current';
  res := jsonb_build_object(
    'upto', upto,
    'pending', (select count(*) from _mi_t),
    'facts', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'have', f.have) order by f.created_at, f.id), '[]'::jsonb)
                from mi_facts f where f.startup_id = sid and f.status = 'current' and f.created_at > k),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'hash', b.hash, 'text', b.text, 'slug', b.slug)), '[]'::jsonb)
                from (select * from _mi_t t where t.grp = k order by t.slug, t.id limit greatest(1, least(coalesce(p_limit, 150), 300))) b));
  return res;
end
$body$$fn$;
  execute 'revoke all on function public.mi_todo(uuid, int, text[]) from public, anon';
  execute 'grant execute on function public.mi_todo(uuid, int, text[]) to authenticated, service_role';

  -- Saves what the model decided for a batch: the matches, and that these lines were judged against the facts up to p_upto.
  -- p_lines: [{id, hash}]; p_matches: [{line, fact}]. Only this startup's current facts and only the batch's lines are accepted.
  execute $fn$
create or replace function public.mi_apply_matches(p_report uuid, p_upto text, p_lines jsonb, p_matches jsonb)
returns int
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; up timestamptz; n int := 0;
begin
  sid := public._mi_startup(p_report);
  if sid is null or jsonb_typeof(p_lines) <> 'array' then return null; end if;
  up := p_upto::timestamptz;
  create temporary table if not exists _mi_b (id bigint, hash text) on commit drop;
  delete from _mi_b;
  insert into _mi_b select (e->>'id')::bigint, e->>'hash' from jsonb_array_elements(p_lines) e limit 300;
  if jsonb_typeof(p_matches) = 'array' then
    insert into mi_fact_matches (fact_id, principle_id, text_hash, startup_id)
      select f.id, b.id, b.hash, sid
        from jsonb_array_elements(p_matches) m
        join _mi_b b on b.id = (m->>'line')::bigint
        join mi_facts f on f.id::text = m->>'fact' and f.startup_id = sid and f.status = 'current'
      on conflict do nothing;
    get diagnostics n = row_count;
  end if;
  insert into mi_line_checked (startup_id, principle_id, text_hash, facts_upto)
    select sid, b.id, b.hash, up from _mi_b b
    on conflict (startup_id, principle_id) do update
      set text_hash = excluded.text_hash, checked_at = now(),
          facts_upto = case when mi_line_checked.text_hash = excluded.text_hash then greatest(mi_line_checked.facts_upto, excluded.facts_upto) else excluded.facts_upto end;
  return n;
end
$body$$fn$;
  execute 'revoke all on function public.mi_apply_matches(uuid, text, jsonb, jsonb) from public, anon';
  execute 'grant execute on function public.mi_apply_matches(uuid, text, jsonb, jsonb) to authenticated, service_role';

  -- A short claim so two open tabs do not pay for the same work twice.
  execute $fn$
create or replace function public.mi_claim(p_report uuid, p_kind text, p_secs int default 90)
returns boolean
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; n int;
begin
  sid := public._mi_startup(p_report);
  if sid is null or p_kind not in ('facts', 'match') then return false; end if;
  insert into mi_claims (startup_id, kind, until) values (sid, p_kind, now() + make_interval(secs => greatest(10, least(coalesce(p_secs, 90), 300))))
    on conflict (startup_id, kind) do update set until = excluded.until where mi_claims.until < now();
  get diagnostics n = row_count;
  return n = 1;
end
$body$$fn$;
  execute 'revoke all on function public.mi_claim(uuid, text, int) from public, anon';
  execute 'grant execute on function public.mi_claim(uuid, text, int) to authenticated, service_role';
  execute $fn$
create or replace function public.mi_release(p_report uuid, p_kind text)
returns void
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid;
begin
  sid := public._mi_startup(p_report);
  if sid is not null then delete from mi_claims where startup_id = sid and kind = p_kind; end if;
end
$body$$fn$;
  execute 'revoke all on function public.mi_release(uuid, text) from public, anon';
  execute 'grant execute on function public.mi_release(uuid, text) to authenticated, service_role';

  -- For the page: the lines of the firms it shows, each with the "You have" of the saved facts that answer it.
  -- Matches of replaced or gone facts, and of an older text of an edited line, do not show.
  execute $fn$
create or replace function public.mi_lines(p_report uuid, p_slugs text[])
returns jsonb
language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; res jsonb; pend int;
begin
  sid := public._mi_startup(p_report);
  if sid is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('slug', g.slug, 'lines', g.lines) order by g.slug), '[]'::jsonb) into res from (
    select l.slug, jsonb_agg(jsonb_build_object('id', l.id, 'quote', l.quote, 'summary', l.summary, 'who', l.who, 'year', l.year, 'src', l.src, 'type', l.stype,
             'have', (select jsonb_agg(f.have order by f.created_at) from mi_fact_matches m join mi_facts f on f.id = m.fact_id
                       where m.startup_id = sid and m.principle_id = l.id and m.text_hash = l.hash and f.status = 'current'))
           order by (exists (select 1 from mi_fact_matches m join mi_facts f on f.id = m.fact_id where m.startup_id = sid and m.principle_id = l.id and m.text_hash = l.hash and f.status = 'current')) desc,
                    l.year desc nulls last, (l.quote is not null) desc, l.id) as lines
      from public._mi_lines((coalesce(p_slugs, '{}'::text[]))[1:600]) l group by l.slug) g;
  select count(*) into pend from public._mi_lines((coalesce(p_slugs, '{}'::text[]))[1:600]) l
    left join mi_line_checked c on c.startup_id = sid and c.principle_id = l.id
   where exists (select 1 from mi_facts f where f.startup_id = sid and f.status = 'current')
     and (c.principle_id is null or c.text_hash <> l.hash or c.facts_upto < (select max(f.created_at) from mi_facts f where f.startup_id = sid and f.status = 'current'));
  return jsonb_build_object('firms', res, 'pending', pend, 'facts', (select count(*) from mi_facts f where f.startup_id = sid and f.status = 'current'));
end
$body$$fn$;
  execute 'revoke all on function public.mi_lines(uuid, text[]) from public, anon';
  execute 'grant execute on function public.mi_lines(uuid, text[]) to authenticated, service_role';
end
$mig$;
