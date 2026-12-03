"""The new pages (onboarding redesign). They are not in the page registry: they have no link in the navigation, no place in the
sitemap and the same address is never indexed (noindex). Each one has the shared header and footer (js/rn-parts.js) and nothing of
the old site's header, footer or modals.

build(c) is called once by build.py after the registered pages are written. c is the build context (the same one the page builders get).
Step 2 adds one page: /report-new/?report=<id>, the new report page, desktop. Who may open it is decided by the data call
(functions/api/report-view.js: the private switch REPORT_ONE and a report paid as 'full'), not by this file.
"""
import hashlib, html, json, os, shutil

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHARED = ('js/rn-parts.js', 'rn.css')
FILES = {'report-new': ('js/rn-report.js', 'js/rn-page.js')}


def _v(path):
    return hashlib.sha256(open(os.path.join(HERE, path), 'rb').read()).hexdigest()[:10]


def score_pictures():
    """range -> address of its picture, for the ranges that have a file in assets/scores. A range with no file is left out, and the
    page shows its phrase alone."""
    out = {}
    for i in range(10):
        key = f'{i}-{i + 1}'
        if os.path.exists(os.path.join(HERE, 'assets', 'scores', key + '.png')):
            out[key] = f'/assets/scores/{key}.png'
    return out


def _json(x):
    # safe inside <script type="application/json">
    return json.dumps(x, ensure_ascii=False).replace('<', '\\u003c').replace('&', '\\u0026')


def report_new(c):
    words = json.load(open(os.path.join(HERE, 'rn-words.json'), encoding='utf-8'))
    scores = json.load(open(os.path.join(HERE, 'rn-scores.json'), encoding='utf-8'))
    cfg = {k: v for k, v in c.CFG.items() if k in ('url', 'key', 'flv')}
    scripts = ''.join(f'<script defer src="/{p}?v={_v(p)}"></script>' for p in ('js/rn-parts.js',) + FILES['report-new'])
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>{html.escape(words['words']['toolbar_title'])}</title>
<link rel="icon" href="/logo.svg"><link rel="stylesheet" href="/rn.css?v={_v('rn.css')}">
<script>window.REGRET={_json(cfg)}</script><script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0"></script></head>
<body class="rn"><div id="rn-hd"></div><main id="rn-root"></main><div id="rn-ft"></div>
<script type="application/json" id="rn-words">{_json(words)}</script><script type="application/json" id="rn-scores">{_json(scores)}</script><script type="application/json" id="rn-score-pics">{_json(score_pictures())}</script>
{scripts}</body></html>'''


def build(c):
    out = c.OUT
    for p in SHARED + sum(FILES.values(), ()):
        dest = os.path.join(out, p)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy(os.path.join(HERE, p), dest)
    sc = os.path.join(HERE, 'assets', 'scores')
    if os.path.isdir(sc):
        shutil.copytree(sc, os.path.join(out, 'assets', 'scores'), dirs_exist_ok=True)
    d = os.path.join(out, 'report-new')
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(report_new(c))
