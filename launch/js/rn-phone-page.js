/* The phone report's controller (onboarding step 5): reads the address (?report=<id>) and the sign-in, asks /api/report-view for the same
   page data as the desktop report, and shows it one card at a time (rn-phone.js). It starts nothing and charges nothing. */
(function () {
  const C = window.REGRET || {};
  const sb = C.url && C.key && window.supabase ? window.supabase.createClient(C.url, C.key) : null;
  const RN = window.RN, R = window.RNReport, PH = window.RNPhone;
  const read = (id) => { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  const SITE = read('rn-words'), OWN = read('rn-phone');
  const WORDS = { words: Object.assign({}, SITE.words, OWN.words), fixed: SITE.fixed };
  const W = Object.assign({}, WORDS.words, { fixed: WORDS.fixed });
  const root = document.getElementById('rn-root'), head = document.getElementById('rn-hd');
  const id = new URLSearchParams(location.search).get('report') || '';
  const EXAMPLE = id === 'example';   // the example report: see start()
  if (EXAMPLE) {
    WORDS.words.toolbar_title = W.toolbar_title = WORDS.words.example_title || W.toolbar_title; document.title = W.toolbar_title;
    document.body.classList.add('rn-example');
    root.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href*="report=example"]'); if (a && /^\/investors\//.test(a.getAttribute('href'))) { e.preventDefault(); location.href = '/investors/'; } });
  }
  if (window.matchMedia && window.matchMedia('(min-width: 641px)').matches) { location.replace('/report-new/' + location.search + location.hash.replace(/^#card-\d+$/, '')); return; }   // a wide screen gets the desktop report
  // ...and a window made wide after the page opened switches back.
  if (window.matchMedia) { const mq = window.matchMedia('(min-width: 641px)'), go = (e) => { if (e.matches) location.replace('/report-new/' + location.search); }; mq.addEventListener ? mq.addEventListener('change', go) : mq.addListener && mq.addListener(go); }
  let view = null, list = [], at = 0, draft = '';

  const say = (text) => { root.innerHTML = `<p class="rp-state" role="status">${RN.esc(text)}</p>`; };
  const wait = (text) => { root.innerHTML = `<div class="rn-wait" role="status" aria-live="polite"><p class="rp-state"><i class="rn-ring" aria-hidden="true"></i>${RN.esc(text)}</p><div class="rh-bar" aria-hidden="true"></div></div>`; };   // the wait moves, as on the computer
  const fromHash = () => { const n = parseInt((location.hash.match(/^#card-(\d+)$/) || [])[1], 10); return Number.isFinite(n) ? n - 1 : 0; };
  const show = (n, push) => {
    at = Math.min(Math.max(0, n), list.length - 1);
    root.innerHTML = PH.frame(list, at, WORDS);
    if (push) { try { history.replaceState(null, '', '#card-' + (at + 1)); } catch (e) {} }
    wire();
  };
  // The competitor logos we hold ourselves (startups by name, companies by slug); they arrive after the first draw.
  const EXPICS = (n) => { const o = {}; for (let k = 1; k <= n; k++) o[k] = '/assets/example/slides/' + k + '.jpg'; return o; };   // the example's slide pictures are public files
  let PICS = {};
  let CLOGOS = null;
  (async () => { const get = async (u) => { try { return await (await fetch(u + (C.flv ? '?v=' + C.flv : ''))).json(); } catch (e) { return null; } };
    const [startups, companies] = await Promise.all([get('/assets/logos/startups.json'), get('/assets/logos/companies.json')]);
    CLOGOS = { startups: startups || {}, companies: Array.isArray(companies) ? companies : [] }; if (view) { build(); show(at, false); } })();
  const build = () => { list = PH.cards(view, WORDS, { photo: C.photo || null, draft, example: EXAMPLE, clogos: CLOGOS, pics: PICS }); };

  let lib = null;
  const loadLib = () => (window.pdfMake ? Promise.resolve(window.pdfMake) : (lib = lib || new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/assets/vendor/pdfmake-0.2.23.min.js'; s.onload = () => ok(window.pdfMake); s.onerror = () => { lib = null; no(new Error('pdfmake')); }; document.head.appendChild(s); })));
  async function savePdf(btn) {   // the same PDF as the desktop report: made from the same view
    btn.disabled = true;
    try {
      const pm = await loadLib(), base = location.origin + '/assets/fonts/';
      pm.fonts = { Geist: { normal: base + 'Geist-Regular.ttf', bold: base + 'Geist-SemiBold.ttf', italics: base + 'Geist-Regular.ttf', bolditalics: base + 'Geist-SemiBold.ttf' },
        GeistMono: { normal: base + 'GeistMono-Regular.ttf', bold: base + 'GeistMono-Regular.ttf', italics: base + 'GeistMono-Regular.ttf', bolditalics: base + 'GeistMono-Regular.ttf' } };
      const slug = String(view.company || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
      await new Promise((ok, no) => { try { pm.createPdf(R.pdfDoc(view, WORDS)).download(`regretamin-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`, ok); } catch (e) { no(e); } setTimeout(ok, 20000); });
    } catch (e) { window.print(); } finally { btn.disabled = false; }
  }

  function wire() {
    R.wireStrip(root);
    const on = (sel, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener('click', fn); };
    on('#rp-prev', () => show(at - 1, true)); on('#rp-next', () => show(at + 1, true));
    on('#rn-pdf', (e) => savePdf(e.currentTarget));
    // "Download PDF" in My decks opens the report with ?pdf=1: the download starts by itself, once (the button is on the first card).
    if (new URLSearchParams(location.search).get('pdf') === '1' && !window.__rnPdfAsked) { const b = document.getElementById('rn-pdf'); if (b) { window.__rnPdfAsked = true; setTimeout(() => b.click(), 300); } }
    on('#rn-ai', async (e) => { const b = e.currentTarget, t = b.textContent; try { await navigator.clipboard.writeText(R.aiText(view, WORDS)); b.textContent = W.ai_done; setTimeout(() => { b.textContent = t; }, 1800); } catch (er) { /* the browser refused */ } });
    const f = root.querySelector('#rn-fb');
    if (f) {
      const t = root.querySelector('#rn-fbt'); t.addEventListener('input', () => { draft = t.value; });
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); const txt = t.value.trim(), m = root.querySelector('#rn-fbm'); if (!txt || !sb) return;
        const { error } = await sb.from('ready_feedback').insert({ report_id: id, missing: txt.slice(0, 4000) });
        m.textContent = error ? '' : W.feedback_thanks; if (!error) { t.value = ''; draft = ''; }
      });
    }
  }
  document.addEventListener('keydown', (e) => {
    if (!list.length || /^(TEXTAREA|INPUT)$/.test((e.target && e.target.tagName) || '')) return;
    if (e.key === 'ArrowRight') show(at + 1, true); else if (e.key === 'ArrowLeft') show(at - 1, true);
  });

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
      view = j.view; PICS = EXPICS(Number(view.deck && view.deck.slides) || 0); build(); show(fromHash(), false);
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
    if (!q || !q.ok) return say(q && q.status === 401 ? W.signed_out : W.not_found);   // the same words for a switch that is off, a report that is not paid, one that is not yours
    view = (await q.json()).view;
    build(); show(fromHash(), false);
    try {   // the slide pictures arrive after the first draw (private bucket, the owner only), as on the computer report
      const row = await sb.from('ready_reports').select('slides').eq('id', id).limit(1), meta = row.data && row.data[0] && row.data[0].slides, n = meta && Number(meta.n);
      if (n) { const got = await sb.storage.from('deck-slides').createSignedUrls(Array.from({ length: Math.min(60, n) }, (_, k) => `${ses.user.id}/${id}/${k + 1}.jpg`), 3600);
        const out = {}; (got.data || []).forEach((u, k) => { if (u && u.signedUrl) out[k + 1] = u.signedUrl; }); PICS = out; build(); show(at, false); }
    } catch (e) { /* no pictures: the cards show without them */ }
  }
  document.getElementById('rn-ft').innerHTML = RN.footer(W);
  start().then(() => RN.wireHeader(document), () => RN.wireHeader(document));
})();
