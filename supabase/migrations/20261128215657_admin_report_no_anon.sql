-- The admin report is for signed-in admins only: take the default anonymous execute right off it (it answered null to non-admins anyway).
do $revanon$
begin
  if to_regprocedure('public.admin_report(integer)') is not null then
    execute 'revoke all on function public.admin_report(integer) from anon';
    execute 'grant execute on function public.admin_report(integer) to authenticated';
  end if;
end $revanon$;
