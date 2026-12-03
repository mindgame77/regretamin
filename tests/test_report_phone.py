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


def test_one_address_for_the_founder_and_no_other_link_to_the_phone_page():
    # The founder keeps one address: /report-new/ sends a phone to the cards, /report-phone/ sends a wide screen to the page. Same width both ways.
    desk = open(os.path.join(ROOT, 'launch', 'js', 'rn-page.js'), encoding='utf-8').read()
    phone = open(os.path.join(ROOT, 'launch', 'js', 'rn-phone-page.js'), encoding='utf-8').read()
    assert "(max-width: 640px)" in desk and "location.replace('/report-phone/' + location.search)" in desk
    assert "(min-width: 641px)" in phone and "location.replace('/report-new/'" in phone
    hits = subprocess.run(['grep', '-rl', '/report-phone', os.path.join(ROOT, 'launch'), '--include=*.py', '--include=*.js', '--include=*.json',
                           '--include=*.html', '--exclude-dir=node_modules', '--exclude-dir=dist'], capture_output=True, text=True).stdout.split()
    allowed = {'new_pages.py', 'rn-phone-page.js', 'rn-phone.test.mjs', 'rn-page.js'}
    assert all(os.path.basename(h) in allowed for h in hits), hits


def test_every_exceptional_card_carries_the_fixed_mark_on_both_reports():
    # Founder, 3 Dec: "12/10" is on the boards and on the old report. It is a fixed mark (off the scale), not a number from the data.
    for f in ('rn-report.js', 'rn-phone.js'):
        assert '12<small>/10</small>' in open(os.path.join(ROOT, 'launch', 'js', f), encoding='utf-8').read(), f
