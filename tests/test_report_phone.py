"""The phone report (onboarding step 5): its JavaScript tests, and what the page may and may not be. No database, no network."""
import os
import subprocess
import sys
from types import SimpleNamespace

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'launch'))


def test_phone_javascript():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'js', 'rn-phone.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]


def _page():
    from pages import new_pages
    return new_pages.report_phone(SimpleNamespace(CFG={'url': 'https://sb.test', 'key': 'k', 'flv': 'x', 'copy': {}}))


def test_page_is_private_and_uses_shared_parts():
    h = _page()
    assert 'name="robots" content="noindex, nofollow"' in h
    assert '<div id="rn-hd">' in h and '<div id="rn-ft">' in h
    assert h.count('<header') == 0 and h.count('<footer') == 0
    assert 'js/rn-phone.js' in h and 'js/rn-phone-page.js' in h and 'rn-phone.css' in h


def test_nothing_links_to_the_phone_page_and_desktop_files_are_untouched():
    out = subprocess.run(['git', 'diff', '--name-only', 'origin/main', '--', 'launch/js/rn-report.js', 'launch/js/rn-page.js',
                          'launch/js/rn-parts.js', 'launch/rn.css'], capture_output=True, text=True, cwd=ROOT)
    assert out.stdout.strip() == ''
    hits = subprocess.run(['grep', '-rl', '/report-phone', os.path.join(ROOT, 'launch'), '--include=*.py', '--include=*.js', '--include=*.json',
                           '--include=*.html', '--exclude-dir=node_modules', '--exclude-dir=dist'], capture_output=True, text=True).stdout.split()
    allowed = {'new_pages.py', 'rn-phone-page.js', 'rn-phone.test.mjs'}
    assert all(os.path.basename(h) in allowed for h in hits), hits
