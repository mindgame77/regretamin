-- Applied by hand on 20 Dec 2026 (founder: "Lets do reading your deck right away").
-- When the research bot takes a deck, the report's job says bot = "working" (it said "queued" until the bot answered), so the
-- founder's page shows the progress steps instead of "We'll email you when it's ready". Guarded: patches deck_bot_claim once.
do $$
declare d text;
  a text := E'  select * into r from ready_reports where id = j.report_id;\n';
  b text := E'  -- The founder''s page shows the progress steps once the bot has taken the deck (founder, 20 Dec 2026): the report says "working".\n  update ready_reports set result = jsonb_set(jsonb_set(result, ''{job,bot}'', ''"working"''), ''{job,beat}'', to_jsonb(now()))\n   where id = j.report_id and status = ''working'' and result->''job''->>''bot'' = ''queued'';\n  select * into r from ready_reports where id = j.report_id;\n';
begin
  if to_regprocedure('public.deck_bot_claim(uuid,text)') is null then return; end if;   -- a database without the research bot: nothing to patch
  d := pg_get_functiondef('public.deck_bot_claim(uuid,text)'::regprocedure);
  if position('"working"' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'deck_bot_claim: anchor not found'; end if;
  execute replace(d, a, b);
end $$;
