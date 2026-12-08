-- v2_stage_list (34 stage names: name, sort) had row security off and full rights for the public key (anon) and logged-in users, so anyone
-- could add, change, delete or wipe the list through the API (Supabase security advisor, 7 Dec 2026: rls_disabled_in_public).
-- The only user is the trigger function v2_firm_stages_must_be_listed, which READS the list as whoever saves a firm row, so reading stays open.
--   * row security on, one rule: everyone can read the list
--   * writing (insert, update, delete, truncate, ...) is taken away from anon and authenticated; the service key and the database owner
--     are not affected (the list has had 34 inserts, no updates or deletes, since it was made)
-- Nothing is deleted, no data changes. A new stage name is added by a migration, as before. Guarded: a database without the table skips it.
do $$
begin
  if to_regclass('public.v2_stage_list') is null then
    raise notice 'stage_list_rls: skipped (public.v2_stage_list missing)';
    return;
  end if;
  alter table public.v2_stage_list enable row level security;
  drop policy if exists v2_stage_list_read on public.v2_stage_list;
  create policy v2_stage_list_read on public.v2_stage_list for select to anon, authenticated using (true);
  revoke insert, update, delete, truncate, references, trigger on public.v2_stage_list from anon, authenticated;
end $$;
