-- The research bot (Grok) does the AI work the site used to send to the Anthropic API (founder, 20 Dec 2026: "Move both jobs to
-- Grogbot", "build this way"): a deck's facts, matching the facts with what each firm wants ("You have"), and the intro message.
-- No new table. The answers go where they always went (mi_facts, mi_fact_matches through mi_apply_*, li_messages through li_msg_save).
-- What is waiting is worked out from what is saved, like the people check; only a pressed "Generate message" has to be remembered,
-- as a waiting row in li_messages (body null) until the bot's message is saved in it.
-- The bot's door is the edge function ai-bot (service role only): ai_bot_todo lists the work, ai_bot_call runs one of the founder's own
-- functions as that founder (so every rule, owner check and charge is the same as when the founder's page called it).

-- 1. A pressed "Generate message" waits in li_messages until the bot writes it.
do $$
begin
  if to_regclass('public.li_messages') is null then return; end if;   -- a database without People you know: nothing to change
  alter table public.li_messages alter column body drop not null;
  alter table public.li_messages add column if not exists asked_at timestamptz;
  alter table public.li_messages add column if not exists bot_claim_at timestamptz;
end $$;

-- li_msg_save fills the waiting row (it used to only insert).
do $$
declare d text; a text := 'insert into li_messages(user_id, li_slug, firm_id, report_key, body) values (u, sl, fid, key, b);';
begin
  if to_regprocedure('public.li_msg_save(text,text,uuid,text)') is null then return; end if;
  d := pg_get_functiondef('public.li_msg_save(text,text,uuid,text)'::regprocedure);
  if position('on conflict (user_id, li_slug, firm_id, report_key)' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'li_msg_save: anchor not found'; end if;
  execute replace(d, a, 'insert into li_messages(user_id, li_slug, firm_id, report_key, body) values (u, sl, fid, key, b)'
    || ' on conflict (user_id, li_slug, firm_id, report_key) do update set body = excluded.body, created_at = now() where li_messages.body is null;');
end $$;

-- The founder presses Generate: the same checks as li_msg_save (the person is theirs at that firm; a free message or 0.25 credit is
-- there), then a waiting row. Nothing is charged here: li_msg_save charges when the message is saved.
create or replace function public.li_msg_ask(p_firm_slug text, p_url text, p_report uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid(); sl text := li_slug(p_url); fid bigint; key text := ''; was text; had boolean := false; used int;
begin
  if u is null then return jsonb_build_object('status', 'sign_in'); end if;
  if sl is null then return jsonb_build_object('status', 'bad'); end if;
  select f.firm_id into fid from v2_firms f where f.slug = p_firm_slug and coalesce(f.archived, false) = false limit 1;
  if fid is null or not exists (select 1 from li_people(array[fid]) p where li_slug(p.li_url) = sl) then return jsonb_build_object('status', 'bad'); end if;
  if p_report is not null and _mi_report(p_report) is not null then key := p_report::text; end if;
  select m.body, true into was, had from li_messages m where m.user_id = u and m.li_slug = sl and m.firm_id = fid and m.report_key = key;
  if was is not null then return jsonb_build_object('status', 'ok', 'message', was); end if;
  select c.n into used from li_message_count c where c.user_id = u;
  if coalesce(used, 0) >= 10 and coalesce((mcp_balance()->>'left')::numeric, 0) < 0.25 then return jsonb_build_object('status', 'out'); end if;
  insert into li_messages(user_id, li_slug, firm_id, report_key, body, asked_at) values (u, sl, fid, key, null, now())
    on conflict (user_id, li_slug, firm_id, report_key) do update set asked_at = now() where li_messages.body is null;
  return jsonb_build_object('status', 'writing', 'new', not coalesce(had, false));
end $$;
revoke all on function public.li_msg_ask(text, text, uuid) from public, anon;
grant execute on function public.li_msg_ask(text, text, uuid) to authenticated, service_role;

-- 2. What is waiting for the bot: pressed messages first, then decks with no facts yet, then facts not yet matched with the firms' lines.
-- Only the newest report of a startup, done in the last 30 days. Work someone already holds (mi_claims, bot_claim_at) is left out.
create or replace function public.ai_bot_todo(p_limit int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare res jsonb := '[]'::jsonb; m record; r record; st jsonb; n int := greatest(1, least(coalesce(p_limit, 5), 20)); p int;
begin
  for m in select l.user_id, l.li_slug, f.slug as firm, l.report_key from li_messages l join v2_firms f on f.firm_id = l.firm_id
            where l.body is null and l.asked_at > now() - interval '1 day'
              and (l.bot_claim_at is null or l.bot_claim_at < now() - interval '5 minutes')
            order by l.asked_at limit n loop
    res := res || jsonb_build_array(jsonb_build_object('kind', 'message', 'user', m.user_id, 'firm', m.firm,
             'url', 'https://www.linkedin.com/in/' || m.li_slug, 'report', nullif(m.report_key, '')));
  end loop;
  for r in select x.id, x.user_id from ready_reports x where x.status = 'done' and x.created_at > now() - interval '30 days'
            order by x.created_at desc limit 60 loop
    exit when jsonb_array_length(res) >= n;
    perform set_config('request.jwt.claims', json_build_object('sub', r.user_id, 'role', 'authenticated')::text, true);
    begin st := mi_facts_state(r.id); exception when others then st := null; end;
    continue when st is null or not coalesce((st->>'newest')::boolean, false);
    continue when exists (select 1 from mi_claims c where c.startup_id = (st->>'startup')::uuid and c.until > now());
    if (st->>'facts_report') is distinct from r.id::text then
      if coalesce((st->>'has_record')::boolean, false) then
        res := res || jsonb_build_array(jsonb_build_object('kind', 'facts', 'user', r.user_id, 'report', r.id));
      end if;
      continue;
    end if;
    continue when jsonb_array_length(coalesce(st->'current', '[]'::jsonb)) = 0;
    begin p := coalesce((mi_lines(r.id, _mi_scope(r.id, null))->>'pending')::int, 0); exception when others then p := 0; end;
    if p > 0 then res := res || jsonb_build_array(jsonb_build_object('kind', 'match', 'user', r.user_id, 'report', r.id, 'pending', p)); end if;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('items', res);
end $$;

-- 3. One of the founder's own functions, run as that founder. Only these; nothing else can be named.
create or replace function public.ai_bot_call(p_user uuid, p_fn text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare a jsonb := coalesce(p_args, '{}'::jsonb); rep uuid; res jsonb; n int; fid bigint; key text := coalesce(a->>'report', '');
begin
  if p_user is null then return null; end if;
  rep := case when coalesce(a->>'report', '') ~* '^[0-9a-f-]{36}$' then (a->>'report')::uuid end;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  case p_fn
    when 'mi_facts_state' then res := mi_facts_state(rep);
    when 'mi_record' then res := to_jsonb(_mi_report(rep)->>'record');
    when 'mi_claim' then res := to_jsonb(mi_claim(rep, a->>'kind', 300));
    when 'mi_release' then perform mi_release(rep, a->>'kind'); res := 'true'::jsonb;
    when 'mi_apply_facts' then res := mi_apply_facts(rep, a->'facts');
    when 'mi_todo' then res := mi_todo(rep, coalesce((a->>'limit')::int, 150), '{}'::text[]);
    when 'mi_apply_matches' then res := to_jsonb(mi_apply_matches(rep, a->>'upto', a->'lines', a->'matches'));
    when 'li_msg_context' then res := li_msg_context(a->>'firm', a->>'url', rep);
    when 'li_msg_save' then res := li_msg_save(a->>'firm', a->>'url', rep, a->>'body');
    when 'li_msg_claim', 'li_msg_unclaim' then
      select f.firm_id into fid from v2_firms f where f.slug = a->>'firm' and coalesce(f.archived, false) = false limit 1;
      update li_messages m set bot_claim_at = case when p_fn = 'li_msg_claim' then now() end
       where m.user_id = p_user and m.li_slug = li_slug(a->>'url') and m.firm_id = fid and m.report_key = key and m.body is null
         and (p_fn = 'li_msg_unclaim' or m.bot_claim_at is null or m.bot_claim_at < now() - interval '5 minutes');
      get diagnostics n = row_count;
      res := to_jsonb(n = 1);
    else res := null;
  end case;
  perform set_config('request.jwt.claims', '', true);
  return res;
end $$;

revoke all on function public.ai_bot_todo(int) from public, anon, authenticated;
revoke all on function public.ai_bot_call(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.ai_bot_todo(int) to service_role;
grant execute on function public.ai_bot_call(uuid, text, jsonb) to service_role;
