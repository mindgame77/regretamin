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
  // PRIVATE TEST SWITCH, until launch: the startup tabs exist only when the address has ?mi=1. One constant; remove it (the next line and the line after) at launch.
  const MI_PRIVATE_SWITCH = true;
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
  function rowHtml(x, i) {
    const f = x.f, SV = window.MiSave;
    const place = [f.city, f.state && f.country === 'US' ? f.state : ''].filter(Boolean).join(', ') || f.country || '';
    // a div, not a link: the question mark inside is a link of its own and links cannot nest
    return '<div class="mi-row' + (x.state ? ' mi-is-' + x.state : '') + (x.found ? ' mi-found' : '') + '" data-slug="' + esc(f.slug) + '">'
      + '<span class="mi-n">' + (i + 1) + '</span>'
      + '<a class="fnm" href="' + href(f.slug) + '">' + logo(f) + '<b>' + esc(f.name) + '</b></a>'
      + fitCell(f)
      + '<span class="fcity">' + flag(f.country) + esc(place) + '</span>'
      + '<span class="mi-c">' + num(f.stage2) + '</span><span class="mi-c">' + num(f.stage5) + '</span><span class="mi-c">' + num(f.sector5) + '</span><span class="mi-c">' + num(f.geo5) + '</span>'
      + '<span class="mi-want"></span>'
      + activity(f)
      + (SV ? SV.cell(x.state, f.name) : '')
      + '</div>';
  }
  // [label, cell class, sort key]; no key = not sortable (the number, Fit and Save)
  const HEAD = [['#', 'mi-n', ''], ['Investor', '', 'name'], ['Fit', 'mi-fit', ''], ['Based in', '', 'place'], ['Stage 2y', 'mi-c', 'stage2'], ['Stage 5y', 'mi-c', 'stage5'], ['Sector 5y', 'mi-c', 'sector5'], ['Geo 5y', 'mi-c', 'geo5'], ['They want / You have', 'mi-want', 'want'], ['Activity', 'fact', 'activity']];
  const sorts = {};                                   // report -> { key, asc } or nothing: the engine's order
  function headHtml() {
    const SV = window.MiSave, cur = sorts[current];
    return '<div class="mi-row mi-h">' + HEAD.map((h) => {
      if (h[0] === 'Fit') return '<span class="mi-fit"><button type="button" class="mi-fitbtn" id="mi-fitbtn" aria-expanded="false" aria-haspopup="dialog" aria-controls="mi-legend">Fit</button></span>';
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
  const quoted = (l) => l.quote ? '“' + l.quote + '”' : l.summary;
  let meter = null;                                   // hidden span: how wide a quote is in the cell's own font
  function fits(text, room) {
    if (!meter) { meter = document.createElement('span'); meter.className = 'mi-meter'; meter.setAttribute('aria-hidden', 'true'); document.body.appendChild(meter); }
    meter.textContent = text;
    return meter.getBoundingClientRect().width <= room;
  }
  function wantCellHtml(lines, room) {
    if (!lines || !lines.length) return '';
    const pairs = pairsOf(lines), top = pairs.length ? pairs[0].line : lines[0];
    const text = top.quote && fits(quoted(top), room) ? quoted(top) : top.summary;
    const more = pairs.length - 1;
    return '<span class="mi-wl"><span class="mi-lab">WANT</span><span class="mi-wt">' + esc(text) + '</span>'
      + (pairs.length ? '<span class="mi-lab mi-lab-y">HAVE</span><b class="mi-ht">' + esc(pairs[0].have) + '</b>' : '') + '</span>'
      + (more > 0 ? '<button type="button" class="mi-more" aria-expanded="false">+' + more + ' more</button>' : '');
  }
  function openHtml(slug, name, lines) {
    return '<div class="mi-open" role="region" aria-label="All matches for ' + esc(name) + '" data-for="' + esc(slug) + '">' + pairsOf(lines).map((p) => {
      const l = p.line, meta = [l.who, l.year].filter(Boolean).join(' · ');
      return '<div class="mi-orow"><span class="mi-ol">They want</span><span class="mi-oq">' + esc(l.quote ? '“' + l.quote + '”' : l.summary) + '</span>'
        + (meta ? '<span class="mi-om">' + esc(meta) + '</span>' : '')
        + (l.src && /^https?:\/\//i.test(l.src) ? '<a class="mi-os" href="' + esc(l.src) + '" target="_blank" rel="noopener">' + esc((l.type || 'Source') + ' ↗') + '</a>' : '')
        + '<span class="mi-oa" aria-hidden="true">→</span><span class="mi-ol">you have</span><span class="mi-oh">' + esc(p.have) + '</span></div>';
    }).join('') + '</div>';
  }
  function paintWants() {
    if (!current) return;
    const w = wants[current] || {};
    panel.querySelectorAll('.mi-table > .mi-row[data-slug]').forEach((row) => {
      const cell = row.querySelector('.mi-want'), slug = row.getAttribute('data-slug');
      if (!cell) return;
      const room = Math.max(60, (cell.clientWidth - 28) * 0.5);        // a quote is shown when it fits in half the cell; the other half is for "You have"
      cell.innerHTML = wantCellHtml(w[slug], room);
      const next = row.nextElementSibling, isOpen = openFirm[current] === slug && pairsOf(w[slug]).length > 1;
      if (next && next.classList.contains('mi-open')) next.remove();
      const btn = cell.querySelector('.mi-more');
      if (btn && isOpen) {
        btn.setAttribute('aria-expanded', 'true'); btn.textContent = btn.textContent + ' ▴';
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
      for (let i = 0, busy = 0; i < 80 && current === report; i++) {
        const ss = await sb.auth.getSession(), tok = ss && ss.data && ss.data.session && ss.data.session.access_token;
        if (!tok) break;
        const r = await fetch('/api/mi-match', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ report: report, extra: (extras[report] || []).map((f) => f.slug) }) }).catch(() => null);
        const j = r && r.ok ? await r.json().catch(() => null) : null;
        if (!j || j.error) break;
        if (j.busy) { if (++busy > 10) break; await new Promise((ok) => setTimeout(ok, 3000)); continue; }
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

  // ---- DOM: the tabs and the table live between the filters and the live list.
  const tabsEl = document.createElement('div');
  tabsEl.className = 'mi-tabs'; tabsEl.setAttribute('role', 'tablist'); tabsEl.setAttribute('aria-label', 'Investors'); tabsEl.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'mi-panel'; panel.hidden = true;
  wrap.insertBefore(tabsEl, list);
  wrap.insertBefore(panel, list);
  panel.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.mi-more');
    if (!b) return;
    const row = b.closest('.mi-row'), slug = row && row.getAttribute('data-slug');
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
  let term = '', seq = 0;
  function view(report) {
    const data = lists[report], SV = window.MiSave, firms = (data && Array.isArray(data.firms)) ? data.firms : [];
    if (!SV) return firms.map((f) => ({ f: f, state: '' }));
    const ord = SV.order(firms, extras[report] || [], saves[report] || []);
    const rows = term ? SV.search(term, ord, (found[report] || {})[SV.fold(term)] || [], saves[report] || []) : ord;
    return SV.sortRows(rows, sorts[report], {
      activity: (f) => { const r = window.RegretActivity, a = r && f.activity ? r.fromText(f.activity) : null; return a ? a.rank : null; },
      want: (f) => pairsOf((wants[report] || {})[f.slug]).length
    });
  }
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
    const rows = view(current);
    panel.innerHTML = '<div class="mi-table">' + headHtml() + (rows.length ? rows.map(rowHtml).join('') : '<p class="hint mi-none">' + (term ? 'No firm by that name.' : 'No investors on this list.') + '</p>') + '</div>' + legendHtml();
    paintCount(rows.length);
    paintWants();
  }
  function show(report) {
    current = report || null;
    ['firms-list', 'firms-none', 'firms-sentinel', 'firms-more', 'firms-miss'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (current) { if (el.dataset.miHid == null) { el.dataset.miHid = el.hidden ? '1' : '0'; } el.style.display = 'none'; }
      else { el.style.display = ''; delete el.dataset.miHid; }
    });
    panel.hidden = !current;
    drawTabs();
    if (!current) { paintCount(null); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ } return; }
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
    saveJs.then(() => loadJs(ROOT + 'my-investors-demo.js')).then(() => { if (window.MI_DEMO) start(window.MI_DEMO.tabs); });   // the demo file exists only in preview builds; a 404 here changes nothing
    return;
  }
  if (!(C.url && C.key && window.supabase)) return;
  sb = window.supabase.createClient(C.url, C.key);
  Promise.resolve(sb.auth.getSession()).then((r) => {
    if (!(r && r.data && r.data.session)) return null;
    return Promise.all([sb.rpc('mi_tabs'), saveJs]).then((a) => a[0]);
  }).then((r) => { if (r && !r.error) start(r.data); }).catch(() => {});
})();
