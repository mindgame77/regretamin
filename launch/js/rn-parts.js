/* The parts every new page shares (onboarding step 2): the header, the footer, the buttons, the firm row, the founder quote and the
   link that leaves the site. Each is built once, here, and every new page uses it, on desktop and phone. A page never draws its own.
   Plain functions that return HTML text; no page state. Nothing here comes from the boards' copy: the words are passed in. */
(function (root) {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fill = (s, v) => String(s == null ? '' : s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
  const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const isHttp = (u) => /^https?:\/\//i.test(String(u || ''));

  // A link that leaves our site says so (the mark and the words for screen readers); a link inside the site carries no mark.
  // The one place that decides what the mark looks like. `words.external` is the placeholder "opens another site".
  function link(href, label, words, cls) {
    const h = String(href || '');
    const out = isHttp(h) && !(typeof location !== 'undefined' && h.indexOf(location.origin) === 0);
    return `<a${cls ? ` class="${cls}"` : ''} href="${esc(h)}"${out ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)}${out ? `<span class="rn-out" aria-hidden="true"></span><span class="rn-sr"> (${esc((words && words.external) || '')})</span>` : ''}</a>`;
  }

  // Buttons: one height and one shape for every button on every new page. kind: 'dark' | 'line' | 'red'.
  function button(label, o) {
    o = o || {};
    const cls = `rn-btn rn-btn-${o.kind || 'line'}${o.chip ? ' rn-btn-chip' : ''}`;
    const chip = o.chip ? `<span class="rn-chipc" aria-hidden="true">${esc(o.chip)}</span>` : '';
    label = o.chip ? (o.chipLeft ? chip + esc(label) : esc(label) + chip) : esc(label);
    return o.href ? `<a class="${cls}" href="${esc(o.href)}"${o.id ? ` id="${esc(o.id)}"` : ''}>${label}</a>`
      : `<button type="${o.submit ? 'submit' : 'button'}" class="${cls}"${o.id ? ` id="${esc(o.id)}"` : ''}${o.disabled ? ' disabled' : ''}${o.aria ? ` aria-label="${esc(o.aria)}"` : ''}>${label}</button>`;
  }

  // The header: the same on every page. `signed` is true / false / null (not known yet). o.hooks = true is the old pages' form: the page's own
  // script (js/app.js) decides which of the two account parts shows, so both are drawn, the one that does not apply hidden, and they carry the
  // ids that script reads (#signin opens the sign-in, #acct holds the credits, the gift and the account menu, #signout signs out).
  const GIFT = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4"></rect><path d="M5 12v9h14v-9"></path><path d="M12 8v13"></path><path d="M12 8c-1.5-3.5-6-3.5-6-1s3 1 6 1c3 0 6 1.5 6-1s-4.5-2.5-6 1"></path></svg>';
  function header(words, o) {
    o = o || {};
    const nav = (words.nav || []).map(([t, h]) => `<a href="${esc(h)}">${esc(t)}</a>`).join('');
    const out = esc(words.sign_out || 'Sign out');
    // For a signed-in visitor, before Account: the credits left (a link to the plans) and the gift icon (invite friends). Founder, 3 Dec: both
    // belong at the top of every page. #left is filled by js/app.js on the old pages and by wireHeader on the new ones; empty, it takes no room.
    const cl = words.credits_left || ['{n} credit left', '{n} credits left'], inv = esc(words.invite || 'Invite friends');
    // Then the gift (it opens a small box with the visitor's own invite link and a Copy button) and the account menu: the letter, "Account",
    // and under it the email, the plan, the credits left, Account, My firms, My decks (called My score until 3 Dec), Invite friends, Buy more credits and Sign out.
    // Founder, 3 Dec: both were lost when this header replaced the old one; nothing the old header did may go missing. The ids are the ones
    // js/app.js reads on the old pages (#invbtn #invbox #invlink #invcopy, #acctbtn #acctdd #av #ddem #ddplan #ddleft, #signout); on the pages
    // without that script wireHeader does the same work.
    const OUT = '<svg class="rn-oi" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg>';
    const CHEV = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>';
    const mine = `<a class="rn-cr" id="left" href="/plans/" data-one="${esc(cl[0])}" data-many="${esc(cl[1])}" data-buy="${esc(words.buy_short)}"></a>`
      + `<span class="rn-ivw" id="invw"><button type="button" class="rn-gift" id="invbtn" aria-label="${inv}" title="${inv}" aria-haspopup="true" aria-expanded="false">${GIFT}</button>`
      + `<div class="rn-ivbox" id="invbox" hidden><b>${esc(words.invite_box_title)}</b><p>${esc(words.invite_box_text)}</p><div class="rn-ivl"><input class="rn-ivlink" id="invlink" readonly aria-label="${esc(words.invite_link_aria)}"><button type="button" class="rn-ivcopy" id="invcopy" data-done="${esc(words.copied_btn)}">${esc(words.copy_btn)}</button></div></div></span>`
      + `<span class="rn-acw"><button type="button" class="rn-ab" id="acctbtn" aria-haspopup="true" aria-expanded="false"><span class="rn-av" id="av"></span><span>${esc(words.account)}</span>${CHEV}</button>`
      + `<div class="rn-dd" id="acctdd" hidden><div class="rn-ddh"><div class="rn-ddt"><span class="rn-av rn-av2" aria-hidden="true"></span><div><div class="rn-ddem" id="ddem"></div><div class="rn-ddpl" id="ddplan"></div></div></div><div class="rn-ddbal"><span>${esc(words.credits_left_label)}</span><b id="ddleft"></b></div></div>`
      + `<span class="rn-mlab">${esc(words.account_label)}</span>` + (words.account_menu || []).map(([t, h]) => `<a href="${esc(h)}">${esc(t)}</a>`).join('')
      + `<a href="/plans/" data-open="paywall">${esc(words.buy_more)}</a><div class="rn-sep"></div><a href="#" id="signout">${OUT}${out}</a></div></span>`;
    const acct = o.hooks
      ? `<a href="${esc(o.signin || '/?signin=1')}" id="signin" class="rn-si" data-open="signup">${esc(words.sign_in)}</a><span id="acct" hidden>${mine}</span>`
      : o.signed ? mine : `<a class="rn-si" href="${esc(o.signin || '/?signin=1')}">${esc(words.sign_in)}</a>`;
    return `<header class="rn-head" data-free="${esc(words.plan_free || '')}"><a class="rn-logo" href="/"><img src="/logo.svg" alt="" width="30" height="30"><span class="rn-lg"><span class="rn-name">${esc(words.brand || 'Regretamin')}</span><span class="rn-tag">${esc(words.tagline)}</span></span></a>`
      + `<button type="button" class="rn-burger" id="rn-bg" aria-label="${esc(words.menu || 'Menu')}" aria-expanded="false" aria-controls="rn-nav"><svg class="rn-bo" width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h18M4 13h18M4 19h18"/></svg><svg class="rn-bx" width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l14 14M20 6L6 20"/></svg></button>`
      + `<div class="rn-nav" id="rn-nav" role="navigation" aria-label="Main"><span class="rn-mlab">${esc(words.menu || 'Menu')}</span>${nav}${o.signed === null && !o.hooks ? '' : acct}</div></header>`;
  }
  // The header's two buttons: the phone menu (opens and closes the links; Escape and a press on a link close it) and, on the new pages,
  // Sign out. Called by every page once. (The old pages' Sign out is handled by js/app.js.)
  function wireHeader(doc) {
    const b = doc.getElementById('rn-bg'), h = doc.querySelector('.rn-head'); if (!b || !h) return;
    // The phone menu covers the screen: the page goes to its top (the header is not sticky) and does not scroll under it.
    const set = (on) => { if (on && typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0); h.classList.toggle('rn-open', on); doc.documentElement.classList.toggle('rn-lock', on); b.setAttribute('aria-expanded', String(on)); };
    // The letter of the account button is shown again beside the email in the phone menu: one source, copied whenever it changes.
    { const av = doc.getElementById('av'), av2 = h.querySelector('.rn-av2');
      if (av && av2) { const copy = () => { av2.textContent = av.textContent; }; copy(); if (typeof MutationObserver !== 'undefined') new MutationObserver(copy).observe(av, { childList: true, characterData: true, subtree: true }); } }
    b.addEventListener('click', () => set(!h.classList.contains('rn-open')));
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
    h.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.rn-nav a')) set(false); });
    // The credits left, on the pages that have no js/app.js (it fills #left itself on the others, with the same words).
    const left = doc.getElementById('left');
    if (left && !doc.getElementById('signin')) {
      const C = (typeof window !== 'undefined' && window.REGRET) || {}, S = typeof window !== 'undefined' && window.supabase;
      if (S && C.url && C.key) Promise.resolve().then(() => S.createClient(C.url, C.key).rpc('check_balance', { p_anon: null })).then((r) => {
        const b = r && r.data; if (!b || !b.signed_in || !Number.isInteger(b.left) || left.textContent) return;
        left.textContent = (b.left === 1 ? left.dataset.one : left.dataset.many).replace('{n}', b.left.toLocaleString('en-US'));
      }).catch(() => {});
    }
    // The pages without js/app.js (no #signin in the header): the account menu, the invite box and Sign out are wired here.
    if (doc.getElementById('signin')) return;
    const C = (typeof window !== 'undefined' && window.REGRET) || {}, S = typeof window !== 'undefined' && window.supabase;
    let sb = null; const client = () => { if (!sb && S && C.url && C.key) sb = S.createClient(C.url, C.key); return sb; };
    const $ = (id) => doc.getElementById(id), dd = $('acctdd'), ab = $('acctbtn'), ibox = $('invbox'), ib = $('invbtn');
    const menu = (on) => { if (dd && ab) { dd.hidden = !on; ab.setAttribute('aria-expanded', String(on)); } };
    const box = (on) => { if (ibox && ib) { ibox.hidden = !on; ib.setAttribute('aria-expanded', String(on)); } };
    if (ab && dd) {
      ab.addEventListener('click', (e) => { e.stopPropagation(); const on = dd.hidden; if (on) box(false); menu(on); });   // one menu at a time
      Promise.resolve().then(async () => {
        const c = client(); if (!c) return;
        const ses = await c.auth.getSession(), mail = ses && ses.data && ses.data.session && ses.data.session.user && ses.data.session.user.email;
        if (mail) { $('av').textContent = mail[0].toUpperCase(); $('ddem').textContent = mail; }
        const [a, b] = await Promise.all([c.rpc('my_account'), c.rpc('check_balance', { p_anon: null })]);
        const acc = a && a.data, bal = b && b.data, KIND = { preseed: 'Pre-seed', seed: 'Seed', incubator: 'Incubator' };
        if (acc) $('ddplan').textContent = acc.plan_name || KIND[String(acc.plan || '').replace(/_y$/, '')] || h.dataset.free || '';
        if (bal && Number.isInteger(bal.left)) $('ddleft').textContent = bal.left.toLocaleString('en-US');
      }).catch(() => {});
    }
    if (ib && ibox) {
      let link = '';
      ib.addEventListener('click', async (e) => {
        e.stopPropagation(); const on = ibox.hidden; if (on) menu(false); box(on);
        if (on && !link) { try { const r = await client().rpc('my_invite'); if (r && r.data && r.data.status === 'ok') { link = 'https://regretamin.com/i/' + r.data.code; $('invlink').value = link; } } catch (x) { /* the box stays open without a link */ } }
      });
      const cp = $('invcopy');
      cp.addEventListener('click', async () => {
        const inp = $('invlink'); if (!inp.value) return;
        try { await navigator.clipboard.writeText(inp.value); } catch (x) { inp.select(); if (doc.execCommand) doc.execCommand('copy'); }
        const was = cp.textContent; cp.textContent = cp.dataset.done || was; setTimeout(() => { cp.textContent = was; box(false); }, 1100);
      });
    }
    doc.addEventListener('click', (e) => { const t = e.target; if (!t || !t.closest) return; if (dd && !dd.hidden && (!t.closest('#acctdd') || t.closest('a'))) menu(false); if (ibox && !ibox.hidden && !t.closest('#invw')) box(false); });
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu(false); box(false); } });
    const so = $('signout');
    if (so) so.addEventListener('click', async (e) => {
      e.preventDefault();
      try { const c = client(); if (c) await c.auth.signOut(); } catch (x) { /* the page reloads signed out or not */ }
      location.href = '/';
    });
  }

  // The footer: the same on every new page.
  function footer(words) {
    return `<footer class="rn-foot"><span>${esc(words.footer)}</span>${(words.footer_links || []).map(([t, h]) => `<a href="${esc(h)}">${esc(t)}</a>`).join('')}</footer>`;
  }

  // The founder quote (the "Your feedback" block and, later, any page that shows it): the founder's photo (or his initial while the photo is
  // not loaded), the quote in italics and who said it. Empty words = nothing drawn.
  function founderQuote(words, photo) {
    if (!words.feedback_quote) return '';
    const mark = photo ? `<img src="${esc(photo)}" alt="" width="84" height="84">` : `<span class="rn-ph" aria-hidden="true">${esc(String(words.feedback_by || '').trim().slice(0, 1).toUpperCase())}</span>`;
    return `<figure class="rn-fq"><span class="rn-photo">${mark}</span><div><blockquote class="rn-qt">\u201C${esc(words.feedback_quote)}\u201D</blockquote>${words.feedback_by ? `<figcaption class="rn-qb">${esc(words.feedback_by)}</figcaption>` : ''}</div></figure>`;
  }

  // The firms table: the live My investors row, not a copy. js/my-investors-report.js (the report's own firms list) draws the head and the
  // rows (flag and city, the light, "They want / You have", Active with the signal icons) and its stylesheet styles them. The rows are
  // the list's own rows, with their "want" lines in `lines`. `o.after` is html drawn as the last row of the same table (the "more" row).
  const MR = () => (typeof window !== 'undefined' && window.MiReportFirms) || (typeof require !== 'undefined' ? require('./my-investors-report.js') : null);
  function firmTable(rows, o) {
    const mr = MR(); if (!mr || !rows.length) return '';
    const wants = {}; rows.forEach((f) => { wants[f.slug] = f.lines; });
    const html = mr.sectionHtml({ firms: rows }, wants, { report: o.report, logos: o.logos || new Set(), logoBase: '/assets/logos/', rule: o.rule || null, base: {}, fits: (t) => String(t).length <= 64 });
    return o.after ? html.replace(/<\/div><\/div>$/, o.after + '</div></div>') : html;
  }

  // The round icon chip + title that heads every sub-block (the board's one sub-headline). One place for the icons.
  const ICON = {
    exceptional: 'M5 2.5h8v4.5a4 4 0 01-8 0zM5 4H2.5v1.5A2.5 2.5 0 005 8M13 4h2.5v1.5A2.5 2.5 0 0113 8M9 11v2.5M6 15.5h6M7 13.5h4',
    ask: 'M4 15V9M9 15V3.5M14 15v-4.5',
    founders: 'M2.5 15c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M13 11.5c1.8 0 3 1.2 3 3',
    tried: 'M4 15.5V7.5a5 5 0 0110 0v8M2.5 15.5h13M9 6v5M7 8h4',
    askf: 'M3 4h12v8H8l-3 3v-3H3z'
  };
  function subhead(kind, title) {
    const extra = kind === 'founders' ? '<circle cx="7" cy="6.5" r="2.5"/><circle cx="13" cy="7" r="2"/>' : '';
    return `<div class="rn-subh"><span class="rn-chip"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="#10201C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${extra}<path d="${ICON[kind] || ''}"/></svg></span><span class="rn-subt">${esc(title)}</span></div>`;
  }

  const RN = { esc, fill, initials, link, button, header, wireHeader, footer, founderQuote, firmTable, subhead };
  if (typeof module !== 'undefined' && module.exports) module.exports = RN; else root.RN = RN;
})(typeof window !== 'undefined' ? window : this);
