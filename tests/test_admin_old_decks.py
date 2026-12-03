"""The one-time "Delete old deck files" function and Admin page line (3 Dec 2026). Stand-in storage with invented files; no database, no network."""
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_function_and_page_line():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', 'admin-old-decks.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]


def test_admin_page_loads_the_script_and_is_still_not_indexed():
    import subprocess as sp
    sp.run(['python3', 'build.py'], cwd=os.path.join(ROOT, 'launch'), capture_output=True, check=True)
    h = open(os.path.join(ROOT, 'site-launch', 'admin', 'index.html'), encoding='utf-8').read()
    assert '/admin-decks.js?v=' in h and 'noindex' in h
    assert os.path.exists(os.path.join(ROOT, 'site-launch', 'admin-decks.js'))
