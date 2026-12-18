-- People you know: the intro message on a person's card (17 Dec 2026, step 4 of claude/plans/people-you-know-build.md).
-- A message is written only when the founder presses "Generate message" (/api/li-message), saved once per person, firm and
-- startup, and free to open again. The first 10 per account are free; after that one message is 0.25 credit, taken through
-- mcp_charge at the moment the message is saved: a run that fails costs nothing.
-- New: tables li_messages, li_message_count; functions li_msg_context, li_msg_save. li_delete also removes the messages
-- (the count of free messages used stays, so deleting the file does not give 10 more).
-- Guarded: a database without the people tables (CI) skips it.

do $guard$
begin
  if to_regclass('public.li_connections') is null or to_regprocedure('public.mcp_charge(text,int,text,text)') is null
     or to_regprocedure('public._mi_report(uuid)') is null then
    raise notice 'people_you_know_messages: skipped';
    return;
  end if;
  execute $sql$
create table if not exists public.li_messages (
  user_id uuid not null references auth.users(id) on delete cascade,
  li_slug text not null,
  firm_id bigint not null,
  report_key text not null default '',
  body text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, li_slug, firm_id, report_key));
create table if not exists public.li_message_count (
  user_id uuid primary key references auth.users(id) on delete cascade,
  n int not null default 0);
alter table public.li_messages enable row level security;
alter table public.li_message_count enable row level security;
revoke all on public.li_messages, public.li_message_count from public, anon, authenticated;

create or replace function public.li_delete() returns void
language plpgsql security definer set search_path = public as $f$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'sign in first'; end if;
  delete from li_connections where user_id = u;
  delete from li_uploads where user_id = u;
  delete from li_checks where user_id = u;
  delete from li_messages where user_id = u;
end $f$;

-- What the card and the message need about one of the caller's people at one firm: the person's lines there, the startup of
-- the open tab (only the caller's own report with paid research), one thing the firm looks for that the deck has, the saved
-- message if there is one, the free messages left and the credits left. Null when the person is not the caller's at that firm.
-- Not marked stable: the balance it reads may set up the account's balance row.
create or replace function public.li_msg_context(p_firm_slug text, p_url text, p_report uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $f$
declare u uuid := auth.uid(); sl text := li_slug(p_url); fid bigint; fname text; ppl jsonb; rep jsonb; ln jsonb; msg text; used int; bal jsonb;
begin
  if u is null or sl is null then return null; end if;
  select f.firm_id, f.display_name::text into fid, fname from v2_firms f
   where f.slug = p_firm_slug and coalesce(f.archived, false) = false limit 1;
  if fid is null then return null; end if;
  select jsonb_agg(jsonb_build_object('kind', p.kind, 'person', p.person, 'title', p.title, 'startup', p.startup, 'year', p.deal_year, 'url', p.li_url)
                   order by (p.kind = 'works') desc, p.startup)
    into ppl from li_people(array[fid]) p where li_slug(p.li_url) = sl;
  if ppl is null then return null; end if;
  if p_report is not null then rep := _mi_report(p_report); end if;
  if rep is not null then
    select l into ln from jsonb_array_elements(coalesce(mi_lines(p_report, array[p_firm_slug])->'firms'->0->'lines', '[]'::jsonb)) l
     where case when jsonb_typeof(l->'have') = 'array' then jsonb_array_length(l->'have') > 0 else false end limit 1;
  end if;
  select m.body into msg from li_messages m
   where m.user_id = u and m.li_slug = sl and m.firm_id = fid and m.report_key = coalesce(case when rep is not null then p_report::text end, '');
  select c.n into used from li_message_count c where c.user_id = u;
  bal := mcp_balance();
  return jsonb_build_object('firm', fname, 'people', ppl,
    'startup', case when rep is not null then jsonb_build_object('name', rep->'company'->>'name', 'stage', rep->'company'->>'stage',
                 'one_line', rep->'company'->>'one_line', 'sector', rep->'company'->>'sector') end,
    'want', case when ln is not null then jsonb_build_object('want', coalesce(nullif(ln->>'summary', ''), ln->>'quote'), 'have', ln->'have'->>0) end,
    'message', msg, 'free_left', greatest(0, 10 - coalesce(used, 0)), 'credits', coalesce((bal->>'left')::numeric, 0));
end $f$;

-- Keep a written message. Free while the account has used fewer than 10; after that 0.25 credit, charged here and only here.
-- Returns {status: ok, message, free_left} or {status: out | limit | bad}. A message already kept is returned and costs nothing.
create or replace function public.li_msg_save(p_firm_slug text, p_url text, p_report uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $f$
declare u uuid := auth.uid(); sl text := li_slug(p_url); fid bigint; key text := ''; b text := btrim(coalesce(p_body, ''));
        was text; used int; c jsonb;
begin
  if u is null then return jsonb_build_object('status', 'sign_in'); end if;
  if sl is null or length(b) < 20 or length(b) > 1200 then return jsonb_build_object('status', 'bad'); end if;
  select f.firm_id into fid from v2_firms f where f.slug = p_firm_slug and coalesce(f.archived, false) = false limit 1;
  if fid is null or not exists (select 1 from li_people(array[fid]) p where li_slug(p.li_url) = sl) then return jsonb_build_object('status', 'bad'); end if;
  if p_report is not null and _mi_report(p_report) is not null then key := p_report::text; end if;
  insert into li_message_count(user_id) values (u) on conflict do nothing;
  select n into used from li_message_count where user_id = u for update;
  select m.body into was from li_messages m where m.user_id = u and m.li_slug = sl and m.firm_id = fid and m.report_key = key;
  if was is not null then return jsonb_build_object('status', 'ok', 'message', was, 'free_left', greatest(0, 10 - used)); end if;
  if used < 10 then
    update li_message_count set n = n + 1 where user_id = u;
    used := used + 1;
  else
    c := mcp_charge('li_message', 1, 'Intro message', null);
    if coalesce(c->>'status', '') <> 'ok' then return jsonb_build_object('status', coalesce(c->>'status', 'bad')); end if;
  end if;
  insert into li_messages(user_id, li_slug, firm_id, report_key, body) values (u, sl, fid, key, b);
  return jsonb_build_object('status', 'ok', 'message', b, 'free_left', greatest(0, 10 - used));
end $f$;

revoke all on function public.li_msg_context(text, text, uuid), public.li_msg_save(text, text, uuid, text) from public, anon;
grant execute on function public.li_msg_context(text, text, uuid), public.li_msg_save(text, text, uuid, text) to authenticated;
  $sql$;
end
$guard$;
