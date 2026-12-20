/* My investors, step 2: folder tabs and the table for one startup on /investors/.
   Rules: claude/my-investors-rules.md. Design: claude/plans/my-investors-design-decisions-2026-11-30.md.
   Data: mi_tabs() (one tab per startup name) and mi_list(report) (the list and its lights), both owner-only and paid-research only.
   Step 4 (Save, search on the tab) lives in my-investors-save.js (the order, the search, the buttons) and my-investors-save.css; this file draws with them.
   Not in this step: the filters on a startup tab. */
(function () {
  const list = document.getElementById('firms-list');
  const wrap = list && list.parentNode;
  const pg = document.querySelector('.firms-pg');
  if (!list || !wrap || !pg) return;
  const C = window.REGRET || {};
  const ROOT = window.REGRET_ROOT || '';
  const q = new URLSearchParams(location.search);
  const demo = q.get('mi-demo') === '1';
  // Live since 1 Dec 2026. The switch stays as the one way to take the tabs back to private (?mi=1 only): set it to true.
  const MI_PRIVATE_SWITCH = false;
  if (MI_PRIVATE_SWITCH && q.get('mi') !== '1') return;   // nothing below runs: no DOM, no stylesheet, no request; the page is the live page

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

  // The light is only a light, never a link. For a question mark the Sector cell says "Stated" as plain text: it leads nowhere (founder, 30 Nov).
  function fitCell(f) {
    if (!f.light || !LABEL[f.light]) return '<span class="mi-fit"></span>';
    const label = LABEL[f.light];
    return '<span class="mi-fit"><span role="img" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + dot(f.light) + '</span></span>';
  }
  function sectorCell(f) {
    if (f.light === 'q') {
      return '<span class="mi-c"><span class="mi-says">Stated</span></span>';   // plain text, not a link; the word is the founder's choice (30 Nov)
    }
    return '<span class="mi-c">' + pair(f.sector2, f.sector5) + '</span>';
  }
  function flag(cc) {
    cc = String(cc || '').trim().toUpperCase();
    return /^[A-Z]{2}$/.test(cc) ? '<span class="fflag" aria-hidden="true">' + String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65, 0x1F1E6 + cc.charCodeAt(1) - 65) + '</span>' : '';
  }
  // The live list's logo source: assets/logos/firms.json says which firms have one (assets/logos/f-<slug>.png); everyone else gets the initials.
  let FLOGOS = new Set();
  const LOGO_BASE = ROOT + 'assets/logos/';
  function logo(f) {
    if (FLOGOS.has(f.slug)) return '<img class="flg" src="' + LOGO_BASE + 'f-' + encodeURIComponent(f.slug) + '.png" alt="" width="28" height="28" loading="lazy" data-ini="' + esc(initials(f)) + '">';
    return '<span class="flg flg-i" aria-hidden="true">' + esc(initials(f)) + '</span>';
  }
  function initials(f) {
    return String(f.name || '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  }
  // The live page's own Activity cell (launch/js/firms.js activityHtml): the same markup inside a .frow wrapper (display:contents,
  // see my-investors.css), so the live styles draw the dot, the word and the signal icons. The signal list is the live one;
  // a one-line export from firms.js would remove this copy (asked in the step 2 report).
  const SIGNALS = [
    ['up', '\uD83D\uDE80', 'Speeding up', 'At least 10 more deals in the last 12 months than in the 12 months before.'],
    ['down', '\uD83D\uDCC9', 'Slowing down', 'At least 10 fewer deals in the last 12 months than in the 12 months before.'],
    ['top', '\uD83D\uDCAF', 'Top 100', 'On the Regretamin Top Firms list for the year.'],
    ['chain', '\uD83D\uDD17', 'Top firms follow it', 'Five or more top-100 firms invested after it, at least twice each.'],
    ['lead', '\uD83C\uDFC6', 'Leads rounds', 'Led at least half of its deals in the last 12 months (10 deals or more).'],
    ['spec', '\uD83C\uDFAF', 'Specialist', 'More than half of its deals are in one sector.'],
    ['fund', '\uD83D\uDCB0', 'Fresh fund', 'Closed a new fund in the last 12 months.']
  ];
  function signals(f) {
    const have = Array.isArray(f.signals) ? f.signals : [];
    return SIGNALS.filter((g) => have.indexOf(g[0]) !== -1).map((g) => {
      // the live list's own tips (firms.js signalsHtml), with this firm's numbers where it has them
      let tip = g[2] + '. ' + g[3];
      if ((g[0] === 'up' || g[0] === 'down') && f.deals_now != null) tip = g[2] + ': ' + f.deals_now + ' deals in the last 12 months, ' + f.deals_prev + ' in the 12 before.';
      if (g[0] === 'lead' && f.deals_now != null) tip = g[2] + ': led ' + f.led_now + ' of its ' + f.deals_now + ' deals in the last 12 months.';
      return '<span class="fsigw" role="img" aria-label="' + esc(g[2]) + '" title="' + esc(tip) + '">'
        + (g[1] ? '<span class="fsig" aria-hidden="true">' + g[1] + '</span>' : '<span class="fsig f100" aria-hidden="true">100</span>') + '</span>';
    }).join('');
  }
  function activity(f) {
    const rule = window.RegretActivity;
    const a = rule && f.activity ? rule.fromText(f.activity) : null;
    return '<span class="frow mi-act"><span class="fact">' + (a ? '<span class="alab ' + a.cls + '">' + esc(a.text) + '</span>' : '') + signals(f) + '</span></span>';
  }
  const num = (n) => (n == null || Number(n) === 0) ? '<span class="mi-zero">0</span>' : esc(Number(n).toLocaleString('en-US'));
  // Two years, then five years in brackets: "67 (218)" (founder, 17 Dec). A list made before the 2-year sector count existed shows the 5-year one alone.
  const pair = (a, b) => (a == null ? '' : num(a) + ' ') + '<span class="mi-p5">(' + esc(Number(b || 0).toLocaleString('en-US')) + ')</span>';
  // People you know (launch/js/people-you-know.js): the column exists only when the founder's LinkedIn file found someone.
  const PKon = () => !!(window.PYK && window.PYK.has());
  function rowHtml(x, i) {
    const f = x.f, SV = window.MiSave;
    const place = [f.city, f.state && f.country === 'US' ? f.state : ''].filter(Boolean).join(', ') || f.country || '';
    // a div, not a link: the question mark inside is a link of its own and links cannot nest
    return '<div class="mi-row' + (x.state ? ' mi-is-' + x.state : '') + (x.found ? ' mi-found' : '') + '" data-slug="' + esc(f.slug) + '">'
      + '<span class="mi-n">' + (i + 1) + '</span>'
      + '<a class="fnm" href="' + href(f.slug) + '" target="_blank" rel="noopener">' + logo(f) + '<b>' + esc(f.name) + '</b><span class="mi-vh">, opens in a new tab</span></a>'
      + fitCell(f)
      + '<span class="fcity">' + flag(f.country) + esc(place) + '</span>'
      + '<span class="mi-c">' + pair(f.stage2, f.stage5) + '</span>' + sectorCell(f)
      + '<span class="mi-want"></span>'
      + (PKon() ? window.PYK.cellHtml(window.PYK.list(f.slug)) : '')
      + activity(f)
      + (SV ? SV.cell(x.state, f.name) : '')
      + '</div>';
  }
  // [label, cell class, sort key]; no key = not sortable (the number, Fit and Save)
  const HEAD0 = [['#', 'mi-n', ''], ['Investor', '', 'name'], ['Fit', 'mi-fit', ''], ['Based in', '', 'place'], ['Stage 2y (5y)', 'mi-c', 'stage2'], ['Sector 2y (5y)', 'mi-c', 'sector2'], ['They want / You have', 'mi-want', 'want']];
  const HEAD1 = [['Activity', 'fact', 'activity']];
  const heads = () => HEAD0.concat(PKon() ? [['People you know', 'mi-pplh', 'people']] : [], HEAD1);
  const sorts = {};                                   // report -> { key, asc } or nothing: the engine's order
  function headHtml() {
    const SV = window.MiSave, cur = sorts[current];
    return '<div class="mi-row mi-h">' + heads().map((h) => {
      if (h[0] === 'Fit') {                              // Fit sorts (gold, green, blue, ?, red); the ? beside it is the legend
        const on = cur && cur.key === 'fit';
        return '<span class="mi-fit">' + (SV ? '<button type="button" class="mi-sort' + (on ? ' sorted' : '') + '" data-sort="fit" aria-sort="' + (on ? (cur.asc ? 'ascending' : 'descending') : 'none') + '">Fit' + (on ? '<span class="arrow">' + (cur.asc ? '\u2191' : '\u2193') + '</span>' : '') + '</button>' : '<span>Fit</span>')
          + '<button type="button" class="mi-fitbtn" id="mi-fitbtn" aria-expanded="false" aria-haspopup="dialog" aria-controls="mi-legend" aria-label="What the Fit lights mean">?</button></span>';
      }
      if (!h[2] || !SV) return '<span class="' + h[1] + '">' + esc(h[0]) + '</span>';
      const on = cur && cur.key === h[2];
      return '<span class="' + h[1] + '"><button type="button" class="mi-sort' + (on ? ' sorted' : '') + '" data-sort="' + h[2] + '" aria-sort="' + (on ? (cur.asc ? 'ascending' : 'descending') : 'none') + '">'
        + esc(h[0]) + (on ? '<span class="arrow">' + (cur.asc ? '\u2191' : '\u2193') + '</span>' : '') + '</button></span>';
    }).join('') + (window.MiSave ? '<span class="mi-sv"><span class="mi-vh">Save</span></span>' : '') + '</div>';
  }

  // ---- They want / You have (step 3). The lines come from mi_lines(report, slugs); a line's "have" is what the startup's saved facts say.
  // Row: one line, never wrapped: the quote if it fits, else the summary; then the first match; "+N more" opens the row.
  const wants = {};                                   // report -> { slug: [line] }
  const openFirm = {};                                // report -> slug of the open row
  const pairsOf = (lines) => { const out = []; (lines || []).forEach((l) => { (l.have || []).forEach((h) => out.push({ line: l, have: h })); }); return out; };
  const matched = (lines) => (lines || []).filter((l) => Array.isArray(l.have) && l.have.length).map((l) => Object.assign({}, l, { have: l.have.filter((h, i, a) => a.indexOf(h) === i) }));
  const quoted = (l) => l.quote ? '“' + l.quote + '”' : l.summary;
  let meter = null;                                   // hidden span: how wide a quote is in the cell's own font
  function fits(text, room) {
    if (!meter) { meter = document.createElement('span'); meter.className = 'mi-meter'; meter.setAttribute('aria-hidden', 'true'); document.body.appendChild(meter); }
    meter.textContent = text;
    return meter.getBoundingClientRect().width <= room;
  }
  function wantCellHtml(lines, room) {
    if (!lines || !lines.length) return '';
    const hit = matched(lines), top = hit.length ? hit[0] : lines[0];
    const text = top.quote && fits(quoted(top), room) ? quoted(top) : top.summary;
    const more = hit.length - 1;                      // "+N more" counts statements, not facts
    // The whole text is a button: it opens the row with every statement in full (founder, 30 Nov: the cut-off text must be readable).
    return '<button type="button" class="mi-wl mi-wbtn" aria-expanded="false" title="Show the full text"><span class="mi-lab">WANT</span><span class="mi-wt">' + esc(text) + '</span>'
      + (hit.length ? '<span class="mi-lab mi-lab-y">HAVE</span><b class="mi-ht">' + esc(hit[0].have[0]) + '</b>' : '') + '</button>'
      + (more > 0 ? '<button type="button" class="mi-more" aria-expanded="false">+' + more + ' more</button>' : '');
  }
  // One row per statement, every statement of the firm, in full. Matched ones first (the server orders them so), each with every fact
  // beside it; a statement with no match shows without "you have".
  function openHtml(slug, name, lines) {
    if (!lines || !lines.length) return '<div class="mi-open" role="region" aria-label="What ' + esc(name) + ' says" data-for="' + esc(slug) + '"><div class="mi-orow"><span class="mi-ol">No statements from this firm yet.</span></div></div>';
    return '<div class="mi-open" role="region" aria-label="What ' + esc(name) + ' says" data-for="' + esc(slug) + '">' + (lines || []).map((l0) => {
      const l = Object.assign({}, l0, { have: (Array.isArray(l0.have) ? l0.have : []).filter((h, i, a) => a.indexOf(h) === i) });
      const meta = [l.who, l.year].filter(Boolean).join(' · ');
      return '<div class="mi-orow"><span class="mi-ol">They want</span><span class="mi-oq">' + esc(l.quote ? '“' + l.quote + '”' : l.summary) + '</span>'
        + (meta ? '<span class="mi-om">' + esc(meta) + '</span>' : '')
        + (l.src && /^https?:\/\//i.test(l.src) ? '<a class="mi-os" href="' + esc(l.src) + '" target="_blank" rel="noopener">' + esc((l.type || 'Source') + ' ↗') + '</a>' : '')
        + (l.have.length ? '<span class="mi-oa" aria-hidden="true">→</span><span class="mi-ol">you have</span>'
            + l.have.map((h) => '<span class="mi-oh">' + esc(h) + '</span>').join('') : '') + '</div>';
    }).join('') + '</div>';
  }
  // only: the rows just added by scrolling; without it every row on the page is painted.
  function paintWants(only) {
    if (!current) return;
    const w = wants[current] || {};
    const all = only || panel.querySelectorAll('.mi-table > .mi-row[data-slug]');
    // Every row has the same columns, so the cell's width is read once: reading it per row made the browser lay the table out per row.
    const one = panel.querySelector('.mi-table > .mi-row[data-slug] .mi-want');
    const room = Math.max(60, (one ? one.clientWidth : 0) - 150);     // a quote is shown when it fits on its own line (the label and "+N more" take the rest)
    all.forEach((row) => {
      const cell = row.querySelector('.mi-want'), slug = row.getAttribute('data-slug');
      if (!cell) return;
      cell.innerHTML = wantCellHtml(w[slug], room);
      const next = row.nextElementSibling, isOpen = openFirm[current] === slug;   // any row opens, also one with no statements
      if (next && next.classList.contains('mi-open')) next.remove();
      const btn = cell.querySelector('.mi-more'), wb = cell.querySelector('.mi-wbtn');
      if (wb) wb.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      if (isOpen) {
        if (btn) { btn.setAttribute('aria-expanded', 'true'); btn.textContent = btn.textContent + ' ▴'; }
        const nm = row.querySelector('.fnm b');
        row.insertAdjacentHTML('afterend', openHtml(slug, nm ? nm.textContent : slug, w[slug]));
      } else if (btn) btn.textContent = btn.textContent + ' ▾';
    });
  }
  // New want lines arrived: the cells fill; when the table is sorted by that column the rows move too.
  function wantsIn(report) { if (sorts[report] && sorts[report].key === 'want') drawTable(lists[report]); else paintWants(); }
  function loadWants(report) {
    const data = lists[report];
    const slugs = ((data && data.firms) || []).concat(extras[report] || []).map((f) => f.slug);
    if (demo && window.MI_DEMO) return Promise.resolve((window.MI_DEMO.wants || {})[report] || {});
    if (!slugs.length) return Promise.resolve({});
    return Promise.resolve(sb.rpc('mi_lines', { p_report: report, p_slugs: slugs })).then((r) => {
      if (!r || r.error || !r.data) return null;
      const out = {}; (r.data.firms || []).forEach((f) => { out[f.slug] = f.lines || []; });
      out.__pending = r.data.pending || 0;
      return out;
    }).catch(() => null);
  }
  // The facts and the matching run on the server, a piece per call, until it says done. Nothing shows for it: cells fill as it goes.
  const running = {};
  async function runMatch(report) {
    if (demo || running[report] || !sb) return;
    running[report] = true;
    try {
      for (let i = 0, busy = 0; i < 200 && current === report; i++) {
        const ss = await sb.auth.getSession(), tok = ss && ss.data && ss.data.session && ss.data.session.access_token;
        if (!tok) break;
        const r = await fetch('/api/mi-match', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ report: report, extra: (extras[report] || []).map((f) => f.slug) }) }).catch(() => null);
        const j = r && r.ok ? await r.json().catch(() => null) : null;
        if (!j || j.error) break;
        if (j.busy) { if (++busy > 25) break; await new Promise((ok) => setTimeout(ok, 3000)); continue; }
        // The research bot does the work (since 20 Dec): the page shows what is saved so far and looks again, for up to 10 minutes.
        if (j.waiting) { if (++busy > 120) break; const w = await loadWants(report); if (w) { delete w.__pending; wants[report] = w; if (current === report) wantsIn(report); } await new Promise((ok) => setTimeout(ok, 5000)); continue; }
        if (j.step) { const w = await loadWants(report); if (w) { delete w.__pending; wants[report] = w; if (current === report) wantsIn(report); } }
        if (j.done) break;
      }
    } finally { running[report] = false; }
  }
  function legendHtml() {
    return '<div class="mi-legend" id="mi-legend" role="dialog" aria-label="What the Fit lights mean" hidden>'
      + LIGHTS.map((l) => '<div class="mi-lrow"><span class="mi-lic">' + dot(l[0]) + '</span><span>' + esc(l[1]) + '</span></div>').join('') + '</div>';
  }

  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet'; sheet.href = ROOT + 'my-investors.css?v=' + (document.querySelector('script[src*="my-investors.js"]') || { src: '' }).src.split('v=')[1];
  document.head.appendChild(sheet);

  // Which firms have a logo: the same small file the live list reads. A plain file request; rows drawn before it arrives are redrawn when it does.
  (function loadLogoList() {
    const done = (list) => { FLOGOS = new Set(Array.isArray(list) ? list : []); if (current && lists[current]) drawTable(lists[current]); };
    if (demo) return;                                   // the preview sets its own list when its data is in
    if (typeof XMLHttpRequest !== 'function') return;
    const x = new XMLHttpRequest();
    x.open('GET', ROOT + 'assets/logos/firms.json' + ((window.REGRET && window.REGRET.flv) ? '?v=' + window.REGRET.flv : ''));
    x.onload = () => { let l = []; try { l = x.status === 200 ? JSON.parse(x.responseText) : []; } catch (e) { l = []; } done(l); };
    x.send();
  })();

  // ---- DOM: the tabs and the table live between the filters and the live list.
  const IK = 'iknow';                                    // the tab "Investors I know" (not a report)
  let ik = false, lastReport = null, qph = null;
  const tabsEl = document.createElement('div');
  tabsEl.className = 'mi-tabs'; tabsEl.setAttribute('role', 'tablist'); tabsEl.setAttribute('aria-label', 'Investors'); tabsEl.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'mi-panel'; panel.hidden = true;
  wrap.insertBefore(tabsEl, list);
  wrap.insertBefore(panel, list);
  // A logo that does not load becomes the initials tile
  panel.addEventListener('error', (e) => {
    const im = e.target;
    if (im && im.tagName === 'IMG' && im.classList.contains('flg')) im.outerHTML = '<span class="flg flg-i" aria-hidden="true">' + esc(im.getAttribute('data-ini') || '') + '</span>';
  }, true);
  panel.addEventListener('click', (e) => {
    // The whole row opens it (founder, 30 Nov). The name still goes to the firm's page, the bookmark saves and the cross moves it down:
    // a click on any link or on any other button is theirs, not the row's.
    if (!e.target.closest) return;
    const own = e.target.closest('.mi-more, .mi-wbtn');
    if (!own && e.target.closest('a, button, input, label, .mi-open')) return;
    const row = e.target.closest('.mi-table > .mi-row[data-slug]');
    if (!row) return;
    const slug = row.getAttribute('data-slug');
    openFirm[current] = openFirm[current] === slug ? null : slug;
    paintWants();
  });
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(paintWants, 150); });


  // The count at the top right (the live page's #firms-count) shows the startup's list while a startup tab is open, and the live number again on All investors.
  const countEl = document.getElementById('firms-count');
  const qin = document.getElementById('firms-q');          // the live search box: on a startup tab it searches the startup's list
  let liveCount = null, mine = '', watching = null;
  function paintCount(n) {
    if (!countEl) return;
    if (n == null) {                                   // back to All investors: the live text as it last was
      if (watching) { watching.disconnect(); watching = null; }
      if (liveCount != null) countEl.textContent = liveCount;
      liveCount = null; mine = '';
      return;
    }
    if (liveCount == null) liveCount = countEl.textContent;
    mine = n.toLocaleString('en-US') + (n === 1 ? ' firm' : ' firms');
    countEl.textContent = mine;
    if (!watching && window.MutationObserver) {        // the live list may repaint its number meanwhile (a late answer): keep ours, remember theirs
      watching = new MutationObserver(() => { if (countEl.textContent !== mine) { liveCount = countEl.textContent; countEl.textContent = mine; } });
      watching.observe(countEl, { childList: true, characterData: true, subtree: true });
    }
  }
  let tabs = [], current = null;
  const lists = {};
  // ---- Save and search on the tab (step 4). saves: report -> [{slug, state}]; extras: report -> rows of saved firms that are not on the list;
  // found: report -> { folded term: rows from mi_find }.
  const saves = {}, extras = {}, found = {};
  // ---- The six filters (Region, Industries, Investment stages, Investor status, Signals, Deals this year). They live on the page already (firms.js
  // draws them and keeps their choices as the tags in #firms-chips); this file only reads those tags and asks mi_filter which of the tab's firms pass,
  // by the live list's own rules. Nothing of firms.js is changed.
  const BIG_REGIONS = { north_america: 1, europe: 1, asia: 1, latam: 1, africa: 1, middle_east: 1, oceania: 1, unknown: 1 };
  function readFilters() {
    const f = { region: [], industry: [], stage: [], status: [], signal: [], dealsyear: [] };
    document.querySelectorAll('#firms-chips [data-tag-key]').forEach((b) => { const k = b.getAttribute('data-tag-key'); if (f[k]) f[k].push(b.getAttribute('data-tag-val')); });
    return f;
  }
  const filtersOn = (f) => Object.keys(f).some((k) => f[k].length);
  const okBy = {};                                    // report -> filter key -> { slug: true | false }
  let waiting = false;                                // a filter answer is on its way
  let term = '', seq = 0;
  function view(report) {
    const data = lists[report], SV = window.MiSave, firms = (data && Array.isArray(data.firms)) ? data.firms : [];
    if (!SV) return firms.map((f) => ({ f: f, state: '' }));
    const ord = SV.order(firms, extras[report] || [], saves[report] || []);
    let rows = term ? SV.search(term, ord, (found[report] || {})[SV.fold(term)] || [], saves[report] || []) : ord;
    const fl = readFilters();
    if (filtersOn(fl)) { const ok = (okBy[report] || {})[JSON.stringify(fl)] || {}; rows = rows.filter((x) => ok[x.f.slug] === true); }
    const pk = PKon() ? (f) => window.PYK.list(f.slug).length : null;
    if (pk && sorts[report] && (sorts[report].key === 'people' || sorts[report].key === 'sector2')) {
      // these two are not columns the Save file knows: sorted here, saved rows first and crossed rows last as everywhere
      const k = sorts[report].key, dir = sorts[report].asc ? 1 : -1, grp = (x) => (x.state === 'saved' ? 0 : x.state === 'crossed' ? 3 : x.found ? 2 : 1);
      const val = (f) => (k === 'people' ? pk(f) : Number(f.sector2 != null ? f.sector2 : f.sector5) || 0);
      return rows.map((x, i) => ({ x: x, i: i })).sort((A, B) => grp(A.x) - grp(B.x) || dir * (val(A.x.f) - val(B.x.f)) || A.i - B.i).map((o) => o.x);
    }
    if (!pk && sorts[report] && sorts[report].key === 'sector2') {
      const dir = sorts[report].asc ? 1 : -1, grp = (x) => (x.state === 'saved' ? 0 : x.state === 'crossed' ? 3 : x.found ? 2 : 1);
      const val = (f) => Number(f.sector2 != null ? f.sector2 : f.sector5) || 0;
      return rows.map((x, i) => ({ x: x, i: i })).sort((A, B) => grp(A.x) - grp(B.x) || dir * (val(A.x.f) - val(B.x.f)) || A.i - B.i).map((o) => o.x);
    }
    const out = SV.sortRows(rows, sorts[report], {
      activity: (f) => { const r = window.RegretActivity, a = r && f.activity ? r.fromText(f.activity) : null; return a ? a.rank : null; },
      want: (f) => matched((wants[report] || {})[f.slug]).length
    });
    // "People I know first" (on unless the founder turns it off): with no column sort chosen, the firms where they know someone lead, in the same order as before.
    if (pk && window.PYK.first && !(sorts[report] && sorts[report].key)) return out.filter((x) => pk(x.f) > 0 && x.state !== 'crossed').concat(out.filter((x) => !(pk(x.f) > 0 && x.state !== 'crossed')));
    return out;
  }
  // Asks the server about the firms of this tab that have not been asked about for the current filters, then draws again.
  function askFilters(report) {
    const SV = window.MiSave, fl = readFilters();
    if (!SV || !filtersOn(fl)) { waiting = false; return; }
    const key = JSON.stringify(fl);
    const ord = SV.order((lists[report] && lists[report].firms) || [], extras[report] || [], saves[report] || []);
    const all = (term ? SV.search(term, ord, (found[report] || {})[SV.fold(term)] || [], saves[report] || []) : ord).map((x) => x.f.slug);
    const have = ((okBy[report] = okBy[report] || {})[key] = okBy[report][key] || {});
    const need = all.filter((sl) => have[sl] === undefined).slice(0, 800);
    if (!need.length) { waiting = false; return; }
    waiting = true;
    const args = {
      p_report: report, p_slugs: need, p_region: fl.region.filter((v) => BIG_REGIONS[v]), p_map_region: fl.region.filter((v) => !BIG_REGIONS[v]),
      p_industry: fl.industry, p_stage: fl.stage, p_status: fl.status, p_signals: fl.signal, p_deals_year: fl.dealsyear[0] || null
    };
    const ask = demo && window.MI_DEMO && window.MI_DEMO.filter ? Promise.resolve({ data: { slugs: window.MI_DEMO.filter(report, need, args) } }) : Promise.resolve(sb.rpc('mi_filter', args));
    ask.then((r) => {
      const pass = r && !r.error && r.data && Array.isArray(r.data.slugs) ? r.data.slugs : null;
      need.forEach((sl) => { have[sl] = pass ? pass.indexOf(sl) !== -1 : true; });          // if the server cannot answer, nothing is hidden
      waiting = false;
      if (current === report && JSON.stringify(readFilters()) === key) drawTable(lists[report]);
    }).catch(() => { need.forEach((sl) => { have[sl] = true; }); waiting = false; if (current === report) drawTable(lists[report]); });
  }
  function closeLegend() {
    const lg = document.getElementById('mi-legend'), b = document.getElementById('mi-fitbtn');
    if (lg) lg.hidden = true;
    if (b) b.setAttribute('aria-expanded', 'false');
  }
  function drawTabs() {
    const home = !current && !ik;
    const all = '<button type="button" role="tab" class="mi-tab' + (home ? ' on' : '') + '" aria-selected="' + (home ? 'true' : 'false') + '" data-r="">All investors</button>';
    const know = PKon() ? '<button type="button" role="tab" class="mi-tab' + (ik ? ' on' : '') + '" aria-selected="' + (ik ? 'true' : 'false') + '" data-r="' + IK + '">Investors I know</button>' : '';
    if (current) lastReport = current;
    // The card's message is written for the open startup; on "Investors I know" for the one last opened, or the only one.
    if (window.PYK) window.PYK.report = current || (ik ? (lastReport || (tabs.length === 1 ? tabs[0].report : null)) : null);
    try { document.dispatchEvent(new CustomEvent('pyk:tabs')); } catch (e) { /* ignore */ }
    tabsEl.innerHTML = all + tabs.map((t) => '<button type="button" role="tab" class="mi-tab' + (current === t.report ? ' on' : '') + '" aria-selected="' + (current === t.report ? 'true' : 'false') + '" data-r="' + esc(t.report) + '">' + esc(t.name) + '</button>').join('') + know;
  }
  // "Investors I know": the plain list. One line per firm, the firm on the left, then everyone the founder knows there.
  // Firms with the most people first. Pressing a name opens the same card as in the table (people-you-know.js).
  function knowRows() {
    const P = window.PYK, by = (P.data && P.data.by) || {}, names = (P.data && P.data.names) || {}, t = (qin ? qin.value.trim() : '').toLowerCase();
    const places = (P.data && P.data.places) || {};
    return Object.keys(by).map((slug) => Object.assign({ slug: slug, name: names[slug] || slug, list: by[slug] }, places[slug] || {}))
      .filter((f) => !t || f.name.toLowerCase().indexOf(t) !== -1 || f.list.some((p) => p.person.toLowerCase().indexOf(t) !== -1))
      .sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name));
  }
  function drawKnow() {
    const rows = knowRows();
    panel.classList.remove('mi-haspk');
    panel.innerHTML = '<div class="mi-ik"><div class="mi-ikr mi-ikh"><span class="mi-ikn">#</span><span class="mi-ikf">Investor</span><span class="mi-ikc">Based in</span><span class="mi-ikp">People you know</span></div>' + (rows.length ? rows.map((f, i) => '<div class="mi-ikr" data-slug="' + esc(f.slug) + '"><span class="mi-ikn">' + (i + 1) + '</span><a class="mi-ikf" href="' + href(f.slug) + '" target="_blank" rel="noopener">' + logo(f) + '<b>' + esc(f.name) + '</b><span class="mi-vh">, opens in a new tab</span></a>'
      + '<span class="mi-ikc">' + flag(f.country) + esc([f.city, f.state && f.country === 'US' ? f.state : ''].filter(Boolean).join(', ') || f.country || '') + '</span>'
      + '<span class="mi-ppl mi-ikp">' + f.list.map(window.PYK.lineHtml).join('') + '</span></div>').join('') : '<p class="hint mi-none">Nobody by that name.</p>') + '</div>';
    paintCount(rows.length);
  }
  // The table draws its first 50 rows; the rest are added 100 at a time as the founder scrolls (a long list drew 1,000 rows at
  // once, and again for every update). The count, the sorting, the search and the filters still work on the whole list.
  // A new tab, sort, search or filter starts again at 50; an update of the same view keeps what is already on the page.
  const FIRST = 50, STEP = 100;
  let limit = FIRST, viewKey = '', drawn = [], watchMore = null;
  function more() {
    if (!current || limit >= drawn.length) return;
    const from = limit, table = panel.querySelector('.mi-table');
    if (!table) return;
    limit = Math.min(drawn.length, limit + STEP);
    const last = table.lastElementChild;
    table.insertAdjacentHTML('beforeend', drawn.slice(from, limit).map((x, i) => rowHtml(x, from + i)).join(''));
    const added = []; for (let el = last ? last.nextElementSibling : table.firstElementChild; el; el = el.nextElementSibling) added.push(el);
    paintWants(added);
    watch();
  }
  function watch() {
    if (watchMore) { watchMore.disconnect(); watchMore = null; }
    const s = panel.querySelector('.mi-sent');
    if (!s) return;
    if (limit >= drawn.length) { s.remove(); return; }
    if (!window.IntersectionObserver) { limit = drawn.length - STEP; more(); return; }   // an old browser: everything at once, as before
    watchMore = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { rootMargin: '800px 0px' });
    watchMore.observe(s);
  }
  function drawTable(data) {
    const rows = view(current), fl = readFilters(), fOn = filtersOn(fl);
    const none = waiting && fOn ? 'Applying the filters' : fOn ? 'No firm on this list matches these filters.' : term ? 'No firm by that name.' : 'No investors on this list.';
    const key = [current, JSON.stringify(sorts[current] || null), term, JSON.stringify(fl), PKon() && window.PYK.first ? 1 : 0].join('|');
    if (key !== viewKey) { viewKey = key; limit = FIRST; }
    const openAt = openFirm[current] ? rows.findIndex((x) => x.f.slug === openFirm[current]) : -1;   // an open firm is always on the page
    if (openAt >= limit) limit = openAt + 1;
    drawn = rows;
    panel.classList.toggle('mi-haspk', PKon());
    panel.innerHTML = '<div class="mi-table">' + headHtml() + (rows.length ? rows.slice(0, limit).map(rowHtml).join('') : '<p class="hint mi-none">' + none + '</p>') + '</div>'
      + (rows.length > limit ? '<div class="mi-sent" aria-hidden="true"></div>' : '') + legendHtml();
    paintCount(rows.length);
    paintWants();
    watch();
    if (fOn) askFilters(current);
  }
  function show(report) {
    ik = report === IK && PKon();
    current = ik || report === IK ? null : (report || null);
    ['firms-list', 'firms-none', 'firms-sentinel', 'firms-more', 'firms-miss'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (current || ik) { if (el.dataset.miHid == null) { el.dataset.miHid = el.hidden ? '1' : '0'; } el.style.display = 'none'; }
      else { el.style.display = ''; delete el.dataset.miHid; }
    });
    panel.hidden = !(current || ik);
    drawTabs();
    if (qin) { if (qph == null) qph = qin.placeholder; qin.placeholder = ik ? 'Search an investor or a person' : qph; }
    if (ik) { drawKnow(); try { history.replaceState(null, '', '#iknow'); } catch (e) { /* ignore */ } return; }
    if (!current) { paintCount(null); if (!(report === IK || (/^#iknow/.test(location.hash || '') && !PKon()))) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ } } return; }
    try { history.replaceState(null, '', '#startup=' + encodeURIComponent(current)); } catch (e) { /* ignore */ }
    term = qin ? qin.value.trim() : '';
    if (lists[current]) { drawTable(lists[current]); loadAndRun(report); return; }
    panel.innerHTML = '<p class="hint">Loading your list</p>';
    Promise.all([load(current), loadSaves(report)]).then((got) => {
      const data = got[0];
      if (current !== report) return;
      if (data) lists[report] = data;
      if (data) { drawTable(data); loadAndRun(report); } else panel.innerHTML = '<p class="hint">We could not open this list. Try again in a moment.</p>';
    });
  }
  function loadAndRun(report) {
    loadWants(report).then((w) => {
      if (w) { delete w.__pending; wants[report] = w; if (current === report) wantsIn(report); }
      runMatch(report);
    });
  }
  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.mi-tab');
    if (b) show(b.getAttribute('data-r'));
  });
  // A header: sort by it, again to flip, once more to go back to the engine's order. Focus stays on the header.
  panel.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.mi-sort');
    if (!b || !current || !window.MiSave) return;
    const key = b.getAttribute('data-sort'), n = window.MiSave.nextSort(sorts[current], key);
    if (n) sorts[current] = n; else delete sorts[current];
    openFirm[current] = null;
    drawTable(lists[current]);
    const again = panel.querySelector('.mi-sort[data-sort="' + key + '"]');
    if (again) again.focus();
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#mi-fitbtn');
    if (!b) return;
    const lg = document.getElementById('mi-legend'), open = lg.hidden;
    lg.hidden = !open; b.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {                                    // directly under the Fit header: its left edge sits so the arrow points at the button
      const pr = panel.getBoundingClientRect(), br = b.getBoundingClientRect(), hr = b.closest('.mi-h').getBoundingClientRect();
      const left = Math.max(0, br.left - pr.left + br.width / 2 - 22);
      lg.style.left = left + 'px'; lg.style.top = (hr.bottom - pr.top + 8) + 'px';
      lg.style.setProperty('--mi-arrow', Math.max(8, br.left - pr.left + br.width / 2 - left - 6) + 'px');
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLegend(); });
  document.addEventListener('click', (e) => { if (!e.target.closest || !e.target.closest('.mi-panel')) closeLegend(); });

  // The founder's LinkedIn file arrived, was deleted, or "People I know first" changed: the open tab is drawn again.
  // The tab "Investors I know" exists only while there is someone to list, with or without a startup tab.
  document.addEventListener('pyk:change', () => {
    if (ik && !PKon()) { show(null); return; }
    if (PKon() || tabs.length) { tabsEl.hidden = false; drawTabs(); } else tabsEl.hidden = true;
    if (ik) drawKnow(); else if (current && lists[current]) drawTable(lists[current]);
    if (!current && !ik && PKon() && /^#iknow/.test(location.hash || '')) show(IK);
  });

  // ---- data
  let sb = null;
  function load(report) {
    if (demo && window.MI_DEMO) return Promise.resolve(window.MI_DEMO.lists[report] || null);
    return Promise.resolve(sb.rpc('mi_list', { p_report: report })).then((r) => (r && !r.error && r.data) ? r.data : null).catch(() => null);
  }
  function loadSaves(report) {
    if (demo && window.MI_DEMO) { const d = (window.MI_DEMO.saves || {})[report] || { saves: [], extra: [] }; saves[report] = d.saves.map((x) => ({ slug: x.slug, state: x.state })); extras[report] = d.extra.slice(); return Promise.resolve(); }
    if (!window.MiSave) return Promise.resolve();
    return Promise.resolve(sb.rpc('mi_saves', { p_report: report })).then((r) => {
      const d = r && !r.error && r.data;
      saves[report] = d && Array.isArray(d.saves) ? d.saves : []; extras[report] = d && Array.isArray(d.extra) ? d.extra : [];
    }).catch(() => { saves[report] = saves[report] || []; extras[report] = extras[report] || []; });
  }
  // Pressing the bookmark or the cross: the row moves at once, the server is told, and a refusal puts it back.
  let chain = Promise.resolve();
  function setSave(slug, act, btn) {
    const SV = window.MiSave, report = current, list = saves[report] || [], was = (list.filter((x) => x.slug === slug)[0] || {}).state || '';
    const now = SV.next(was, act);
    const x = view(report).filter((v) => v.f.slug === slug)[0];
    saves[report] = SV.apply(list, slug, now);
    if (x && !(lists[report].firms || []).some((f) => f.slug === slug)) {          // a firm outside the list: it joins when saved, leaves the list when not
      extras[report] = (extras[report] || []).filter((f) => f.slug !== slug);
      if (now === 'saved') extras[report].push(x.f);
    }
    drawTable(lists[report]);
    const again = panel.querySelector('.mi-row[data-slug="' + (window.CSS && CSS.escape ? CSS.escape(slug) : slug) + '"] ' + (act === 'saved' ? '.mi-bm' : '.mi-xx'));
    if (again && btn) again.focus();
    if (demo || !sb) return;
    chain = chain.then(() => Promise.resolve(sb.rpc('mi_save', { p_report: report, p_slug: slug, p_state: now })).then((r) => {
      if (r && !r.error && r.data && !r.data.error) return;
      saves[report] = SV.apply(saves[report] || [], slug, was || null);                 // the server said no: back to how it was
      if (current === report) drawTable(lists[report]);
    }).catch(() => { saves[report] = SV.apply(saves[report] || [], slug, was || null); if (current === report) drawTable(lists[report]); }));
  }
  panel.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.mi-bm, .mi-xx');
    if (!b || !window.MiSave || !current) return;
    const row = b.closest('.mi-row'), slug = row && row.getAttribute('data-slug');
    if (slug) setSave(slug, b.getAttribute('data-act'), b);
  });
  // Search on a startup tab: the rows of the tab at once, and the firms outside it from one call (mi_find) after a short pause.
  let ft = 0;
  if (qin) qin.addEventListener('input', () => {
    if (ik) { drawKnow(); return; }
    if (!current) return;
    term = qin.value.trim();
    drawTable(lists[current]);
    clearTimeout(ft);
    const SV = window.MiSave, key = SV ? SV.fold(term) : '', report = current;
    if (!SV || key.length < 2 || (found[report] || {})[key]) return;
    const mine = ++seq;
    ft = setTimeout(() => {
      const ask = demo && window.MI_DEMO ? Promise.resolve({ data: { firms: (window.MI_DEMO.find || (() => []))(term) } }) : Promise.resolve(sb.rpc('mi_find', { p_report: report, p_q: term }));
      ask.then((r) => {
        found[report] = found[report] || {};
        found[report][key] = r && !r.error && r.data && Array.isArray(r.data.firms) ? r.data.firms : [];
        if (current === report && mine === seq) drawTable(lists[report]);
      }).catch(() => {});
    }, demo ? 0 : 250);
  });
  // A filter changed on the page (a tag added or removed, or "Clear all"): the tab follows.
  const chipsEl = document.getElementById('firms-chips');
  if (chipsEl && window.MutationObserver) {
    let last = JSON.stringify(readFilters());
    new MutationObserver(() => {
      const now = JSON.stringify(readFilters());
      if (now === last) return;
      last = now;
      if (current && lists[current]) drawTable(lists[current]);
    }).observe(chipsEl, { childList: true, subtree: true });
  }
  // The live "Clear all" empties the search box without an input event: the tab's search follows it.
  const clr = document.getElementById('firms-clear');
  if (clr) clr.addEventListener('click', () => setTimeout(() => { if (current) { term = ''; drawTable(lists[current]); } }, 0));
  function start(t) {
    tabs = Array.isArray(t) ? t.filter((x) => x && x.report && x.name) : [];
    if (!tabs.length) return;                      // no paid research: the page stays as it is
    tabsEl.hidden = false;
    const m = /^#startup=([^&]+)/.exec(location.hash || '');
    const want = q.get('startup') || (m && decodeURIComponent(m[1]));
    const firm = q.get('firm') || ((/[&]firm=([^&]+)/.exec(location.hash || '') || [])[1] || '');
    if (want && firm) openFirm[want] = decodeURIComponent(firm);   // from a report's "+N more": that firm's row opens
    show(want && tabs.some((x) => x.report === want) ? want : null);
  }
  // Step 4's own files (the order, the search, the buttons, their styles). If they do not load, the table is step 3's: no Save column.
  const ver = (document.querySelector('script[src*="my-investors.js"]') || { src: '' }).src.split('v=')[1] || '';
  const loadJs = (src) => new Promise((ok) => { const e = document.createElement('script'); e.src = src; e.onload = () => ok(true); e.onerror = () => ok(false); document.head.appendChild(e); });
  const saveCss = document.createElement('link'); saveCss.rel = 'stylesheet'; saveCss.href = ROOT + 'my-investors-save.css?v=' + ver; document.head.appendChild(saveCss);
  const saveJs = loadJs(ROOT + 'my-investors-save.js?v=' + ver);
  if (demo) {
    saveJs.then(() => loadJs(ROOT + 'my-investors-demo.js')).then(() => { if (window.MI_DEMO) { FLOGOS = new Set(window.MI_DEMO.logos || []); start(window.MI_DEMO.tabs); } });   // the demo file exists only in preview builds; a 404 here changes nothing
    return;
  }
  if (!(C.url && C.key && window.supabase)) return;
  sb = window.supabase.createClient(C.url, C.key);
  Promise.resolve(sb.auth.getSession()).then((r) => {
    if (!(r && r.data && r.data.session)) return null;
    return Promise.all([sb.rpc('mi_tabs'), saveJs]).then((a) => a[0]);
  }).then((r) => { if (r && !r.error) start(r.data); }).catch(() => {});
})();
