-- Count only (read-only): stored deck files whose report no longer exists. Prints how many files and their total size per bucket.
-- No file names, no paths. Nothing is deleted, moved or changed. Run by the PM or Alex in the Supabase SQL editor; deleting is a separate step after Alex says yes.
--   decks:        the file is named in ready_reports.deck_path; an orphan has no report row pointing at it.
--   deck-slides:  the slide pictures, named <user id>/<report id>/...; an orphan has no report row with that id.
with o as (select bucket_id, name, coalesce((metadata->>'size')::bigint, 0) sz from storage.objects where bucket_id in ('decks', 'deck-slides')),
orph as (
  select 'decks' kind, sz from o where bucket_id = 'decks' and not exists (select 1 from public.ready_reports r where r.deck_path = o.name)
  union all
  select 'deck-slides', sz from o where bucket_id = 'deck-slides' and not exists (select 1 from public.ready_reports r where r.id::text = split_part(o.name, '/', 2)))
select kind, count(*) files, sum(sz) bytes, pg_size_pretty(sum(sz)) size from orph group by rollup(kind) order by kind nulls last;
