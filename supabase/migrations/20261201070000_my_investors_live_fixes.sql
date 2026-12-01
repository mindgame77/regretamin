-- My investors: the three functions the PM changed on live (1 Dec 2026), brought into the repo as they are on live. Applying this on live changes nothing.
--  mi_lines         read-only: asks _mi_report and _mi_startup_read, never _mi_startup (which inserts); the API runs it in a read-only transaction.
--  mi_todo          no unfiltered DELETE: the API roles run with safeupdate ("DELETE requires a WHERE clause"). The work table is filled once, already filtered.
--  mi_apply_matches no unfiltered DELETE, no work table: the batch is read straight from the argument.
-- Text copied from pg_get_functiondef on live (grants as in 20261130210000_my_investors_matching.sql).
do $wraplive$
begin
  if to_regprocedure('public._mi_startup_read(uuid)') is null or to_regprocedure('public._mi_lines(text[])') is null or to_regprocedure('public._mi_scope(uuid, text[])') is null
     or to_regclass('public.mi_facts') is null or to_regclass('public.mi_fact_matches') is null or to_regclass('public.mi_line_checked') is null then
    raise notice 'my investors live fixes: prerequisites not present, skipping';
    return;
  end if;

  execute $fn$
CREATE OR REPLACE FUNCTION public.mi_lines(p_report uuid, p_slugs text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare sid uuid; res jsonb; pend int;
begin
  -- Read-only: the API runs STABLE functions in a read-only transaction, so this must not call _mi_startup (which inserts).
  if public._mi_report(p_report) is null then return null; end if;
  sid := public._mi_startup_read(p_report);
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
$function$;
  $fn$;
  execute 'revoke all on function public.mi_lines(uuid, text[]) from public, anon';
  execute 'grant execute on function public.mi_lines(uuid, text[]) to authenticated, service_role';

  execute $fn$
CREATE OR REPLACE FUNCTION public.mi_todo(p_report uuid, p_limit integer DEFAULT 150, p_extra text[] DEFAULT '{}'::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare sid uuid; k timestamptz; sc text[]; res jsonb; upto text; mx timestamptz;
begin
  sid := public._mi_startup(p_report);
  if sid is null then return null; end if;
  select max(f.created_at) into mx from mi_facts f where f.startup_id = sid and f.status = 'current';
  if mx is null then
    return jsonb_build_object('facts', '[]'::jsonb, 'lines', '[]'::jsonb, 'pending', 0);
  end if;
  sc := public._mi_scope(p_report, p_extra);
  -- The API roles run with safeupdate, which refuses an unfiltered row removal, so the work table is filled once, already filtered:
  -- only lines not yet judged against the newest fact. It lives for this transaction only.
  create temporary table if not exists _mi_t (slug text, id bigint, hash text, text text, grp timestamptz) on commit drop;
  insert into _mi_t
    select q.slug, q.id, q.hash, q.text, q.grp from (
      select l.slug, l.id, l.hash, l.text,
             case when c.principle_id is not null and c.text_hash = l.hash then c.facts_upto else '-infinity'::timestamptz end as grp
        from public._mi_lines(sc) l left join mi_line_checked c on c.startup_id = sid and c.principle_id = l.id) q
     where q.grp < mx
       and not exists (select 1 from _mi_t e where e.id = q.id);
  select t.grp into k from _mi_t t order by t.slug, t.id limit 1;
  if k is null then return jsonb_build_object('facts', '[]'::jsonb, 'lines', '[]'::jsonb, 'pending', 0); end if;
  upto := mx::text;
  res := jsonb_build_object(
    'upto', upto,
    'pending', (select count(*) from _mi_t),
    'facts', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'have', f.have) order by f.created_at, f.id), '[]'::jsonb)
                from mi_facts f where f.startup_id = sid and f.status = 'current' and f.created_at > k),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'hash', b.hash, 'text', b.text, 'slug', b.slug)), '[]'::jsonb)
                from (select * from _mi_t t where t.grp = k order by t.slug, t.id limit greatest(1, least(coalesce(p_limit, 150), 300))) b));
  return res;
end
$function$;
  $fn$;
  execute 'revoke all on function public.mi_todo(uuid, int, text[]) from public, anon';
  execute 'grant execute on function public.mi_todo(uuid, int, text[]) to authenticated, service_role';

  execute $fn$
CREATE OR REPLACE FUNCTION public.mi_apply_matches(p_report uuid, p_upto text, p_lines jsonb, p_matches jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare sid uuid; up timestamptz; n int := 0;
begin
  sid := public._mi_startup(p_report);
  if sid is null or jsonb_typeof(p_lines) <> 'array' then return null; end if;
  up := p_upto::timestamptz;
  if jsonb_typeof(p_matches) = 'array' then
    insert into mi_fact_matches (fact_id, principle_id, text_hash, startup_id)
      select f.id, b.id, b.hash, sid
        from jsonb_array_elements(p_matches) m
        join (select distinct (e->>'id')::bigint as id, e->>'hash' as hash from (select e from jsonb_array_elements(p_lines) e limit 300) x) b on b.id = (m->>'line')::bigint
        join mi_facts f on f.id::text = m->>'fact' and f.startup_id = sid and f.status = 'current'
      on conflict do nothing;
    get diagnostics n = row_count;
  end if;
  insert into mi_line_checked (startup_id, principle_id, text_hash, facts_upto)
    select distinct on (b.id) sid, b.id, b.hash, up
      from (select (e->>'id')::bigint as id, e->>'hash' as hash from (select e from jsonb_array_elements(p_lines) e limit 300) x) b
     order by b.id
    on conflict (startup_id, principle_id) do update
      set text_hash = excluded.text_hash, checked_at = now(),
          facts_upto = case when mi_line_checked.text_hash = excluded.text_hash then greatest(mi_line_checked.facts_upto, excluded.facts_upto) else excluded.facts_upto end;
  return n;
end
$function$;
  $fn$;
  execute 'revoke all on function public.mi_apply_matches(uuid, text, jsonb, jsonb) from public, anon';
  execute 'grant execute on function public.mi_apply_matches(uuid, text, jsonb, jsonb) to authenticated, service_role';
end
$wraplive$;
