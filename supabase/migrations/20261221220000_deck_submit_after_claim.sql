-- Applied by hand on 21 Dec 2026. Since 20 Dec deck_bot_claim marks the report's job bot = "working" when the bot takes the deck
-- (20261220190000), but deck_bot_submit still only moved bot = "queued" to "answered", so the page never put the report together and
-- four reports stayed on "Reading your deck" after the bot had finished. Now both "queued" and "working" move to "answered".
-- The four stuck reports were moved to "answered" by hand the same day; each finishes when its founder opens the page.
do $$
declare d text; a text := 'r.status = ''working'' and r.result->''job''->>''bot'' = ''queued'';';
begin
  if to_regprocedure('public.deck_bot_submit(uuid,text,jsonb)') is null then return; end if;
  d := pg_get_functiondef('public.deck_bot_submit(uuid,text,jsonb)'::regprocedure);
  if position('in (''queued'', ''working'')' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'deck_bot_submit: anchor not found'; end if;
  execute replace(d, a, 'r.status = ''working'' and r.result->''job''->>''bot'' in (''queued'', ''working'');   -- "working": the bot had taken the deck (20 Dec)');
end $$;
