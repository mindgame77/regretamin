-- Investors list (founder, 22 Dec 2026, from the StrategiHub feedback): a firm missing 2 or more of logo, place, sector and deals is
-- "thin" and goes below the complete ones in every sort; nothing is hidden. Patches firm_directory_page_v5 once (guarded).
do $$
declare p regprocedure := to_regprocedure('public.firm_directory_page_v5(integer,integer,text,boolean,text[],text[],text[],text[],text[],text[],text[],text[],text,text,text,text[],text[],date,date,text[],text[],text)');
  d text;
  a1 text := '(select count(*) from unnest(s.dated_dates) x
             where extract(year from x) between v_y0 and v_y)::int as deals_this_year';
  a2 text := 'row_number() over (order by
';
begin
  if p is null then return; end if;
  d := pg_get_functiondef(p);
  if position(' as thin' in d) > 0 then return; end if;
  if position(a1 in d) = 0 or position(a2 in d) = 0 then raise exception 'firm_directory_page_v5: anchor not found'; end if;
  d := replace(d, a1, a1 || ',
           -- "Thin" (founder, 22 Dec 2026): missing 2 or more of logo, place, sector, deals. Such firms go below the others in every sort.
           ((case when exists (select 1 from v2_firm_logos lg where lg.firm_id = s.firm_id) then 0 else 1 end)
            + (case when coalesce(s.hq_city, '''') = '''' and coalesce(s.city_label, '''') = '''' and coalesce(s.hq_country, '''') = '''' then 1 else 0 end)
            + (case when coalesce(array_length(s.industry_labels, 1), 0) = 0 then 1 else 0 end)
            + (case when coalesce(s.deals, 0) = 0 then 1 else 0 end)) >= 2 as thin');
  d := replace(d, a2, a2 || '             case when m.thin then 1 else 0 end asc,
');
  execute d;
end $$;
