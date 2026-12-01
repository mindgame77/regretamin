-- My investors: mi_lines must be read-only.
-- The API runs STABLE functions in a read-only transaction. mi_lines called _mi_startup, which INSERTs, so on live it failed with
-- "cannot execute INSERT in a read-only transaction" and "They want / You have" stayed empty (found by the founder, 30 Nov 2026).
-- It now checks the gate with _mi_report and looks the startup up with _mi_startup_read. A startup with no row yet gets its lines with no "have".
-- Applied on live by the PM on 30 Nov 2026 (my_investors_lines_read_only_fix).
do $mig$
begin
  if to_regprocedure('public._mi_startup_read(uuid)') is null or to_regprocedure('public._mi_lines(text[])') is null
     or to_regprocedure('public._mi_report(uuid)') is null or to_regclass('public.mi_facts') is null then
    raise notice 'my investors lines fix: prerequisites not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.mi_lines(p_report uuid, p_slugs text[])
returns jsonb
language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; res jsonb; pend int;
begin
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
$body$$fn$;
  execute 'revoke all on function public.mi_lines(uuid, text[]) from public, anon';
  execute 'grant execute on function public.mi_lines(uuid, text[]) to authenticated, service_role';
end
$mig$;
