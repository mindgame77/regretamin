-- New accounts start with 35 credits (was 10) (build plan decision 3, founder 2 Dec 2026): the first report (25) costs nothing and
-- 10 credits are left. Existing accounts are NOT topped up: signup_bonus_given is already true for them, so _balance never gives
-- them the gift again. No update on any balance is made here.
-- Same method as 20261129024923_ready_research_price_15.sql: the live function text is read and the two numbers are replaced.
--
-- THE PM APPLIES THIS FILE AT THE SWITCH-ON (step 6), NOT BEFORE: until then new accounts must still get 10 credits under the
-- old prices. It is a separate file from 20261203000000_report_one_credits.sql on purpose. Safe to apply more than once.
do $gift$
declare def text; o1 text := 'free_left = free_left + 10, signup_bonus_given = true'; n1 text := 'free_left = free_left + 35, signup_bonus_given = true';
        o2 text := '''grant_signup'', 10)'; n2 text := '''grant_signup'', 35)';
begin
  -- The 10-credit _balance comes from 20261127013452_ready_credits.sql, which skips itself where ready_reports is absent (the test
  -- database). There the older _balance is in place and there is nothing to change. On live the table exists and the check below stays strict.
  if to_regprocedure('public._balance(uuid)') is null or to_regclass('public.ready_reports') is null then
    raise notice '_balance or ready_reports not present, skipping';
    return;
  end if;
  def := pg_get_functiondef('public._balance(uuid)'::regprocedure);
  if position(n1 in def) > 0 and position(n2 in def) > 0 then return; end if;       -- already 35
  if (length(def) - length(replace(def, o1, ''))) / length(o1) <> 1 or (length(def) - length(replace(def, o2, ''))) / length(o2) <> 1 then
    raise exception 'the gift lines were not found exactly once in _balance';
  end if;
  execute replace(replace(def, o1, n1), o2, n2);
end $gift$;
