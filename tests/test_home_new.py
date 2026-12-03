"""The new home page (onboarding step 3): its JavaScript tests, the link-to-PDF function's tests, and what the page may and may not be.
Nothing here touches a database or the network."""
import json
import os
import subprocess
import sys
from types import SimpleNamespace

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'launch'))


def _node(*parts):
    r = subprocess.run(['node', '--test', os.path.join(ROOT, *parts)], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]


def test_home_javascript():
    _node('launch', 'js', 'rn-home.test.mjs')


def test_link_function():
    _node('launch', 'functions', 'api', '_report', 'link.test.mjs')


def _page():
    import build
    from pages import new_pages
    return new_pages.home_live(SimpleNamespace(**vars(build)), head='<meta name="description" content="x">')


def test_page_is_the_live_home_page_and_self_contained():
    h = _page()
    assert 'noindex' not in h                                                 # step 6: indexed like the old home page was
    assert '<div id="rn-hd">' in h and '<div id="rn-ft">' in h              # the shared header and footer are drawn by rn-parts.js, once
    assert h.count('<header') == 0 and h.count('<footer') == 0
    assert 'js/rn-parts.js' in h and 'js/rn-home-page.js' in h
    assert 'gtag(' in h and '/ga.js' in h and '/track.js' in h              # the analytics and the cookie bar every other page has
    assert 'window.REGRET=' in h and '"copy"' not in h                       # only the three settings the page needs, not the whole copy file
    stats = json.loads(h.split('id="rn-home">')[1].split('</script>')[0])['stats']
    assert all(set(v) == {'label'} for v in stats.values())                  # no number is shipped with the page: they are read from the database


def test_home_new_is_only_a_redirect_now():
    from pages import new_pages
    h = new_pages.home_new_redirect()
    assert 'noindex' in h and 'location.replace("/"+location.search+location.hash)' in h and 'content="0;url=/"' in h
    assert 'rn-home-page' not in h


def test_the_page_makes_no_call_before_sign_in():
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-home-page.js'), encoding='utf-8').read()
    before = js.split('async function onCheck')[1].split('async function session')[0]
    for word in ('fetch(', 'storage', 'sb.from', 'sb.rpc', 'FormData'):
        assert word not in before, word                                      # dropping a file only keeps it in this browser


def test_numbers_come_from_the_maps_own_answer():
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-home-page.js'), encoding='utf-8').read()
    assert "/api/home-counts" in js                                           # all four counts and the week's additions (claude/home-counts.md)
    assert "v2_map_cached" in js and "totals" in js and "world" in js        # the fallback: the same source as the map's headline
    assert 'deals: {' not in js                                               # no number is written into the page


def test_a_failed_run_is_read_where_the_job_writes_it():
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-home-page.js'), encoding='utf-8').read()
    api = open(os.path.join(ROOT, 'launch', 'functions', 'api', 'report.js'), encoding='utf-8').read()
    assert 'fail: { code, screen: failScreen(code)' in api                   # the job writes job.fail.screen
    assert 'job.fail.screen' in js and 'job.failScreen' not in js            # and the page reads the same place
    assert 'j.running' in js                                                 # a run already going is followed, not shown as an error


def test_home_counts_is_a_new_read_only_function_that_returns_counts_only():
    sql = open(os.path.join(ROOT, 'supabase', 'migrations', '20261203040000_home_counts.sql'), encoding='utf-8').read().lower()
    assert 'create or replace function public.v2_home_counts()' in sql and ' stable ' in sql
    for word in ('insert into', 'update ', 'delete from', 'alter table', 'drop ', 'create table'):
        assert word not in sql, word                                         # it reads; it changes nothing that exists
    assert 'nothing_found' in sql and 'lead_only' in sql                     # "we looked and found nothing" is not a legal case
    assert "to_regclass('public.v2_deals') is null" in sql                   # skipped on a database without the v2 tables


def test_vc_firms_on_the_home_page_are_all_listed_firms():
    # Founder, 3 Dec: the tile showed 5,099 (the map's firms) while we hold 7,025 listed firms.
    sql = open(os.path.join(ROOT, 'supabase', 'migrations', '20261203050000_home_counts_all_firms.sql'), encoding='utf-8').read()
    assert "'firms',    jsonb_build_object('n', (select count(*) from firm_summary where listed)" in sql
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-home-page.js'), encoding='utf-8').read()
    assert 'STATS.firms.n = t.firms' not in js                               # the map's firm count never stands in for it


def test_the_reading_screen_moves_and_is_not_redrawn_on_every_look():
    # Founder, 3 Dec: "we need animation here, because page look like it's stuck".
    css = open(os.path.join(ROOT, 'launch', 'rn.css'), encoding='utf-8').read()
    for k in ('@keyframes rh-slide', '@keyframes rh-spin', '@keyframes rh-pulse', 'prefers-reduced-motion'):
        assert k in css, k
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-home-page.js'), encoding='utf-8').read()
    assert "if (job && job.stage !== 'failed') sayReading(job);" in js       # only changed lines are replaced, so animations keep running
