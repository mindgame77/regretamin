-- My investors: the bookmark is one list (founder, 30 Nov 2026).
-- A firm the founder bookmarked on its own page (the account's watchlist) shows as saved on every startup tab of that founder.
-- Firms the founder paid to check are separate and are not added. The watchlist is only read here; My firms itself is unchanged.
-- Because the two are one list now, clearing or crossing out a firm on a tab also takes it off the watchlist (unwatch_fund),
-- otherwise it would come straight back as saved. Saving on a tab adds it to the watchlist, as before.
do $mig$
begin
  if to_regclass('public.mi_saves') is null or to_regprocedure('public._mi_rows_for(jsonb, text[])') is null
     or to_regprocedure('public._mi_startup_read(uuid)') is null or to_regclass('public.watchlist') is null or to_regclass('public.firms') is null then
    raise notice 'my investors bookmarks: prerequisites not present, skipping';
    return;
  end if;

  execute $fn$
create or replace function public.mi_saves(p_report uuid)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
set statement_timeout to '30s'
as $body$
  with r as (select public._mi_report(p_report) as r),
  tab as (
    select fs.slug, v.state, v.updated_at
      from mi_saves v join firm_summary fs on fs.firm_id = v.firm_id and fs.listed
     where v.startup_id = public._mi_startup_read(p_report)),
  wl as (
    select fs.slug, 'saved'::text as state, w.created_at as updated_at
      from watchlist w join firms f on f.id = w.firm_id join firm_summary fs on fs.slug = f.slug and fs.listed
     where w.profile_id = auth.uid() and auth.uid() is not null
       and not exists (select 1 from tab t where t.slug = fs.slug)),
  sv as (select * from tab union all select * from wl),
  rw as (
    select public._mi_rows_for(public._mi_cfg(r.r), array(select slug from sv where state = 'saved' order by updated_at desc, slug))->'firms' as f
      from r where r.r is not null and exists (select 1 from sv where state = 'saved'))
  select case when (select r from r) is null then null else jsonb_build_object(
    'saves', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'state', state) order by updated_at desc, slug) from sv), '[]'::jsonb),
    'extra', coalesce((select jsonb_agg(e) from rw, jsonb_array_elements(rw.f) e where e->>'light' is null), '[]'::jsonb)) end
$body$$fn$;
  execute 'revoke all on function public.mi_saves(uuid) from public, anon';
  execute 'grant execute on function public.mi_saves(uuid) to authenticated, service_role';

  execute $fn$
create or replace function public.mi_save(p_report uuid, p_slug text, p_state text)
returns jsonb
language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $body$
declare sid uuid; fid bigint;
begin
  if p_state is not null and p_state not in ('saved', 'crossed') then return jsonb_build_object('error', 'state'); end if;
  sid := public._mi_startup(p_report);
  if sid is null then return null; end if;
  select firm_id into fid from firm_summary where slug = p_slug and listed;
  if fid is null then return jsonb_build_object('error', 'firm'); end if;
  if p_state is null then
    delete from mi_saves where startup_id = sid and firm_id = fid;
  else
    insert into mi_saves (startup_id, firm_id, state) values (sid, fid, p_state)
      on conflict (startup_id, firm_id) do update set state = excluded.state, updated_at = now();
  end if;
  if p_state = 'saved' and to_regprocedure('public.watch_fund(text)') is not null then
    begin
      perform public.watch_fund(p_slug);
    exception when others then null;
    end;
  elsif coalesce(p_state, '') <> 'saved' and to_regprocedure('public.unwatch_fund(text)') is not null then
    begin
      perform public.unwatch_fund(p_slug);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('slug', p_slug, 'state', p_state);
end
$body$$fn$;
  execute 'revoke all on function public.mi_save(uuid, text, text) from public, anon';
  execute 'grant execute on function public.mi_save(uuid, text, text) to authenticated, service_role';
end
$mig$;
