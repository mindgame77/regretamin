-- Onboarding step 2: the Investors page opens for a report paid as 'full' (the one new report, 25 credits) as well as
-- for a report paid as 'research' (the old 15-credit research). Its own file. NOT applied to the live database: the PM
-- applies it at the switch-on, together with the rest of the switch-on work.
--
-- Three live functions hold the check `_ready_charged(<report>, 'research')`:
--   _mi_report(uuid)       the gate under mi_list and mi_firm (they call it, so they are not touched)
--   _mi_newest(uuid, text) the newest paid report of a company, for the tabs
--   mi_tabs()              the list of tabs
-- Each gets `or _ready_charged(<report>, 'full')` next to the old check. Nothing else in them changes, and a report paid as
-- 'research' opens exactly as before. Same pg_get_functiondef text-replace as 20261129024923_ready_research_price_15.sql,
-- with the same exactly-once guard. Safe to run twice: a function that already accepts 'full' is skipped.
do $gate$
declare fn text; def text; n int; pat text := 'public\._ready_charged\(([a-z_.]+), ''research''\)';
begin
  foreach fn in array array['public._mi_report(uuid)', 'public._mi_newest(uuid, text)', 'public.mi_tabs()'] loop
    if to_regprocedure(fn) is null then
      raise notice '% not present, skipping', fn;
      continue;
    end if;
    def := pg_get_functiondef(fn::regprocedure);
    if position('''full''' in def) > 0 then continue; end if;      -- already accepts 'full'
    select count(*) into n from regexp_matches(def, pat, 'g');
    if n <> 1 then
      raise exception 'research check not found exactly once in % (found %)', fn, n;
    end if;
    execute regexp_replace(def, pat,
      '(public._ready_charged(\1, ''research'') or public._ready_charged(\1, ''full''))');
  end loop;
end $gate$;
