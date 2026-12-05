"""The new pages (onboarding redesign). /report-new/ and /report-phone/ are not in the page registry: no place in the sitemap and noindex.
Since the switch-on (step 6) the home page is registered (home_live, below) and /home-new/ only leads to it.
Before: they had no link in the navigation and the same address was never indexed (noindex). Each one has the shared header and footer (js/rn-parts.js) and nothing of
the old site's header, footer or modals.

build(c) is called once by build.py after the registered pages are written. c is the build context (the same one the page builders get).
Step 2 adds one page: /report-new/?report=<id>, the new report page, desktop. Who may open it is decided by the data call
(functions/api/report-view.js: the private switch REPORT_ONE and a report paid as 'full'), not by this file.
"""
import hashlib, html, json, os, shutil

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHARED = ('js/rn-parts.js', 'rn.css', 'rn-phone.css')
FILES = {'report-new': ('js/rn-report.js', 'js/rn-page.js'), 'home-new': ('js/rn-home.js', 'js/rn-home-page.js'),
         'report-phone': ('js/rn-report.js', 'js/rn-phone.js', 'js/rn-phone-page.js')}


def _v(path):
    return hashlib.sha256(open(os.path.join(HERE, path), 'rb').read()).hexdigest()[:10]


def _json(x):
    # safe inside <script type="application/json">
    return json.dumps(x, ensure_ascii=False).replace('<', '\\u003c').replace('&', '\\u0026')


def report_new(c):
    words = json.load(open(os.path.join(HERE, 'rn-words.json'), encoding='utf-8'))
    cfg = {k: v for k, v in c.CFG.items() if k in ('url', 'key', 'flv')}
    # The firms table is the live My investors row: its own script (/my-investors-report.js, which also loads its stylesheet) and the
    # activity rule (/dates.js). Both are the live site's files, served from the root as the live pages serve them.
    live = ''.join(f'<script defer src="/{u}?v={_v(p)}"></script>' for u, p in (('dates.js', 'js/dates.js'), ('my-investors-report.js', 'js/my-investors-report.js')))
    scripts = live + ''.join(f'<script defer src="/{p}?v={_v(p)}"></script>' for p in ('js/rn-parts.js',) + FILES['report-new'])
    photo = '/assets/team/olexi.jpg' if os.path.exists(os.path.join(HERE, 'assets', 'team', 'olexi.jpg')) else None
    cfg['photo'] = photo
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>{html.escape(words['words']['toolbar_title'])}</title>
<link rel="icon" href="/logo.svg"><link rel="stylesheet" href="/rn.css?v={_v('rn.css')}">
<script>window.REGRET={_json(cfg)};window.REGRET_ROOT='/'</script><script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0"></script></head>
<body class="rn"><div id="rn-hd"></div><main id="rn-root"></main><div id="rn-ft"></div>
<script type="application/json" id="rn-words">{_json(words)}</script>
{scripts}</body></html>'''


# What a visitor who opens an old address on the home page needs: the map (?view=...), the Stripe return (?paid=1), an invite link (?i=CODE),
# the pricing popup (?pricing=1). The server does this first with a 302 (functions/_switch/routes.js); this runs when the page is served
# without the functions. Kept identical to routes.js (a test runs both on the same addresses).
HOME_REDIRECT = ("(function(){var q=location.search,p=new URLSearchParams(q),t=null;"
                 "if(p.has('view'))t='/map/'+q;else if(p.get('paid')==='1')t='/account/'+q;else if(p.has('i')&&p.get('signin')!=='1')t='/?signin=1&'+q.slice(1);else if(p.get('pricing')==='1')t='/plans/';"
                 "if(t)location.replace(t+location.hash)})()")


def home_live(c, head=''):
    """/ : the home page since the switch-on (step 6): the deck box, sign-in, extra information and reading are drawn by the page's own scripts;
    whether a report can be made is decided by the server (the private switch REPORT_ONE, read through /api/report-status and enforced by
    /api/report). Indexed like the old home page was, with the analytics and cookie bar every other page has. `head` is the registry's
    description, canonical and share tags."""
    words = json.load(open(os.path.join(HERE, 'rn-words.json'), encoding='utf-8'))
    home = json.load(open(os.path.join(HERE, 'rn-home.json'), encoding='utf-8'))
    cfg = {k: v for k, v in c.CFG.items() if k in ('url', 'key', 'flv')}
    cfg['photo'] = '/assets/team/olexi.jpg' if os.path.exists(os.path.join(HERE, 'assets', 'team', 'olexi.jpg')) else None
    own = ''.join(f'<script defer src="/{p}?v={_v(p)}"></script>' for p in ('js/rn-parts.js',) + FILES['home-new'])
    shared = ''.join(f'<script defer src="/{u}?v={c.V[k]}"></script>' for u, k in (('ga.js', 'ga'), ('track.js', 'track')))
    title = html.escape(c.S['pages']['home']['title'])
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>
<script>{HOME_REDIRECT}</script>{c.GA_HEAD}{head}
<link rel="icon" href="/logo.svg"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="stylesheet" href="/rn.css?v={_v('rn.css')}">
<script>window.REGRET={_json(cfg)};window.REGRET_ROOT='/'</script><script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0"></script></head>
<body class="rn rn-home"><div id="rn-hd"></div><main id="rn-root"></main><div id="rn-ft"></div>
<script type="application/json" id="rn-words">{_json(words)}</script><script type="application/json" id="rn-home">{_json({'words': home['words'], 'stats': home['stats']})}</script>
{own}{shared}</body></html>'''


def home_new_redirect():
    """/home-new/ (the private address of steps 3 to 5) leads to the home page, with the query kept."""
    return ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Regretamin</title>'
            '<meta http-equiv="refresh" content="0;url=/"><script>location.replace("/"+location.search+location.hash)</script></head>'
            '<body><a href="/">Regretamin</a></body></html>')


def report_phone(c):
    """/report-phone/?report=<id>: the phone report (step 5, board 4), one card at a time. Private like the others: noindex, no link to it.
    It reads the same data call as the desktop report (functions/api/report-view.js), so who may open it is decided there."""
    words = json.load(open(os.path.join(HERE, 'rn-words.json'), encoding='utf-8'))
    own = json.load(open(os.path.join(HERE, 'rn-phone.json'), encoding='utf-8'))
    cfg = {k: v for k, v in c.CFG.items() if k in ('url', 'key', 'flv')}
    cfg['photo'] = '/assets/team/olexi.jpg' if os.path.exists(os.path.join(HERE, 'assets', 'team', 'olexi.jpg')) else None
    scripts = ''.join(f'<script defer src="/{p}?v={_v(p)}"></script>' for p in ('js/rn-parts.js',) + FILES['report-phone'])
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>{html.escape(words['words']['toolbar_title'])}</title>
<link rel="icon" href="/logo.svg"><link rel="stylesheet" href="/rn.css?v={_v('rn.css')}"><link rel="stylesheet" href="/rn-phone.css?v={_v('rn-phone.css')}">
<script>window.REGRET={_json(cfg)};window.REGRET_ROOT='/'</script><script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0"></script></head>
<body class="rn rn-phone"><div id="rn-hd"></div><main id="rn-root"></main><div id="rn-ft"></div>
<script type="application/json" id="rn-words">{_json(words)}</script><script type="application/json" id="rn-phone">{_json({'words': own['words']})}</script>
{scripts}</body></html>'''


def build(c):
    out = c.OUT
    for p in SHARED + tuple(dict.fromkeys(sum(FILES.values(), ()))):
        dest = os.path.join(out, p)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy(os.path.join(HERE, p), dest)
    sc = os.path.join(HERE, 'assets', 'scores')
    if os.path.isdir(sc):
        shutil.copytree(sc, os.path.join(out, 'assets', 'scores'), dirs_exist_ok=True)
    d = os.path.join(out, 'report-new')
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(report_new(c))
    if os.path.isdir(os.path.join(HERE, 'assets', 'home')):
        shutil.copytree(os.path.join(HERE, 'assets', 'home'), os.path.join(out, 'assets', 'home'), dirs_exist_ok=True)
    # The example report must have a picture for every slide of its deck (founder, 4 Dec: it went live with 14 blank bars). The build stops otherwise.
    exj = os.path.join(HERE, 'assets', 'example', 'report.json')
    if os.path.exists(exj):
        want = int((json.load(open(exj, encoding='utf-8'))['view'].get('deck') or {}).get('slides') or 0)
        have = [k for k in range(1, want + 1) if os.path.getsize(os.path.join(HERE, 'assets', 'example', 'slides', f'{k}.jpg')) > 1000] if all(os.path.exists(os.path.join(HERE, 'assets', 'example', 'slides', f'{k}.jpg')) for k in range(1, want + 1)) else []
        if len(have) < want:
            raise SystemExit(f'example report: {want} slides in report.json but {len(have)} pictures in assets/example/slides')
    if os.path.isdir(os.path.join(HERE, 'assets', 'example')):   # the example report's data (the home page's "Show me a report")
        shutil.copytree(os.path.join(HERE, 'assets', 'example'), os.path.join(out, 'assets', 'example'), dirs_exist_ok=True)
    # which company logos we hold (assets/logos/c-<slug>.png): the report shows a competitor's logo only from our own files
    lg = os.path.join(HERE, 'assets', 'logos')
    if os.path.isdir(lg):
        os.makedirs(os.path.join(out, 'assets', 'logos'), exist_ok=True)
        open(os.path.join(out, 'assets', 'logos', 'companies.json'), 'w').write(json.dumps(sorted(f[2:-4] for f in os.listdir(lg) if f.startswith('c-') and f.endswith('.png')), separators=(',', ':')))
    d = os.path.join(out, 'home-new')
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(home_new_redirect())
    d = os.path.join(out, 'report-phone')
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(report_phone(c))
