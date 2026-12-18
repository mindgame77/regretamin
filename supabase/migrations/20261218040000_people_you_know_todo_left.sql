-- People you know: how many of the caller's people are still waiting for their web check (17 Dec 2026), for the small
-- "Checking N more people online" line. Built from li_todo's own list of candidates, so the two can never disagree.
-- New: li_todo_left. Guarded: a database without the web check (CI) skips it.
do $mk$
declare src text; cut int;
begin
  if to_regprocedure('public.li_todo(int)') is null then raise notice 'people_you_know_todo_left: skipped'; return; end if;
  select p.prosrc into src from pg_proc p where p.oid = 'public.li_todo(int)'::regprocedure;
  cut := position('  select case when (select count(*) from li_checks' in src);
  if cut = 0 then raise exception 'li_todo is not the function this was written for'; end if;
  execute format('create or replace function public.li_todo_left() returns int
    language sql stable security definer set search_path = public as %L',
    left(src, cut - 1) || '  select case when (select count(*) from li_checks where user_id = auth.uid()) >= 1000 then 0 else (
    select count(distinct a.slug)::int from cand a
    where not exists (select 1 from li_checks k where k.user_id = auth.uid() and k.li_slug = a.slug and k.kind = a.kind and k.target_id = a.target_id)) end');
  revoke all on function public.li_todo_left() from public, anon;
  grant execute on function public.li_todo_left() to authenticated;
end $mk$;
