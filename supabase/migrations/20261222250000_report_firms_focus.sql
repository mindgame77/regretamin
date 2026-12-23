-- Step 2 of the report's firms (founder, 22 Dec 2026): a focus score in the new order (order = v2, reports finished after step 1 went live).
-- The share of a firm's deals in the last 2 years that are in the startup's sectors, as if it had 10 more average deals, so one or two
-- deals cannot make a specialist: points = 20 x (sector deals + 1) / (all deals + 10), at most 10. Applied live by hand, recorded here.
-- Guarded: skipped where _mi_rows is not the step-1 version (the CI database) or already has it.
do $mig$
declare d text;
  a1 text := $q$         count(distinct d.startup_id) filter (where d.is_loc and d.deal_date >= current_date - 730) as area2
$q$;
  b1 text := $q$         count(distinct d.startup_id) filter (where d.is_loc and d.deal_date >= current_date - 730) as area2,
         count(*) filter (where d.deal_date >= current_date - 730) as all2
$q$;
  a2 text := $q$         coalesce(f.sec12, 0) as sec12, coalesce(f.area2, 0) as area2,$q$;
  b2 text := $q$         coalesce(f.sec12, 0) as sec12, coalesce(f.area2, 0) as area2, coalesce(f.all2, 0) as all2,$q$;
  a3 text := $q$           + case when o.lit = 'gold' then 5 else 0 end end as pts$q$;
  b3 text := $q$           -- focus (founder, 22 Dec 2026): the share of its deals in the last 2 years that are in the sectors, as if it had 10 more average deals
           + least(10, round(20.0 * (o.sector2 + 1) / (o.all2 + 10)))
           + case when o.lit = 'gold' then 5 else 0 end end as pts$q$;
begin
  if to_regprocedure('public._mi_rows(jsonb,text)') is null then raise notice '_mi_rows not present, skipping'; return; end if;
  d := pg_get_functiondef('public._mi_rows(jsonb,text)'::regprocedure);
  if position('(o.all2 + 10)' in d) > 0 then return; end if;
  if position(a3 in d) = 0 then raise notice '_mi_rows is not the step-1 version, skipping'; return; end if;
  if position(' as all2' in d) = 0 then
    if position(a1 in d) = 0 or position(a2 in d) = 0 then raise notice '_mi_rows: anchors not found, skipping'; return; end if;
    d := replace(replace(d, a1, b1), a2, b2);
  end if;
  execute replace(d, a3, b3);
end
$mig$;
