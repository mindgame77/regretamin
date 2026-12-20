/* The new home page's screens (onboarding step 3, board 1): the deck box, sign in, sign up, extra information, reading. Plain functions that
   return HTML text, plus the small checks on a file and on a link. No page state, no network: rn-home-page.js does the work. The header and
   the footer are the shared ones (rn-parts.js); this file draws neither. Words come from rn-home.json. */
(function (root) {
  const RN = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./rn-parts.js') : root.RN;
  const { esc, fill, button } = RN;
  const MAX = 20 * 1024 * 1024, WORDS = 1000;
  const num = (n) => Number(n).toLocaleString('en-US');
  const real = (n) => Number.isFinite(n) && n >= 0;                       // a number is shown only when it was read; never a stand-in

  // ---- the checks (the same rules on the page and in tests) -----------------------------------------------------------------
  // A file: a PDF (by its name or its type), not empty, at most 20 MB. The first bytes are checked by the page when the file is read.
  function checkFile(f) {
    if (!f) return 'err_not_pdf';
    const name = String(f.name || ''), type = String(f.type || '');
    if (!(type === 'application/pdf' || (!type && /\.pdf$/i.test(name)) || (/\.pdf$/i.test(name) && /^(application\/octet-stream|)$/.test(type)))) return 'err_not_pdf';
    if (!(f.size > 0)) return 'err_empty';
    if (f.size > MAX) return 'err_too_large';
    return null;
  }
  const isPdfBytes = (bytes) => bytes && bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
  // A link: https only, a host name (no address numbers, no local names), no sign-in inside the address. Whether it really leads to a PDF
  // is decided by the server after sign-in (functions/api/report-link.js); this only turns away what can never work.
  function checkLink(raw) {
    const t = String(raw || '').trim();
    if (!t) return { error: 'err_link' };
    if (/^http:\/\//i.test(t)) return { error: 'err_link_https' };
    let u = null;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t); } catch (e) { return { error: 'err_link' }; }
    if (u.protocol !== 'https:') return { error: /^https?:$/.test(u.protocol) ? 'err_link_https' : 'err_link' };
    if (u.username || u.password) return { error: 'err_link' };
    const h = u.hostname.toLowerCase();
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) || /^\d+(\.\d+){3}$/.test(h) || /(^|\.)(localhost|local|internal|lan|home|corp)$/.test(h)) return { error: 'err_link' };
    return { url: u.toString() };
  }
  const words = (s) => (String(s || '').trim().match(/\S+/g) || []).length;

  // ---- parts ----------------------------------------------------------------------------------------------------------------
  const G = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  const UP = (n) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5M7 10l5-5 5 5M5 19h14"/></svg>`;
  const LINK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>';
  const PEOPLE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17.5" cy="9" r="2.4"/><path d="M16.5 14.2c2.6.3 4.5 2.5 4.5 5.3"/></svg>';
  const TRI = '<svg class="rh-tri" width="9" height="8" viewBox="0 0 9 8" aria-hidden="true"><path d="M4.5 0L9 8H0z" fill="currentColor"/></svg>';
  const ARROW = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 11L11 3M5 3h6v6" fill="none" stroke="#10201C" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const DOTS = (stroke, vb) => `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true" class="rh-dots"><use href="/assets/home/dots.svg#d" stroke="${stroke}"/></svg>`;

  // The four tiles: the dots crop and the little drawing are the board's own.
  const TILES = {
    deals: { vb: '80 150 520 260', art: '<path d="M60 170 Q140 40 240 110" fill="none" stroke="#F0861E" stroke-width="3" stroke-linecap="round"/><path d="M240 110 Q300 60 330 120" fill="none" stroke="#F0861E" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="170" r="7" fill="#F0861E"/><circle cx="240" cy="110" r="7" fill="#F0861E"/><circle cx="330" cy="120" r="7" fill="#F0861E"/>' },
    firms: { vb: '430 120 520 260', art: '<polyline points="30,170 90,150 150,158 210,100 270,112 330,60" fill="none" stroke="#0A6B43" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="330" cy="60" r="7" fill="#0A6B43"/>' },
    startups: { vb: '120 190 480 250', art: '<circle cx="90" cy="110" r="22" fill="#F0861E" fill-opacity=".9"/><circle cx="170" cy="150" r="14" fill="#F0861E" fill-opacity=".9"/><circle cx="250" cy="90" r="9" fill="#F0861E" fill-opacity=".9"/><circle cx="300" cy="140" r="16" fill="#F0861E" fill-opacity=".9"/>' },
    cases: { vb: '560 160 520 260', art: '<path d="M50 150 L140 100 L230 130 L330 70" fill="none" stroke="#10201C" stroke-width="2.5" stroke-dasharray="2 8" stroke-linecap="round"/><circle cx="50" cy="150" r="7" fill="#5B93F0"/><circle cx="140" cy="100" r="7" fill="#5B93F0"/><circle cx="230" cy="130" r="7" fill="#5B93F0"/><circle cx="330" cy="70" r="7" fill="#3DDC84"/>' },
  };
  // Where each tile goes (founder, 3 Dec): Deals -> the Money flow map, VC firms -> Top 100, Startups -> Founders, Legal cases -> the general map
  // (its opening view, Trends). The map lives at /map/ since the switch-on.
  const MAPS = { deals: '/map/?view=flow', firms: '/map/?view=top&chart=active', startups: '/map/?view=founders', cases: '/map/?view=hot' };   // 'hot' is the Trends view
  const EXAMPLE = '/report-new/?report=example';
  const GET = [['get-summary', 320, 'rh-g1'], ['get-firms', 350, 'rh-g2'], ['get-deck', 230, 'rh-g3']];
  function tiles(stats) {
    return ['deals', 'firms', 'startups', 'cases'].map((k) => {
      const s = stats[k], t = TILES[k];
      return `<a class="rh-tile" href="${MAPS[k]}"><div class="rh-art">${DOTS('#C9D4D0', t.vb)}<svg viewBox="0 0 380 200" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">${t.art}</svg></div>`
        + (real(s.n) ? `<div class="rh-num"><b>${num(s.n)}</b>${real(s.d) ? `<span>${TRI} +${num(s.d)}</span>` : ''}</div>` : '') + `<div class="rh-lab"><span>${esc(s.label)}</span>${ARROW}</div></a>`;
    }).join('');
  }

  // ---- the screens ----------------------------------------------------------------------------------------------------------
  // The box. o: { tab: 'pdf' | 'li', file: {name,size} | null, li: {name, count} | null, error }
  // 'li' is the LinkedIn connections tab (founder, 19 Dec: it takes the place of "Paste a link"). The file is read in the browser;
  // the page shows how many connections it holds. On a phone the tab shows one line instead: that part works on a computer.
  function home(W, stats, o) {
    o = o || {}; const tab = o.tab === 'li' ? 'li' : 'pdf';
    const seg = (id, on, icon, label) => `<button type="button" class="rh-seg${on ? ' on' : ''}" role="tab" aria-selected="${on}" data-tab="${id}">${icon}<span>${esc(label)}</span></button>`;
    const body = tab === 'pdf'
      ? `<div class="rh-drop${o.file ? ' has' : ''}" id="rh-drop" tabindex="0">${UP(26)}`
        + (o.file ? `<div class="rh-dt">${esc(o.file.name)}</div><div class="rh-ds">${esc(W.drop_chosen)} · ${(o.file.size / 1048576).toFixed(1)} MB. <button type="button" class="rh-u" id="rh-pick">${esc(W.drop_change)}</button></div>`
          : `<div class="rh-dt">${esc(W.drop_title)}</div><div class="rh-ds">${esc(W.drop_sub)} <button type="button" class="rh-u" id="rh-pick">${esc(W.drop_choose)}</button></div>`)
        + `<input type="file" id="rh-file" accept="application/pdf,.pdf" hidden></div>`
      : `<div class="rh-drop${o.li ? ' has' : ''}" id="rh-drop" tabindex="0">${UP(26)}`
        + (o.li ? `<div class="rh-dt">${esc(o.li.name)}</div><div class="rh-ds">${esc(fill(W.li_found, { n: num(o.li.count) }))} <button type="button" class="rh-u" id="rh-pick">${esc(W.li_change)}</button></div>`
          : `<div class="rh-dt">${esc(W.li_title)}</div><div class="rh-ds">${esc(W.li_sub)} <button type="button" class="rh-u" id="rh-how">${esc(W.li_how)}</button></div>`)
        + `<input type="file" id="rh-file" accept=".zip,.csv,application/zip,text/csv" hidden></div><p class="rh-lim">${esc(W.li_phone)}</p>`;
    return `<section class="rh-hero" aria-label="${esc(W.title_1)}"><div class="rh-bg">${DOTS('#E6ECE9', '0 0 1200 620')}</div><div class="rh-hin">`
      + `<h1 class="rh-h1">${esc(W.title_1)}<br><span>${esc(W.title_2)}</span></h1>`
      + (o.closed
        // The report is switched off (/api/report-status): the box takes nothing, so nothing is started that would fail. The map stays.
        ? `<div class="rh-card rh-off" id="rh-off" role="status"><div class="rh-dt">${esc(W.off_title)}</div><div class="rh-ds">${esc(W.off_sub)}</div><div class="rh-go">${button(W.off_map, { kind: 'dark', href: '/map/' })}</div></div>`
        : `<div class="rh-card${tab === 'li' ? ' rh-li' : ''}"><div class="rh-segs" role="tablist">${seg('pdf', tab === 'pdf', UP(18), W.tab_pdf)}${seg('li', tab === 'li', PEOPLE, W.tab_li)}</div>${body}`
        + `<p class="rh-err" id="rh-err" role="alert"${o.error ? '' : ' hidden'}>${o.error ? esc(W[o.error] || o.error) : ''}</p>`
        + `<div class="rh-go">${button(tab === 'li' ? W.li_check : W.check, { kind: 'orange', id: 'rh-check' })}</div></div>`)
      + `<figure class="rh-quote">${o.photo ? `<img src="${esc(o.photo)}" alt="${esc(W.quote_by)}" width="56" height="56">` : `<span class="rh-ph" aria-hidden="true">${esc(String(W.quote_by || '').trim().slice(0, 1))}</span>`}<div><blockquote>“${esc(W.quote)}”</blockquote><figcaption>— ${esc(W.quote_by)}</figcaption></div></figure>`
      + `</div></section>`
      // "What you get" (founder, 4 Dec; Designer's board "Example report block"): three tiles with the Designer's own pictures of report parts
      // (invented firms), and one button that opens the example report: a famous, long-published deck, never a user's.
      + `<section class="rh-get"><div class="rh-drin"><div class="rh-geth"><h2>${esc(W.get_title)}</h2><a class="rh-getb" href="${EXAMPLE}">${esc(W.get_show)}</a></div>`
      + `<div class="rh-gets">${GET.map(([pic, w, cls], k) => `<div class="rh-tile rh-gett"><div class="rh-geta"><img class="${cls}" src="/assets/home/${pic}.webp" width="${w}" alt="" loading="lazy"></div><div class="rh-getl">${esc(W['get_' + (k + 1)])}</div></div>`).join('')}</div></div></section>`
      + `<section class="rh-dr"><div class="rh-drin"><div class="rh-drh"><h2>${esc((real(stats.firms.n) ? fill(W.dragons, { n: num(stats.firms.n) }) : W.dragons_plain)).replace(/\. And /, '.<br class="rh-br"> And ').replace(real(stats.firms.n) ? num(stats.firms.n) : '\u0000', (n) => `<span class="rh-n">${n}</span>`)}</h2><p>${esc(W.dragons_sub)}</p>${['deals', 'firms', 'startups', 'cases'].some((k) => real(stats[k].d)) ? `<div class="rh-mono">${TRI} ${esc(W.added)}</div>` : ''}</div><div class="rh-tiles">${tiles(stats)}</div></div></section>`;
  }

  // Sign in (kind 'in') and sign up (kind 'up'): Google or an email link, no password.
  function auth(W, kind, o) {
    o = o || {}; const up = kind === 'up';
    return `<section class="rh-center"><div class="rh-panel"><h1 class="rh-h">${esc(up && o.invited ? W.invited_title : up ? W.signup_title : W.signin_title)}</h1>${up && o.invited ? `<p class="rh-p">${esc(W.invited_sub)}</p>` : ''}<form class="rh-form" id="rh-auth" novalidate>`
      + `<button type="button" class="rh-g" id="rh-google">${G}<span>${esc(up ? W.signup_google : W.signin_google)}</span></button>`
      + `<div class="rh-or"><i></i>${esc(W.or)}<i></i></div>`
      + `<label class="rh-lbl" for="rh-email">${esc(W.email_label)}</label><input class="rh-in" id="rh-email" type="email" autocomplete="email" placeholder="${esc(W.email_ph)}" value="${esc(o.email || '')}">`
      + `<p class="rh-err" id="rh-err" role="alert"${o.error ? '' : ' hidden'}>${o.error ? esc(W[o.error] || o.error) : ''}</p>`
      + `<button type="submit" class="rh-dark" id="rh-mail">${esc(W.email_go)}</button>`
      + `<p class="rh-sw">${esc(up ? W.has_account : W.no_account)} <a href="#" id="rh-swap">${esc(up ? W.sign_in_link : W.sign_up)}</a></p></form></div></section>`;
  }
  function mail(W, email) {
    return `<section class="rh-center"><div class="rh-panel"><h1 class="rh-h">${esc(W.mail_title)}</h1><p class="rh-p">${esc(fill(W.mail_sub, { email }))}</p><p class="rh-sw"><a href="#" id="rh-other">${esc(W.mail_again)}</a></p></div></section>`;
  }
  function extra(W, o) {
    o = o || {};
    return `<section class="rh-center"><form class="rh-panel rh-x" id="rh-extra" novalidate><h1 class="rh-h">${esc(W.extra_title)}</h1>`
      + `<div><label class="rh-lbl2" for="rh-li">${esc(W.li_label)}</label><input class="rh-in" id="rh-li" type="text" autocomplete="off" maxlength="200" placeholder="${esc(W.li_ph)}" value="${esc(o.linkedin || '')}"></div>`
      + `<div><label class="rh-lbl2" for="rh-note">${esc(W.note_label)}</label><textarea class="rh-in rh-ta" id="rh-note" rows="5" placeholder="${esc(W.note_ph)}">${esc(o.note || '')}</textarea></div>`
      + `<p class="rh-err" id="rh-err" role="alert"${o.error ? '' : ' hidden'}>${o.error ? esc(W[o.error] || o.error) : ''}</p>`
      + `<div class="rh-go">${button(W.cont, { kind: 'orange', id: 'rh-cont', submit: true })   /* submits the form: as a plain button it did nothing */}</div></form></section>`;
  }
  // Reading: seven lines. `lines` = [{id, state: done | now | wait}] from the job (result.job.lines); `counts` = { points, firms }.
  const IDS = ['deck', 'claims', 'points', 'deals', 'firms', 'views', 'write'];
  // The research bot has not answered yet (job.bot queued, or a job it gave up on): no progress lines, which would not move. The founder is
  // emailed when the bot submits (founder, 4 Dec 20:48). The lines come back for the few seconds the site takes to put the report together.
  function waiting(W) {
    return `<section class="rh-center"><div class="rh-panel" role="status" aria-live="polite"><h1 class="rh-h">${esc(W.wait_title)}</h1><p class="rh-p">${esc(W.wait_sub)}</p></div></section>`;
  }
  function reading(W, stats, job) {
    // Always the steps, also before the research bot has taken the deck (founder, 20 Dec 2026: "Lets not show we'll email you").
    const lines = IDS.map((id, i) => { const f = job && Array.isArray(job.lines) ? job.lines.find((l) => l && l.id === id) : null; return { id, state: f && /^(done|now|wait)$/.test(f.state) ? f.state : (i === 0 && !job ? 'now' : 'wait') }; });
    const pts = job && job.counts && Number.isInteger(job.counts.points) ? job.counts.points : null;
    const text = { deck: W.step_deck, claims: W.step_claims, points: pts ? fill(W.step_points, { points: pts }) : W.step_points_plain, deals: real(stats.deals.n) ? fill(W.step_deals, { deals: num(stats.deals.n) }) : W.step_deals_plain, firms: real(stats.firms.n) ? fill(W.step_firms, { firms: num(stats.firms.n) }) : W.step_firms_plain, views: W.step_views, write: W.step_write };
    const mark = { done: '<span class="rh-m rh-done"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#0A6B43" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 7.5l3.2 3L12 3.5"/></svg></span>', now: '<span class="rh-m rh-now"><i></i></span>', wait: '<span class="rh-m rh-wait"></span>' };
    return `<section class="rh-center"><div class="rh-panel rh-wide" role="status" aria-live="polite"><h1 class="rh-h">${esc(W.reading_title)}</h1><p class="rh-p">${esc(W.reading_sub)}</p><div class="rh-bar" aria-hidden="true"></div>`
      + `<ol class="rh-steps">${lines.map((l) => `<li class="rh-s rh-${l.state}"${l.state === 'now' ? ' aria-current="step"' : ''}>${mark[l.state]}<span>${esc(text[l.id])}</span></li>`).join('')}</ol></div></section>`;
  }
  // The error screens (board 3): what went wrong in plain words, one button. `key` is a words key (err_not_pdf ...); its title is key + '_title'.
  // The button is "Try again" and what it does is the controller's: the screen only carries id rh-retry.
  const SCREENS = ['err_not_pdf', 'err_too_large', 'err_empty', 'err_link', 'err_link_https', 'err_link_pdf', 'err_link_gone', 'err_unreadable', 'err_busy', 'err_credits', 'err_limit', 'err_upload', 'err_gone', 'err_off', 'err_li_file', 'err_li_none'];
  function stopped(W, key) {
    const k = SCREENS.includes(key) ? key : 'err_busy';
    return `<section class="rh-center"><div class="rh-panel rh-err-screen" role="alert"><h1 class="rh-h">${esc(W[k + '_title'] || W.err_title)}</h1><p class="rh-p">${esc(W[k] || W.err_busy)}</p>`
      + `<div class="rh-go">${button(W.err_retry, { kind: 'dark', id: 'rh-retry' })}</div></div></section>`;
  }

  const API = { MAPS, SCREENS, real, MAX, WORDS, checkFile, checkLink, isPdfBytes, words, home, auth, mail, extra, reading, waiting, stopped, tiles, num };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RNHome = API;
})(typeof window !== 'undefined' ? window : this);
