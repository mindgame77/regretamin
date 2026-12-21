-- Applied by hand on 20 Dec 2026: ai_bot_todo took 21 s and the API cuts at 20 s, so the bot's "next" failed ({"error":"db"}).
-- Now: the look stops after 8 seconds and says "more"; a startup with nothing to match is marked for 6 hours (an mi_claims "match"
-- row nobody holds), so later looks skip its slow firm list; ai_bot_call clears that mark when new facts are saved.
do $$
declare d text;
begin
  if to_regprocedure('public.ai_bot_todo(int)') is null then return; end if;
  d := pg_get_functiondef('public.ai_bot_todo(int)'::regprocedure);
  if position('''more''' in d) = 0 then
    d := replace(d, 'exit when jsonb_array_length(res) >= n;', 'exit when jsonb_array_length(res) >= n or clock_timestamp() - t0 > interval ''8 seconds'';');
    d := replace(d, 'n int := greatest(1, least(coalesce(p_limit, 5), 20)); p int;', 'n int := greatest(1, least(coalesce(p_limit, 5), 20)); p int; t0 timestamptz := clock_timestamp();');
    d := replace(d, 'if p > 0 then res := res || jsonb_build_array(jsonb_build_object(''kind'', ''match'', ''user'', r.user_id, ''report'', r.id, ''pending'', p)); end if;',
      'if p > 0 then res := res || jsonb_build_array(jsonb_build_object(''kind'', ''match'', ''user'', r.user_id, ''report'', r.id, ''pending'', p));
    else
      insert into mi_claims (startup_id, kind, until) values ((st->>''startup'')::uuid, ''match'', now() + interval ''6 hours'')
        on conflict (startup_id, kind) do update set until = excluded.until where mi_claims.until < now();
    end if;');
    d := replace(d, 'return jsonb_build_object(''items'', res);', 'return jsonb_build_object(''items'', res, ''more'', clock_timestamp() - t0 > interval ''8 seconds'');');
    execute d;
  end if;
  d := pg_get_functiondef('public.ai_bot_call(uuid,text,jsonb)'::regprocedure);
  if position('delete from mi_claims' in d) = 0 then
    execute replace(d, 'when ''mi_apply_facts'' then res := mi_apply_facts(rep, a->''facts'');',
      'when ''mi_apply_facts'' then res := mi_apply_facts(rep, a->''facts'');
      delete from mi_claims c where c.kind = ''match'' and c.startup_id = public._mi_startup(rep);   -- new facts: matching may be waiting again');
  end if;
end $$;
