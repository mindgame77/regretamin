-- Founder, 28 Nov 2026: the full research costs 15 credits (was 25), so report 10 + research 15 = 25 in total.
-- Only the one number changes in the two functions that check and take the credits; everything else in them stays as it is.
-- Applied to the live database on 28 Nov 2026 (recorded as 20261129024923) before the site showed the new price.
do $price$
declare fn text; def text; old text := 'cost := case p_kind when ''report'' then 10 else 25 end;'; new text := 'cost := case p_kind when ''report'' then 10 else 15 end;';
begin
  if to_regprocedure('public.ready_credits_ok(text)') is null or to_regprocedure('public.ready_charge(uuid, text)') is null then
    raise notice 'ready credit functions not present, skipping';
    return;
  end if;
  foreach fn in array array['public.ready_credits_ok(text)', 'public.ready_charge(uuid, text)'] loop
    def := pg_get_functiondef(fn::regprocedure);
    if position(new in def) > 0 then continue; end if;     -- already 15
    if (length(def) - length(replace(def, old, ''))) / length(old) <> 1 then
      raise exception 'price line not found exactly once in %', fn;
    end if;
    execute replace(def, old, new);
  end loop;
end $price$;
