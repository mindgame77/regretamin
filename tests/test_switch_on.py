"""Step 6, the switch-on: the home page is the deck box, the map is at /map/, one header and footer everywhere, old addresses lead to the new
pages, the new prices. Reads the built site (python3 launch/build.py); no database, no network."""
import glob
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'launch'))
OUT = os.path.join(ROOT, 'site-launch')


def _built():
    if not os.path.exists(os.path.join(OUT, 'index.html')) or not os.path.exists(os.path.join(OUT, 'map', 'index.html')):
        subprocess.run([sys.executable, os.path.join(ROOT, 'launch', 'build.py')], check=True, capture_output=True)


def _html():
    _built()
    for p in glob.glob(os.path.join(OUT, '**', '*.html'), recursive=True):
        yield os.path.relpath(p, OUT), open(p, encoding='utf-8').read()


def _node(*parts):
    r = subprocess.run(['node', '--test', os.path.join(ROOT, *parts)], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]


def test_routes_javascript():
    _node('launch', 'functions', '_switch', 'routes.test.mjs')


def test_home_page_is_indexed_and_the_new_pages_stay_private():
    pages = dict(_html())
    assert 'noindex' not in pages['index.html'] and 'id="rn-root"' in pages['index.html'] and 'rn-home-page.js' in pages['index.html']
    assert 'noindex' not in pages['map/index.html'] and 'id="vm"' in pages['map/index.html']        # the map keeps its place in search
    for p in ('report-new/index.html', 'report-phone/index.html', 'home-new/index.html'):
        assert 'noindex' in pages[p], p
    sm = open(os.path.join(OUT, 'sitemap.xml')).read()
    assert '<loc>https://regretamin.com/</loc>' in sm and '<loc>https://regretamin.com/map/</loc>' in sm
    for gone in ('report-new', 'report-phone', 'home-new', '/ready/'):
        assert gone not in sm, gone


def test_the_map_keeps_every_view_and_a_shared_map_link_opens_it():
    map_js = open(os.path.join(ROOT, 'launch', 'js', 'map.js'), encoding='utf-8').read()
    assert "qs.get('view')" in map_js
    for view in ("'founders'", "'pathfinders'", "'flow'", "'hot'", "'top'"):
        assert view in map_js, view
    # the share link the map builds uses the page's own address, so a link shared from /map/ is /map/?view=...
    assert "location.origin + location.pathname + '?'" in map_js
    home = dict(_html())['index.html']
    assert "p.has('view'))t='/map/'+q" in home                                    # for a host without the functions
    mw = open(os.path.join(ROOT, 'launch', 'functions', '_middleware.js'), encoding='utf-8').read()
    assert 'redirectFor' in mw and 'Response.redirect(new URL(to + u.hash, u).toString(), 302)' in mw


def test_one_header_and_one_footer_on_every_page():
    words = json.load(open(os.path.join(ROOT, 'launch', 'rn-words.json'), encoding='utf-8'))['words']
    n = 0
    for rel, h in _html():
        if rel.startswith(('_tpl/version', '_tpl/pmain')) or 'noindex, nofollow' in h and rel in ('report-new/index.html', 'report-phone/index.html'):
            continue
        if rel == 'index.html' or rel.startswith(('home-new/', 'report-new/', 'report-phone/')):
            continue                                                                   # drawn by rn-parts.js in the browser, from the same words
        if 'location.replace' in h and '<header' not in h:
            continue
        assert h.count('<header class="rn-head"') == 1 and h.count('<footer class="rn-foot">') == 1, rel
        assert ('Am I ready to pitch' not in h or rel in ('terms/index.html', 'privacy/index.html')) and 'readynav' not in h, rel   # legal text: PM's call, listed in the write-up
        head = h.split('<header class="rn-head"', 1)[1].split('</header>')[0]
        for t, u in words['nav']:
            assert f'<a href="{u}">{t}</a>' in head, (rel, t)
        assert '<nav' not in h.split('<body>')[1].split('</header>')[0], rel
        n += 1
    assert n > 10


def test_the_python_header_is_the_one_the_browser_draws():
    import build
    r = subprocess.run(['node', '-e', '''
      const RN = require("./launch/js/rn-parts.js"), W = require("./launch/rn-words.json").words;
      process.stdout.write(JSON.stringify([RN.header(W, { hooks: true }), RN.footer(W)]));'''], capture_output=True, text=True, cwd=ROOT)
    assert r.returncode == 0, r.stderr
    head, foot = json.loads(r.stdout)
    assert build.rn_header() == head and build.rn_footer() == foot


def test_no_page_links_to_the_old_upload_page():
    for rel, h in _html():
        if rel == 'ready/index.html':
            continue                                                                   # the redirect page itself
        assert not re.search(r'href="[^"]*(?<![a-z-])ready/(?:[?"#])', h), rel
        assert 'src="/ready.js' not in h and '/ready-report.js' not in h, rel
    for rel in ('copy.json',):
        assert not re.search(r'href=\\?"[^"]*ready/', open(os.path.join(ROOT, 'launch', rel), encoding='utf-8').read())


def test_the_old_report_and_score_addresses_lead_on():
    pages = dict(_html())
    assert '"/report-new/"+location.search' in pages['ready/index.html'] and 'noindex' in pages['ready/index.html']
    assert 'id="myrepl"' in pages['account/score/index.html'] and 'http-equiv="refresh"' not in pages['account/score/index.html'] and 'noindex' in pages['account/score/index.html']   # My score lists the reports again (3 Dec)
    assert 'url=../plans/' in pages['pricing/index.html'].replace('"', '')


OLD_PRICE = re.compile(r'\b10\s+(?:free\s+)?credits\b|\b15\s+credits\b|\b10\s+more\s+free\b|\bGet\s+10\s+free\b|\bfull research 15\b|\bten\s+free\b', re.I)


def test_no_text_says_the_old_prices():
    hits = []
    for rel, h in _html():
        for m in OLD_PRICE.finditer(re.sub(r'<script[^>]*type="application/json"[^>]*>.*?</script>', '', h, flags=re.S)):
            hits.append((rel, m.group(0)))
    for f in ('copy.json', 'rn-words.json', 'rn-home.json', 'rn-phone.json'):
        for m in OLD_PRICE.finditer(open(os.path.join(ROOT, 'launch', f), encoding='utf-8').read()):
            hits.append((f, m.group(0)))
    for f in glob.glob(os.path.join(OUT, '**', '*.js'), recursive=True):
        if 'vendor' in f:
            continue
        for m in OLD_PRICE.finditer(open(f, encoding='utf-8', errors='replace').read()):
            hits.append((os.path.relpath(f, OUT), m.group(0)))
    assert not hits, hits[:10]


def test_the_new_prices_are_stated():
    c = json.load(open(os.path.join(ROOT, 'launch', 'copy.json'), encoding='utf-8'))
    assert c['site']['signup']['title'] == 'New here? Get 35 free credits'
    assert '25 credits for one report' in c['site']['pricing']['explain']
    for k in ('preseed', 'seed', 'incubator'):
        assert 'One report costs 25 credits' in c['plans'][k]['pay']['features']
    assert 'A new account gets its own 35 credits.' in c['site']['legal']['privacy']


def test_the_one_step_back_the_box_checks_the_switch_before_it_takes_anything():
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-home-page.js'), encoding='utf-8').read()
    assert "fetch('/api/report-status'" in js and 'closed: !OPEN' in js and 'if (!OPEN) return;' in js
    fn = open(os.path.join(ROOT, 'launch', 'functions', 'api', 'report-status.js'), encoding='utf-8').read()
    assert 'switchState' in fn and 'supabase' not in fn.lower() and 'fetch(' not in fn
    # the sign-in comes back to the home page itself, not to the private address
    assert "location.origin + '/?resume=1'" in js and 'home-new' not in js


def test_the_old_endpoints_and_the_database_are_untouched():
    out = subprocess.run(['git', 'diff', '--name-only', 'origin/main', '--', 'supabase', 'launch/functions/api/ready.js', 'launch/functions/api/research.js',
                          'launch/functions/api/ready-view.js', 'launch/functions/api/report.js', 'launch/functions/api/report-view.js', 'launch/functions/api/_report/model.js',
                          'launch/functions/api/_report/view.js', 'launch/functions/api/_report/link.js', 'launch/functions/api/_report/phrases.js',
                          'launch/js/rn-report.js', 'launch/js/rn-page.js', 'launch/js/rn-phone.js', 'launch/js/rn-phone-page.js'], capture_output=True, text=True, cwd=ROOT)
    assert out.stdout.strip() == '', out.stdout


def test_the_report_is_open_unless_the_variable_says_off():
    # Founder, 3 Dec: live with nothing to set by hand. REPORT_ONE unset = open for everyone; "off" is the pause button.
    job = open(os.path.join(ROOT, 'launch', 'functions', 'api', '_report', 'job.js'), encoding='utf-8').read()
    assert "if (v === '0' || v === 'off') return { on: false };" in job
    assert "if (!v || v === '1' || v === 'on') return { on: true, everyone: true };" in job


def test_the_old_pages_script_never_needs_the_removed_header_parts():
    # 3 Dec: `$('#left').textContent = ...` threw on every old page once the credits counter left the header, so the account never painted.
    app = open(os.path.join(ROOT, 'launch', 'js', 'app.js'), encoding='utf-8').read()
    for gone in ("$('#left').", "$('#av').", "$('#ddem').", "$('#ddplan').", "$('#ddleft')."):
        assert gone not in app, gone


def test_signing_in_without_a_deck_is_not_a_lost_file():
    # Founder, 3 Dec: he signed in from the header (no deck) and got "We lost your file". The error is only for a deck that was dropped.
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-home-page.js'), encoding='utf-8').read()
    assert "if (marked()) { mark(false); return fail('err_gone'); }" in js and "async put(v) { mark(true);" in js


def test_the_header_shows_credits_and_the_invite_gift_when_signed_in():
    # Founder, 3 Dec: "I don't see invite link that's supposed to be at the top. I don't see credits that's supposed to be on top."
    import sys; sys.path.insert(0, os.path.join(ROOT, 'launch'))
    js = open(os.path.join(ROOT, 'launch', 'js', 'rn-parts.js'), encoding='utf-8').read()
    assert 'id="left" href="/plans/"' in js and 'id="invbtn"' in js and "rpc('check_balance'" in js
    page = open(os.path.join(ROOT, 'launch', 'build.py'), encoding='utf-8').read()
    assert 'id="left" href="/plans/"' in page and 'id="invbtn"' in page   # the old pages' header is the same one


def test_the_header_keeps_everything_the_old_one_did():
    # Founder, 3 Dec: "I specifically asked to keep everything." The switch-on header had dropped the account menu, the Pricing link, the
    # invite box and the list of reports. Every built page with a header carries them, with the ids js/app.js fills and wires.
    words = json.load(open(os.path.join(ROOT, 'launch', 'rn-words.json'), encoding='utf-8'))['words']
    assert ['Pricing', '/plans/'] in words['nav'] and words['brand'] == 'Regretamin'
    assert [t for t, _ in words['account_menu']] == ['Account', 'My firms', 'My decks', 'Invite friends']
    n = 0
    for rel, h in _html():
        if '<header class="rn-head"' not in h:
            continue
        head = h.split('<header class="rn-head"', 1)[1].split('</header>')[0]
        for i in ('acctbtn', 'acctdd', 'av', 'ddem', 'ddplan', 'signout', 'invw', 'invbtn', 'invbox', 'invlink', 'invcopy', 'left', 'signin'):
            assert head.count(f'id="{i}"') == 1, (rel, i)
        for t, u in words['account_menu']:
            assert f'<a href="{u}">{t}</a>' in head, (rel, t)
        assert '>Buy more credits</a>' in head and '>Sign out</a>' in head and '<span class="rn-name">Regretamin</span>' in head, rel
        assert 'id="ddleft"' not in head and head.count('id="left"') == 1, rel   # credits are shown once: the pill (founder, 3 Dec)
        assert head.index('id="signout"') > head.index('id="acctdd"'), rel          # Sign out sits inside the account menu, not in the bar
        n += 1
    assert n > 10
