/* The new report page's controller (onboarding step 2): reads the address (?report=<id>), the sign-in and the pictures, asks
   /api/report-view for the page data, draws it with rn-report.js, and moves the deck window. It starts nothing and charges nothing. */
(function () {
  let PDF_ASKED = false;
  const C = window.REGRET || {};
  const sb = C.url && C.key && window.supabase ? window.supabase.createClient(C.url, C.key) : null;
  const RN = window.RN, R = window.RNReport;
  const read = (id) => { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  const WORDS = read('rn-words'), SCORES = null;
  const W = Object.assign({}, WORDS.words, { fixed: WORDS.fixed });
  const root = document.getElementById('rn-root'), head = document.getElementById('rn-hd');
  const id = new URLSearchParams(location.search).get('report') || '';
  const EXAMPLE = id === 'example';   // the example report: see start()
  if (EXAMPLE) {
    WORDS.words.toolbar_title = W.toolbar_title = WORDS.words.example_title || W.toolbar_title; document.title = W.toolbar_title;
    document.body.classList.add('rn-example');
    root.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href*="report=example"]'); if (a && /^\/investors\//.test(a.getAttribute('href'))) { e.preventDefault(); location.href = '/investors/'; } });
  }
  if (window.matchMedia && window.matchMedia('(max-width: 640px)').matches) { location.replace('/report-phone/' + location.search); return; }   // a phone gets the card report (step 5)
  // A window made narrow AFTER the page opened switches too (founder, 4 Dec: a window dragged under 640 wide kept the computer page and its tiles ran off).
  if (window.matchMedia) { const mq = window.matchMedia('(max-width: 640px)'), go = (e) => { if (e.matches) location.replace('/report-phone/' + location.search); }; mq.addEventListener ? mq.addEventListener('change', go) : mq.addListener && mq.addListener(go); }
  let view = null, back = [], extras = { deck: { off: 0 }, pics: {}, logos: new Set(), photo: C.photo || null, rule: window.RegretActivity || null, example: id === 'example' };

  const say = (text) => { root.innerHTML = `<p class="rn-state" role="status">${RN.esc(text)}</p>`; };
  // While the report is being fetched the screen moves (founder, 3 Dec: "we need some animation here"): a ring beside the words, a sliding bar under them.
  const wait = (text) => { root.innerHTML = `<div class="rn-wait" role="status" aria-live="polite"><p class="rn-state"><i class="rn-ring" aria-hidden="true"></i>${RN.esc(text)}</p><div class="rh-bar" aria-hidden="true"></div></div>`; };
  // "Your deck" opens on the first slide that has a comment, not on a run of slides with nothing to say (founder, 4 Dec).
  const EXPICS = (n) => { const o = {}; for (let k = 1; k <= n; k++) o[k] = '/assets/example/slides/' + k + '.jpg'; return o; };   // the example's slide pictures are public files
  const startDeck = () => { try { const t = view.deck.tiles, k = t.findIndex((x) => x.n && (x.red.length || x.amber.length || x.good.length)), w = t.findIndex((x) => x.red.length || x.amber.length || x.good.length);
    const at = w >= 0 && !t[w].n ? w : k; if (at > 0) extras.deck.off = R.firstOf(R.lineOf(t), at); } catch (e) { /* the deck opens at its start */ } };
  const paint = () => { root.innerHTML = R.render(view, WORDS, SCORES, extras); wire(); R.wireStrip(root); followTile(); };
  // The strip of slide pictures is wider than the page: after every paint it slides sideways so the selected slide is in view (only the strip moves, not the page).
  const followTile = () => { const s = root.querySelector('.rn-strip'), t = s && s.querySelector('.rn-dtile[aria-pressed=true]'); if (!s || !t) return;
    const sr = s.getBoundingClientRect(), tr = t.getBoundingClientRect(), a = tr.left - sr.left + s.scrollLeft, b = a + tr.width, pad = 12;
    if (a - pad < s.scrollLeft) s.scrollLeft = Math.max(0, a - pad); else if (b + pad > s.scrollLeft + s.clientWidth) s.scrollLeft = b + pad - s.clientWidth; };

  // Signed addresses for the slide pictures, as the live report makes them (private bucket, the owner only).
  async function slidePics(rid, uid) {
    try {
      const row = await sb.from('ready_reports').select('slides').eq('id', rid).limit(1);
      const meta = row.data && row.data[0] && row.data[0].slides; const n = meta && Number(meta.n);
      if (!n) return {};
      const paths = Array.from({ length: Math.min(60, n) }, (_, k) => `${uid}/${rid}/${k + 1}.jpg`);
      const got = await sb.storage.from('deck-slides').createSignedUrls(paths, 3600);
      const out = {}; (got.data || []).forEach((x, k) => { if (x && x.signedUrl) out[k + 1] = x.signedUrl; });
      return out;
    } catch (e) { return {}; }
  }
  // The firms that have a logo, the same list the My investors table uses (no hotlinks); a firm without one shows its initials.
  // The competitor logos we hold ourselves: startups by name, companies by slug (no picture is ever taken from another site).
  async function clogos() {
    const get = async (u) => { try { return await (await fetch(u + (C.flv ? '?v=' + C.flv : ''))).json(); } catch (e) { return null; } };
    const [startups, companies] = await Promise.all([get('/assets/logos/startups.json'), get('/assets/logos/companies.json')]);
    return { startups: startups || {}, companies: Array.isArray(companies) ? companies : [] };
  }
  async function logos() {
    try { return new Set(await (await fetch('/assets/logos/firms.json' + (C.flv ? '?v=' + C.flv : ''))).json()); } catch (e) { return new Set(); }
  }

  // Download PDF: pdfmake from our own copy, loaded only when the button is pressed; the print box if it cannot load.
  let lib = null;
  const loadLib = () => (window.pdfMake ? Promise.resolve(window.pdfMake) : (lib = lib || new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/assets/vendor/pdfmake-0.2.23.min.js'; s.onload = () => (window.pdfMake ? ok(window.pdfMake) : no(new Error('pdfmake'))); s.onerror = () => { lib = null; no(new Error('pdfmake')); }; document.head.appendChild(s); })));
  async function savePdf(btn) {
    btn.disabled = true;
    try {
      const pm = await loadLib(), at = location.origin + '/assets/fonts/';
      pm.fonts = { Geist: { normal: at + 'Geist-Regular.ttf', bold: at + 'Geist-SemiBold.ttf', italics: at + 'Geist-Regular.ttf', bolditalics: at + 'Geist-SemiBold.ttf' },
        GeistMono: { normal: at + 'GeistMono-Regular.ttf', bold: at + 'GeistMono-Regular.ttf', italics: at + 'GeistMono-Regular.ttf', bolditalics: at + 'GeistMono-Regular.ttf' } };
      const slug = String(view.company || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
      await new Promise((ok, no) => { try { pm.createPdf(R.pdfDoc(view, WORDS)).download(`regretamin-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`, ok); } catch (e) { no(e); } setTimeout(ok, 20000); });
    } catch (e) { window.print(); } finally { btn.disabled = false; }
  }

  function wire() {
    const on = (sel, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener('click', fn); };
    // The buttons move the comments, not the tiles. The window shows as many comments as fit; Next moves on by exactly that many and
    // Previous goes back to where Next came from (the same amount). A tile jumps to its slide's comments.
    const panel = root.querySelector('#rn-panel'), nav = root.querySelector('.rn-dnav');
    const fits = () => {   // how many whole comments the window shows above the buttons
      if (!panel) return R.BATCH;
      const lim = (nav ? nav.getBoundingClientRect().top : panel.getBoundingClientRect().bottom) - 8; let n = 0;
      panel.querySelectorAll('[data-e]').forEach((el) => { if (el.getBoundingClientRect().bottom <= lim) n += 1; });
      return n || (panel.getBoundingClientRect().height ? 1 : R.BATCH);
    };
    if (panel) {
      const len = Number(panel.dataset.len) || 0, off = extras.deck.off, nx = root.querySelector('#rn-next');
      if (nx && off + fits() >= len) nx.disabled = true;   // everything left is already in view
    }
    on('#rn-next', () => { back.push(extras.deck.off); extras.deck.off += fits(); paint(); });
    on('#rn-prev', () => { extras.deck.off = back.length ? back.pop() : Math.max(0, extras.deck.off - fits()); paint(); });
    root.querySelectorAll('[data-tile]').forEach((b) => b.addEventListener('click', () => { back = []; extras.deck.off = R.firstOf(R.lineOf(view.deck.tiles), Number(b.dataset.tile)); paint(); }));
    on('#rn-pdf', (e) => savePdf(e.currentTarget));
    // "Download PDF" in the account's list of reports opens the report with ?pdf=1: the download starts by itself, once.
    if (new URLSearchParams(location.search).get('pdf') === '1' && !PDF_ASKED) { PDF_ASKED = true; const b = document.getElementById('rn-pdf'); if (b) setTimeout(() => b.click(), 300); }
    on('#rn-ai', async (e) => { const b = e.currentTarget, t = b.textContent; try { await navigator.clipboard.writeText(R.aiText(view, WORDS)); b.textContent = W.ai_done; setTimeout(() => { b.textContent = t; }, 2000); } catch (x) { /* no clipboard: nothing to say */ } });
    const f = root.querySelector('#rn-fb');
    if (f) f.addEventListener('submit', async (e) => {
      e.preventDefault(); const t = root.querySelector('#rn-fbt').value.trim(), m = root.querySelector('#rn-fbm'); if (!t || !sb) return;
      const { error } = await sb.from('ready_feedback').insert({ report_id: id, missing: t.slice(0, 4000) });
      m.textContent = error ? '' : W.feedback_thanks; if (!error) root.querySelector('#rn-fbt').value = '';
    });
  }

  async function start() {
    // The example report (the home page's "Show me a report"): a report made from a famous public deck, stored with the site. No sign-in,
    // nothing read from the database, nothing sent: the feedback section is left out and "See all firms" opens the Investors page.
    if (EXAMPLE) {
      let ses = null; try { ses = sb ? ((await sb.auth.getSession()).data || {}).session : null; } catch (e) { ses = null; }
      head.innerHTML = RN.header(W, { signed: !!ses });
      wait(W.loading);
      const q = await fetch('/assets/example/report.json', { cache: 'no-cache' }).catch(() => null);
      const j = q && q.ok ? await q.json().catch(() => null) : null;
      if (!j || !j.view) return say(W.not_found);
      view = j.view; extras.pics = EXPICS(Number(view.deck && view.deck.slides) || 0); startDeck(); paint(); Promise.all([logos(), clogos()]).then(([lg, cl]) => { extras = Object.assign(extras, { logos: lg, clogos: cl }); paint(); });
      return;
    }
    if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) { head.innerHTML = RN.header(W, { signed: false }); return say(W.not_found); }
    const { data } = await sb.auth.getSession(); const ses = data && data.session;
    head.innerHTML = RN.header(W, { signed: !!ses });
    if (!ses) return say(W.signed_out);
    wait(W.loading);
    const q = await fetch('/api/report-view', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ses.access_token }, body: JSON.stringify({ id }) }).catch(() => null);
    if (q && q.status === 404) {   // a report of yours that is still being read: the home page picks the run back up
      const g = await sb.from('ready_reports').select('status,job:result->job').eq('id', id).eq('user_id', ses.user.id).maybeSingle().then((x) => x.data, () => null);
      if (g && g.status === 'working' && g.job && g.job.kind === 'full') return location.replace('/?follow=' + encodeURIComponent(id));
    }
    if (!q || !q.ok) return say(q && q.status === 401 ? W.signed_out : W.not_found);   // 404 for a switch that is off, a report that is not paid, one that is not yours: the same words
    view = (await q.json()).view;
    startDeck(); paint();   // the blocks first; the pictures and logos arrive when they are ready
    const [pics, lg, cl] = await Promise.all([slidePics(id, ses.user.id), logos(), clogos()]);
    extras = Object.assign(extras, { pics, logos: lg, clogos: cl }); paint();
  }
  document.getElementById('rn-ft').innerHTML = RN.footer(W);
  start().then(() => RN.wireHeader(document), () => RN.wireHeader(document));
})();
