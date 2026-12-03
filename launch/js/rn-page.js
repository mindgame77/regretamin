/* The new report page's controller (onboarding step 2): reads the address (?report=<id>), the sign-in and the pictures, asks
   /api/report-view for the page data, draws it with rn-report.js, and moves the deck window. It starts nothing and charges nothing. */
(function () {
  const C = window.REGRET || {};
  const sb = C.url && C.key && window.supabase ? window.supabase.createClient(C.url, C.key) : null;
  const RN = window.RN, R = window.RNReport;
  const read = (id) => { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  const WORDS = read('rn-words'), SCORES = read('rn-scores'), SCORE_PICS = read('rn-score-pics') || {};
  const W = Object.assign({}, WORDS.words, { fixed: WORDS.fixed });
  const root = document.getElementById('rn-root'), head = document.getElementById('rn-hd');
  const id = new URLSearchParams(location.search).get('report') || '';
  let view = null, extras = { deck: { sel: 0, start: 0 }, pics: {}, logos: {}, scorePics: SCORE_PICS };

  const say = (text) => { root.innerHTML = `<p class="rn-state" role="status">${RN.esc(text)}</p>`; };
  const paint = () => { root.innerHTML = R.render(view, WORDS, SCORES, extras); wire(); };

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
  async function logos() {
    try { const a = await (await fetch('/assets/logos/firms.json' + (C.flv ? '?v=' + C.flv : ''))).json(); const o = {}; a.forEach((s) => { o[s] = `/assets/logos/f-${s}.png`; }); return o; } catch (e) { return {}; }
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
    const win = (d) => { const st = extras.deck; st.start = Math.max(0, st.start + d * R.WIN); st.sel = Math.min(Math.max(st.sel, st.start), st.start + R.WIN - 1); paint(); };
    on('#rn-prev', () => win(-1)); on('#rn-next', () => win(1));   // Previous goes back by the same amount Next goes forward
    root.querySelectorAll('[data-tile]').forEach((b) => b.addEventListener('click', () => { extras.deck.sel = Number(b.dataset.tile); paint(); }));
    on('#rn-pdf', (e) => savePdf(e.currentTarget));
    on('#rn-ai', async (e) => { const b = e.currentTarget, t = b.textContent; try { await navigator.clipboard.writeText(R.aiText(view, WORDS)); b.textContent = W.ai_done; setTimeout(() => { b.textContent = t; }, 2000); } catch (x) { /* no clipboard: nothing to say */ } });
    const f = root.querySelector('#rn-fb');
    if (f) f.addEventListener('submit', async (e) => {
      e.preventDefault(); const t = root.querySelector('#rn-fbt').value.trim(), m = root.querySelector('#rn-fbm'); if (!t || !sb) return;
      const { error } = await sb.from('ready_feedback').insert({ report_id: id, missing: t.slice(0, 4000) });
      m.textContent = error ? '' : W.feedback_thanks; if (!error) root.querySelector('#rn-fbt').value = '';
    });
  }

  async function start() {
    if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) { head.innerHTML = RN.header(W, { signed: false }); return say(W.not_found); }
    const { data } = await sb.auth.getSession(); const ses = data && data.session;
    head.innerHTML = RN.header(W, { signed: !!ses });
    if (!ses) return say(W.signed_out);
    say(W.loading);
    const q = await fetch('/api/report-view', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ses.access_token }, body: JSON.stringify({ id }) }).catch(() => null);
    if (!q || !q.ok) return say(q && q.status === 401 ? W.signed_out : W.not_found);   // 404 for a switch that is off, a report that is not paid, one that is not yours: the same words
    view = (await q.json()).view;
    paint();   // the blocks first; the pictures and logos arrive when they are ready
    const [pics, lg] = await Promise.all([slidePics(id, ses.user.id), logos()]);
    extras = Object.assign(extras, { pics, logos: lg }); paint();
  }
  document.getElementById('rn-ft').innerHTML = RN.footer(W);
  start();
})();
