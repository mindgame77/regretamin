/* My investors, step 5: the report's firms section as the list (first 6 rows of mi_list, same lights, logos, signals and
   "They want / You have" as the Investors page tab). Frame: MI3-report-firms-list. Rules: claude/my-investors-rules.md.
   Its own file: launch/js/ready-report.js and launch/js/ready.js are not changed. This file waits for the report to be drawn,
   asks mi_list(report), and only if the answer is a list (owner + paid research) puts the section into #firms.
   Without the paid research nothing here changes the report.
   Rows do not open. "+N more" and "See all" leave the report for /investors/ with the startup's tab selected. */
(function (root) {
  'use strict';
  const SHOWN = 6;
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const LABEL = { gold: 'Recent deal like yours, active, new fund', green: 'Recent deal like yours, active', blue: 'A deal like yours, but older or less active', q: 'Says it invests in companies like yours, no deal on record', red: 'Backs a competitor' };
  const dot = (k) => (k === 'q' ? '<span class="rm-dot rm-q" aria-hidden="true">?</span>' : '<span class="rm-dot rm-' + k + '" aria-hidden="true"></span>');
  const fitCell = (f) => (f.light && LABEL[f.light] ? '<span class="rm-fit"><span role="img" aria-label="' + esc(LABEL[f.light]) + '" title="' + esc(LABEL[f.light]) + '">' + dot(f.light) + '</span></span>' : '<span class="rm-fit"></span>');
  const flag = (cc) => { cc = String(cc || '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(cc) ? '<span class="rm-flag" aria-hidden="true">' + String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65, 0x1F1E6 + cc.charCodeAt(1) - 65) + '</span>' : ''; };
  const initials = (f) => String(f.name || '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  // Same signal list and tips as the Investors page tab (launch/js/my-investors.js), with the firm's own numbers.
  const SIGNALS = [
    ['up', '🚀', 'Speeding up', 'At least 10 more deals in the last 12 months than in the 12 months before.'],
    ['down', '📉', 'Slowing down', 'At least 10 fewer deals in the last 12 months than in the 12 months before.'],
    ['top', '💯', 'Top 100', 'On the Regretamin Top Firms list for the year.'],
    ['chain', '🔗', 'Top firms follow it', 'Five or more top-100 firms invested after it, at least twice each.'],
    ['lead', '🏆', 'Leads rounds', 'Led at least half of its deals in the last 12 months (10 deals or more).'],
    ['spec', '🎯', 'Specialist', 'More than half of its deals are in one sector.'],
    ['fund', '💰', 'Fresh fund', 'Closed a new fund in the last 12 months.']
  ];
  function signals(f) {
    const have = Array.isArray(f.signals) ? f.signals : [];
    return SIGNALS.filter((g) => have.indexOf(g[0]) !== -1).map((g) => {
      let tip = g[2] + '. ' + g[3];
      if ((g[0] === 'up' || g[0] === 'down') && f.deals_now != null) tip = g[2] + ': ' + f.deals_now + ' deals in the last 12 months, ' + f.deals_prev + ' in the 12 before.';
      if (g[0] === 'lead' && f.deals_now != null) tip = g[2] + ': led ' + f.led_now + ' of its ' + f.deals_now + ' deals in the last 12 months.';
      return '<span class="fsigw" role="img" aria-label="' + esc(g[2]) + '" title="' + esc(tip) + '">' + (g[1] ? '<span class="fsig" aria-hidden="true">' + g[1] + '</span>' : '<span class="fsig f100" aria-hidden="true">100</span>') + '</span>';
    }).join('');
  }
  function activity(f, rule) {
    const a = rule && f.activity ? rule.fromText(f.activity) : null;
    return '<span class="rm-act"><span class="frow rm-fr"><span class="fact">' + (a ? '<span class="alab ' + a.cls + '">' + esc(a.text) + '</span>' : '') + signals(f) + '</span></span></span>';
  }
  const matched = (lines) => (lines || []).filter((l) => Array.isArray(l.have) && l.have.length);
  const quoted = (l) => (l.quote ? '“' + l.quote + '”' : l.summary);
  const safe = (u) => (/^https?:\/\//i.test(String(u || '')) ? u : '');
  // The Investors page, with this startup's tab selected (and the row open for "+N more").
  function link(base, report, slug) {
    const p = []; if (base.demo) p.push('mi-demo=1');
    p.push('startup=' + encodeURIComponent(report)); if (slug) p.push('firm=' + encodeURIComponent(slug));
    return '/investors/?' + p.join('&');
  }
  // The want cell: the first statement (the quote if it fits on the one line, else the summary), then its "have", then "+N more ↗".
  function wantHtml(lines, fits, base, report, slug) {
    if (!lines || !lines.length) return '';
    const hit = matched(lines), top = hit.length ? hit[0] : lines[0];
    const text = top.quote && fits(quoted(top)) ? quoted(top) : top.summary;
    const more = hit.length - 1;
    const src = safe(top.src);
    return '<span class="rm-wl"><span class="rm-lab">WANT</span> <span class="rm-wt">' + esc(text) + '</span>'
      + (hit.length ? ' <span class="rm-lab rm-lab-y">HAVE</span> <b class="rm-ht">' + esc(hit[0].have[0]) + '</b>' : '') + '</span>'
      + (more > 0 ? '<a class="rm-more" href="' + esc(link(base, report, slug)) + '">+' + more + ' more ↗</a>'
        : src ? '<a class="rm-src" href="' + esc(src) + '" target="_blank" rel="noopener nofollow" title="Source: ' + esc(top.type || 'source') + '">Source ↗</a>' : '');
  }
  const HEAD = [['#', 'rm-n'], ['Investor', ''], ['Fit', 'rm-fitc'], ['They want / You have', ''], ['Activity', '']];
  // The whole section. d = mi_list(report); wants = { slug: [line] }; o = { report, logos:Set, fits(text), rule, base:{demo}, total }
  function sectionHtml(d, wants, o) {
    const all = (d && Array.isArray(d.firms)) ? d.firms : [], rows = all.slice(0, SHOWN), left = all.length - rows.length;
    if (!rows.length) return '';
    const logo = (f) => (o.logos && o.logos.has(f.slug)
      ? '<img class="rm-logo" src="' + o.logoBase + 'f-' + encodeURIComponent(f.slug) + '.png" alt="" width="28" height="28" loading="lazy" data-ini="' + esc(initials(f)) + '">'
      : '<span class="rm-logo rm-logo-i" aria-hidden="true">' + esc(initials(f)) + '</span>');
    const place = (f) => [f.city, f.state && f.country === 'US' ? f.state : ''].filter(Boolean).join(', ') || f.country || '';
    const head = '<div class="rm-row rm-h" role="row">' + HEAD.map((h) => '<span class="' + h[1] + '" role="columnheader">' + esc(h[0]) + '</span>').join('') + '</div>';
    const body = rows.map((f, i) => '<div class="rm-row' + (f.light === 'red' ? ' rm-red-row' : '') + '" role="row" data-slug="' + esc(f.slug) + '">'
      + '<span class="rm-n">' + (i + 1) + '</span>'
      + '<span class="rm-inv">' + logo(f) + '<span class="rm-nm"><a href="/vc/' + encodeURIComponent(f.slug) + '/" target="_blank" rel="noopener"><b>' + esc(f.name) + '</b></a><span class="rm-city">' + flag(f.country) + esc(place(f)) + '</span></span></span>'
      + fitCell(f)
      + '<span class="rm-want" data-for="' + esc(f.slug) + '">' + wantHtml((wants || {})[f.slug], o.fits, o.base, o.report, f.slug) + '</span>'
      + activity(f, o.rule) + '</div>').join('');
    const foot = left > 0 ? '<div class="rm-foot"><span class="rm-more-t">See ' + left + ' more firm' + (left === 1 ? '' : 's') + '</span><a class="rm-all" href="' + esc(link(o.base, o.report)) + '">See all<span aria-hidden="true"> ↗</span></a></div>' : '';
    return '<div class="rm-wrap" data-mi-report="' + esc(o.report) + '"><div class="rm-table" role="table" aria-label="Firms that fit">' + head + body + foot + '</div></div>';
  }
  const api = { sectionHtml, wantHtml, link, SHOWN };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.MiReportFirms = api;

  // ---- page part: browser only
  const q = new URLSearchParams(location.search);
  // Live since 1 Dec 2026. Same switch as the Investors page: true takes the section back to private (?mi=1 only). Read once, now: the report page rewrites its own address later.
  const MI_PRIVATE_SWITCH = false;
  if (MI_PRIVATE_SWITCH && q.get('mi') !== '1') return;   // nothing below runs: no stylesheet, no request, no change to the page
  const ROOT = root.REGRET_ROOT || '', C = root.REGRET || {}, demo = q.get('mi-demo') === '1';
  const reportAt = q.get('report') || '';
  // The report's id: in the address at load, or put there by the report page once the report is drawn (after an upload, after the research).
  const reportNow = () => reportAt || new URLSearchParams(root.location.search).get('report') || '';
  const ver = (document.querySelector('script[src*="my-investors-report.js"]') || { src: '' }).src.split('v=')[1] || '';
  const loadJs = (src) => new Promise((ok) => { const e = document.createElement('script'); e.src = src; e.onload = () => ok(true); e.onerror = () => ok(false); document.head.appendChild(e); });
  let sb = null, logos = new Set(), meter = null, busy = false;
  const fitsIn = (cell) => (text) => {
    if (!meter) { meter = document.createElement('span'); meter.className = 'rm-meter'; meter.setAttribute('aria-hidden', 'true'); document.body.appendChild(meter); }
    meter.textContent = text;
    return meter.getBoundingClientRect().width <= Math.max(60, cell - 190);   // room for the labels, the have and "+N more"
  };
  function loadLogos() {
    if (demo && root.MI_DEMO) return Promise.resolve(new Set(root.MI_DEMO.logos || []));
    return new Promise((ok) => {
      const x = new XMLHttpRequest(); x.open('GET', ROOT + 'assets/logos/firms.json' + ((C && C.flv) ? '?v=' + C.flv : ''));
      x.onload = () => { try { ok(new Set(JSON.parse(x.responseText))); } catch (e) { ok(new Set()); } }; x.onerror = () => ok(new Set()); x.send();
    });
  }
  async function build(sec) {
    let report = reportNow(), d = null, wants = {};
    if (demo && root.MI_DEMO) { report = report || Object.keys(root.MI_DEMO.lists)[0]; d = root.MI_DEMO.lists[report]; }
    else {
      if (!sb || !report) return;
      const r = await Promise.resolve(sb.rpc('mi_list', { p_report: report })).catch(() => null);   // owner-only and paid-research only: anything else is not a list
      d = r && !r.error && r.data ? r.data : null;
    }
    if (!d || !Array.isArray(d.firms) || !d.firms.length) return;                  // no research: the locked presentation stays as it is
    if (!sec.isConnected || sec.querySelector('.rm-wrap')) return;
    const slugs = d.firms.slice(0, SHOWN).map((f) => f.slug);
    if (demo && root.MI_DEMO) wants = (root.MI_DEMO.wants || {})[report] || {};
    else {
      const w = await Promise.resolve(sb.rpc('mi_lines', { p_report: report, p_slugs: slugs })).catch(() => null);
      if (w && !w.error && w.data) (w.data.firms || []).forEach((f) => { wants[f.slug] = f.lines || []; });
    }
    logos = await loadLogos();
    if (!sec.isConnected || sec.querySelector('.rm-wrap')) return;
    const holder = document.createElement('div'); holder.className = 'rm-holder';
    const base = { demo }, opts = { report, logos, logoBase: ROOT + 'assets/logos/', rule: root.RegretActivity, base, fits: () => false };
    holder.innerHTML = sectionHtml(d, {}, opts);
    sec.insertBefore(holder, sec.firstChild); sec.classList.add('rm-on');
    const paint = () => {                                                            // the quote is shown when it fits on its own line
      holder.querySelectorAll('.rm-want').forEach((cell) => { const slug = cell.getAttribute('data-for'); cell.innerHTML = wantHtml(wants[slug], fitsIn(cell.clientWidth), base, report, slug); });
    };
    paint(); let rz = null; root.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(paint, 150); });
    holder.addEventListener('error', (e) => { const im = e.target; if (im && im.tagName === 'IMG' && im.classList.contains('rm-logo')) im.outerHTML = '<span class="rm-logo rm-logo-i" aria-hidden="true">' + esc(im.getAttribute('data-ini') || '') + '</span>'; }, true);
  }
  function look() {
    const sec = document.getElementById('firms');
    if (!sec || sec.getAttribute('data-mi') || busy || sec.querySelector('.rr-lockc')) return;   // a locked section is the report without the research
    if (!demo && !reportNow()) return;                                                            // no id in the address yet: look again at the next change of the page
    sec.setAttribute('data-mi', '1'); busy = true; build(sec).catch(() => {}).then(() => { busy = false; });
  }
  const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = ROOT + 'my-investors-report.css?v=' + ver; document.head.appendChild(sheet);
  const start = () => {
    if (!demo && !(C.url && C.key && root.supabase)) return;
    if (!demo) sb = root.supabase.createClient(C.url, C.key);
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
    look();
  };
  if (demo) loadJs(ROOT + 'my-investors-demo.js').then(start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
