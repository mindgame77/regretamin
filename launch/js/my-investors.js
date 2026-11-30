/* My investors, step 2: folder tabs and the table for one startup on /investors/.
   Rules: claude/my-investors-rules.md. Design: claude/plans/my-investors-design-decisions-2026-11-30.md.
   Data: mi_tabs() (one tab per startup name) and mi_list(report) (the list and its lights), both owner-only and paid-research only.
   Not in this step: They want / You have, Save, search for firms outside the list, the filters on a startup tab. */
(function () {
  const list = document.getElementById('firms-list');
  const wrap = list && list.parentNode;
  const pg = document.querySelector('.firms-pg');
  if (!list || !wrap || !pg) return;
  const C = window.REGRET || {};
  const ROOT = window.REGRET_ROOT || '';
  const q = new URLSearchParams(location.search);
  const demo = q.get('mi-demo') === '1';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const href = (slug) => (window.REGRET_VC_BASE || '/vc/') + encodeURIComponent(slug) + '/';

  // The lights. One line each; this text is the only explanation on the page (rules file, "Legend").
  const LIGHTS = [
    ['gold', 'Recent deal like yours, active, new fund'],
    ['green', 'Recent deal like yours, active'],
    ['blue', 'A deal like yours, but older or less active'],
    ['q', 'Says it invests in companies like yours, no deal on record'],
    ['red', 'Backs a competitor']
  ];
  const LABEL = {}; LIGHTS.forEach((l) => { LABEL[l[0]] = l[1]; });
  const dot = (k) => k === 'q' ? '<span class="mi-dot mi-q" aria-hidden="true">?</span>' : '<span class="mi-dot mi-' + k + '" aria-hidden="true"></span>';

  function fitCell(f) {
    if (!f.light || !LABEL[f.light]) return '<span class="mi-fit"></span>';
    const label = LABEL[f.light];
    if (f.light === 'q' && f.says_url && /^https?:\/\//i.test(f.says_url)) {
      return '<span class="mi-fit"><a href="' + esc(f.says_url) + '" target="_blank" rel="noopener" role="img" aria-label="' + esc(label + '. Open where the firm says so') + '" title="' + esc(label) + '">' + dot('q') + '</a></span>';
    }
    return '<span class="mi-fit"><span role="img" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + dot(f.light) + '</span></span>';
  }
  function flag(cc) {
    cc = String(cc || '').trim().toUpperCase();
    return /^[A-Z]{2}$/.test(cc) ? '<span class="fflag" aria-hidden="true">' + String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65, 0x1F1E6 + cc.charCodeAt(1) - 65) + '</span>' : '';
  }
  function logo(f) {
    const ini = String(f.name || '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
    return '<span class="flg flg-i" aria-hidden="true">' + esc(ini) + '</span>';
  }
  function activity(f) {
    const rule = window.RegretActivity;
    const a = rule && f.activity ? rule.fromText(f.activity) : null;
    if (a) return '<span class="fact"><span class="alab ' + a.cls + '">' + esc(a.text) + '</span></span>';
    return '<span class="fact">' + (f.activity ? '<span class="alab act-new">' + esc(f.activity) + '</span>' : '') + '</span>';
  }
  const num = (n) => (n == null || Number(n) === 0) ? '<span class="mi-zero">0</span>' : esc(Number(n).toLocaleString('en-US'));
  function rowHtml(f, i) {
    const place = [f.city, f.state && f.country === 'US' ? f.state : ''].filter(Boolean).join(', ') || f.country || '';
    // a div, not a link: the question mark inside is a link of its own and links cannot nest
    return '<div class="mi-row">'
      + '<span class="mi-n">' + (i + 1) + '</span>'
      + '<a class="fnm" href="' + href(f.slug) + '">' + logo(f) + '<b>' + esc(f.name) + '</b></a>'
      + fitCell(f)
      + '<span class="fcity">' + flag(f.country) + esc(place) + '</span>'
      + '<span class="mi-c">' + num(f.stage2) + '</span><span class="mi-c">' + num(f.stage5) + '</span><span class="mi-c">' + num(f.sector5) + '</span><span class="mi-c">' + num(f.geo5) + '</span>'
      + activity(f)
      + '</div>';
  }
  const HEAD = [['#', 'mi-n'], ['Investor', ''], ['Fit', 'mi-fit'], ['Based in', ''], ['Stage 2y', 'mi-c'], ['Stage 5y', 'mi-c'], ['Sector 5y', 'mi-c'], ['Geo 5y', 'mi-c'], ['Activity', 'fact']];
  function headHtml() {
    return '<div class="mi-row mi-h">' + HEAD.map((h) => h[0] === 'Fit'
      ? '<span class="mi-fit"><button type="button" class="mi-fitbtn" id="mi-fitbtn" aria-expanded="false" aria-haspopup="dialog" aria-controls="mi-legend">Fit</button></span>'
      : '<span class="' + h[1] + '">' + esc(h[0]) + '</span>').join('') + '</div>';
  }
  function legendHtml() {
    return '<div class="mi-legend" id="mi-legend" role="dialog" aria-label="What the Fit lights mean" hidden>'
      + LIGHTS.map((l) => '<div class="mi-lrow"><span class="mi-lic">' + dot(l[0]) + '</span><span>' + esc(l[1]) + '</span></div>').join('') + '</div>';
  }

  // ---- DOM: the tabs and the table live between the filters and the live list.
  const tabsEl = document.createElement('div');
  tabsEl.className = 'mi-tabs'; tabsEl.setAttribute('role', 'tablist'); tabsEl.setAttribute('aria-label', 'Investors'); tabsEl.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'mi-panel'; panel.hidden = true;
  wrap.insertBefore(tabsEl, list);
  wrap.insertBefore(panel, list);

  let tabs = [], current = null;
  const lists = {};
  function closeLegend() {
    const lg = document.getElementById('mi-legend'), b = document.getElementById('mi-fitbtn');
    if (lg) lg.hidden = true;
    if (b) b.setAttribute('aria-expanded', 'false');
  }
  function drawTabs() {
    const all = '<button type="button" role="tab" class="mi-tab' + (current ? '' : ' on') + '" aria-selected="' + (current ? 'false' : 'true') + '" data-r="">All investors</button>';
    tabsEl.innerHTML = all + tabs.map((t) => '<button type="button" role="tab" class="mi-tab' + (current === t.report ? ' on' : '') + '" aria-selected="' + (current === t.report ? 'true' : 'false') + '" data-r="' + esc(t.report) + '">' + esc(t.name) + '</button>').join('');
  }
  function drawTable(data) {
    const rows = (data && Array.isArray(data.firms)) ? data.firms : [];
    panel.innerHTML = '<div class="mi-table">' + headHtml() + (rows.length ? rows.map(rowHtml).join('') : '<p class="hint mi-none">No investors on this list.</p>') + '</div>' + legendHtml()
      + '<p class="mi-count" aria-live="polite">' + rows.length + ' firm' + (rows.length === 1 ? '' : 's') + '</p>';
  }
  function show(report) {
    current = report || null;
    pg.classList.toggle('mi-on', !!current);
    panel.hidden = !current;
    drawTabs();
    if (!current) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ } return; }
    try { history.replaceState(null, '', '#startup=' + encodeURIComponent(current)); } catch (e) { /* ignore */ }
    if (lists[current]) { drawTable(lists[current]); return; }
    panel.innerHTML = '<p class="hint">Loading your list</p>';
    load(current).then((data) => {
      if (current !== report) return;
      if (data) lists[report] = data;
      if (data) drawTable(data); else panel.innerHTML = '<p class="hint">We could not open this list. Try again in a moment.</p>';
    });
  }
  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.mi-tab');
    if (b) show(b.getAttribute('data-r'));
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#mi-fitbtn');
    if (!b) return;
    const lg = document.getElementById('mi-legend'), open = lg.hidden;
    lg.hidden = !open; b.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLegend(); });
  document.addEventListener('click', (e) => { if (!e.target.closest || !e.target.closest('.mi-panel')) closeLegend(); });

  // ---- data
  let sb = null;
  function load(report) {
    if (demo && window.MI_DEMO) return Promise.resolve(window.MI_DEMO.lists[report] || null);
    return Promise.resolve(sb.rpc('mi_list', { p_report: report })).then((r) => (r && !r.error && r.data) ? r.data : null).catch(() => null);
  }
  function start(t) {
    tabs = Array.isArray(t) ? t.filter((x) => x && x.report && x.name) : [];
    if (!tabs.length) return;                      // no paid research: the page stays as it is
    tabsEl.hidden = false;
    const m = /^#startup=(.+)$/.exec(location.hash || '');
    const want = m && decodeURIComponent(m[1]);
    show(want && tabs.some((x) => x.report === want) ? want : null);
  }
  if (demo) {
    const s = document.createElement('script');
    s.src = ROOT + 'my-investors-demo.js'; s.onload = () => { if (window.MI_DEMO) start(window.MI_DEMO.tabs); };
    document.head.appendChild(s);                  // exists only in preview builds; a 404 here changes nothing
    return;
  }
  if (!(C.url && C.key && window.supabase)) return;
  sb = window.supabase.createClient(C.url, C.key);
  Promise.resolve(sb.auth.getSession()).then((r) => {
    if (!(r && r.data && r.data.session)) return null;
    return sb.rpc('mi_tabs');
  }).then((r) => { if (r && !r.error) start(r.data); }).catch(() => {});
})();
