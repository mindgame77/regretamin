-- People you know: li_msg_context failed with "cannot get array length of a scalar" whenever a startup tab was open
-- (17 Dec 2026, found by Olexi on the live card: "That did not work"). A line of what a firm looks for can carry "have" as
-- JSON null; the check for an array and the length were in one AND, which the database may evaluate in either order.
-- Applied by hand the same day; 20261218000000 now carries the corrected line, so this only repairs a database that has the old one.
do $fix$
declare d text; a text := 'where jsonb_typeof(l->''have'') = ''array'' and jsonb_array_length(l->''have'') > 0 limit 1';
        b text := 'where case when jsonb_typeof(l->''have'') = ''array'' then jsonb_array_length(l->''have'') > 0 else false end limit 1';
begin
  if to_regprocedure('public.li_msg_context(text,text,uuid)') is null then return; end if;
  d := pg_get_functiondef('public.li_msg_context(text,text,uuid)'::regprocedure);
  if position(a in d) > 0 then execute replace(d, a, b); end if;
end $fix$;
