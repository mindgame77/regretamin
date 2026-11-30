"""Slide pictures and the 30-day removal of original decks (claude/plans/slide-pictures.md, 29 Nov 2026).
The first test needs no database; the second runs when DATABASE_URL is set (all migrations applied, as in CI)."""
import os, subprocess

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()


def test_the_node_checks():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'tests', 'slide_pictures.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-2000:]


@pytest.mark.skipif(not DATABASE_URL, reason="DATABASE_URL is not set")
def test_the_job_lists_first_and_marks_only_in_delete_mode():
    import psycopg
    with psycopg.connect(DATABASE_URL) as c:
        if c.execute("select to_regclass('public.ready_reports')").fetchone()[0] is None:
            pytest.skip("ready_reports not in this database")
        c.execute("set local search_path to public")
        u = '11111111-2222-3333-4444-555555555555'
        ids = {}
        for name, made, done, status in (('old-done', 40, 40, 'done'), ('old-made-finished-late', 40, 10, 'done'), ('old-failed', 35, None, 'failed'), ('new', 5, None, 'new')):
            ids[name] = c.execute(
                "insert into ready_reports (user_id, created_at, finished_at, deck_path, deck_name, status) values (%s, now() - make_interval(days => %s), "
                "case when %s::int is null then null else now() - make_interval(days => %s::int) end, %s, %s, %s) returning id",
                (u, made, done, done, f'{u}/{name}.pdf', 'fixture.pdf', status)).fetchone()[0]
        c.execute("insert into app_settings (key, value) values ('deck_retention_mode', 'list') on conflict (key) do update set value = 'list'")
        assert c.execute("select deck_retention_mode()").fetchone()[0] == 'list'
        due = {r[0]: r for r in c.execute("select report_id, deck_path, status, age_days from deck_retention_due(30, 1000)").fetchall() if r[1].startswith(u)}
        assert set(due) == {ids['old-done'], ids['old-failed']}            # 30 days after the report; a failed one 30 days after it was made
        for rid in due: c.execute("select deck_retention_record(%s, 'list', 'would_delete')", (rid,))
        assert c.execute("select count(*) from ready_reports where user_id = %s and deck_removed_at is not null", (u,)).fetchone()[0] == 0   # list mode changes nothing
        assert c.execute("select count(*) from deck_retention_log where report_id = any(%s) and action = 'would_delete' and age_days >= 30", (list(due),)).fetchone()[0] == 2
        c.execute("select deck_retention_record(%s, 'delete', 'deleted')", (ids['old-done'],))
        assert c.execute("select deck_removed_at is not null from ready_reports where id = %s", (ids['old-done'],)).fetchone()[0]
        left = [r[0] for r in c.execute("select report_id from deck_retention_due(30, 1000)").fetchall()]
        assert ids['old-done'] not in left and ids['old-failed'] in left
        assert c.execute("select result is null and status = 'done' from ready_reports where id = %s", (ids['old-done'],)).fetchone()[0]   # the report stays
        for fn in ("deck_retention_due(integer,integer)", "deck_retention_record(uuid,text,text,text)", "deck_retention_mode()"):
            assert not c.execute("select has_function_privilege('authenticated', %s, 'execute')", ('public.' + fn,)).fetchone()[0]
        assert not c.execute("select has_table_privilege('authenticated', 'public.deck_retention_log', 'select')").fetchone()[0]
        c.rollback()
