/* "Am I ready to pitch?" (founder, 26 Nov 2026). One page, three states: upload, wait, report.
   First working version: the deck goes to private storage, /api/ready reads it with the model and our checklist and
   answers with the report. A report costs 10 credits and the full research 15, taken only once they are made. No email, PDF only; the page has to stay open while it works. */
(function () {
  const C = window.REGRET || {};
  const sb = C.url && C.key && window.supabase ? window.supabase.createClient(C.url, C.key) : null;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const up = $('rd-up'), wait = $('rd-wait'), res = $('rd-res');
  if (!up || !wait || !res) return;
  const MAX = 20 * 1024 * 1024, WORDS = 1000;
  let file = null, timer = 0, REPORT = null;   // REPORT: the id of the report on screen (the full research is asked for by it)

  const show = (el) => { for (const s of [up, wait, res]) s.hidden = s !== el; window.scrollTo(0, 0); };
  // Out of credits: open the plans popup (app.js) right here, so a signed-in founder can buy without leaving the report.
  // Before 27 Nov the page only said "You need N credits ... Nothing was charged" with a link off the page, and a buyer read that as denied.
  const plans = () => { if (window.RegretOpen && $('paywall')) window.RegretOpen('paywall'); };
  const seePlans = (m) => { m.append(' '); const a = document.createElement('a'); a.href = '/plans/'; a.dataset.open = 'paywall'; a.textContent = 'See plans'; m.append(a); };
  const say = (t, link) => { const m = $('rd-msg'); m.textContent = t || ''; if (link) { seePlans(m); plans(); } };
  // Costs in credits (the database decides what is really charged; these only label it).
  const COST = { report: 10, research: 15 };
  const words = (t) => (String(t).trim().match(/\S+/g) || []).length;

  // What we say when the file is not a PDF: the format we got, and how to make a PDF from where the deck probably lives (founder, 27 Nov 2026).
  function notPdf(f) {
    const n = f.name.toLowerCase(), t = f.type || '';
    if (/\.(pptx?|pps[xm]?|potx?)$/.test(n)) return 'We cannot open PowerPoint files yet. In PowerPoint, choose File, then Save As, then PDF. Then add that PDF here.';
    if (/\.key$/.test(n)) return 'We cannot open Keynote files yet. In Keynote, choose File, then Export To, then PDF. Then add that PDF here.';
    if (/^image\//.test(t) || /\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|svg)$/.test(n)) return 'We cannot read pictures. Export your whole deck as one PDF and add that.';
    if (/\.(docx?|pages|odp|odt)$/.test(n)) return 'We read decks as PDF only. Export yours as a PDF and add that.';
    return 'We read PDF files only. Export your deck as a PDF (in Google Slides: File, Download, PDF) and add that.';
  }
  // ---- Pictures of the slides (claude/plans/slide-pictures.md, founder 29 Nov) ---------------------------------------------
  // Made here, in the founder's own browser, after the upload: each page of the PDF drawn to a JPEG 1200 px wide (about 100 KB),
  // stored privately in deck-slides/<user id>/<report id>/<n>.jpg (only the owner can read them), and their count and sizes
  // saved on the report. pdf.js 6.5.438 (Apache-2.0, the published legacy build, our own copy) is loaded only when a file is
  // chosen. If anything fails (old browser, protected PDF, more than 40 pages) there are no pictures and nothing else changes.
  // The reading starts at once and never waits for the pictures; the report is drawn the moment it arrives, and the pictures
  // are put into the tiles when they are ready (PM review, 30 Nov).
  const PDFJS = '/assets/vendor/pdfjs-6.5.438/', SLIDES = { max: 40, width: 1200, quality: 0.72, again: 0.55, cap: 150 * 1024 };
  let pdfjs = null, PICS = {};
  const loadPdfjs = () => { if (!pdfjs) pdfjs = import(PDFJS + 'pdf.min.mjs').then((lib) => { lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; return lib; }).catch(() => { pdfjs = null; return null; }); return pdfjs; };
  const jpeg = (c, q) => new Promise((ok) => c.toBlob((b) => ok(b), 'image/jpeg', q));
  async function makeSlides(buf, reportId, uid, store) {
    let pdf = null; store = store || sb;
    try {
      const lib = await loadPdfjs(); if (!lib || !store) return null;
      pdf = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;
      if (!pdf.numPages || pdf.numPages > SLIDES.max) return null;
      const bytes = []; let w = 0, h = 0;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i), one = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: SLIDES.width / one.width });
        const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
        await page.render({ canvas: c, viewport: v, background: 'rgb(255,255,255)' }).promise;
        let blob = await jpeg(c, SLIDES.quality); if (blob && blob.size > SLIDES.cap) blob = await jpeg(c, SLIDES.again);
        if (!blob) return null;
        if (i === 1) { w = c.width; h = c.height; }
        const up = await store.storage.from('deck-slides').upload(`${uid}/${reportId}/${i}.jpg`, blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error && !/exists|duplicate/i.test(up.error.message || '')) return null;
        bytes.push(blob.size); page.cleanup(); c.width = c.height = 0;
      }
      const meta = { n: bytes.length, w, h, bytes, at: new Date().toISOString() };
      // saved through ready_slides_save: it sets `slides` only, on the founder's own report, once (PM review, 30 Nov)
      const saved = await store.rpc('ready_slides_save', { p_report: reportId, p_slides: meta });
      return saved.error || saved.data !== true ? null : meta;
    } catch (e) { return null; } finally { try { if (pdf) pdf.destroy(); } catch (e) {} }
  }
  // Short-lived signed addresses for one report's pictures (one hour), made when the report is drawn. None for older reports.
  async function slidePics(id, meta) {
    if (!sb || !id || !meta || !Number(meta.n)) return {};
    const own = (await sb.auth.getSession()).data; const uid = own && own.session && own.session.user.id;
    if (!uid) return {};
    const paths = Array.from({ length: Math.min(SLIDES.max, Number(meta.n)) }, (_, k) => `${uid}/${id}/${k + 1}.jpg`);
    try {
      const got = await sb.storage.from('deck-slides').createSignedUrls(paths, 3600);
      const out = {}; (got.data || []).forEach((x, k) => { if (x && x.signedUrl) out[k + 1] = x.signedUrl; });
      return out;
    } catch (e) { return {}; }
  }

  function pick(f) {
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { file = null; return say(notPdf(f)); }
    if (f.size > MAX) { file = null; return say('That file is over 20 MB. Export a smaller PDF.'); }
    file = f; say('');
    $('rd-dropb').textContent = f.name;
    $('rd-drops').textContent = (f.size / 1048576).toFixed(1) + ' MB · press to change';
    $('rd-drop').classList.add('rd-has');
    loadPdfjs();   // ready by the time the deck is sent
  }
  $('rd-file').addEventListener('change', (e) => pick(e.target.files && e.target.files[0]));
  const drop = $('rd-drop');
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('rd-over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('rd-over'); });
  drop.addEventListener('drop', (e) => pick(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]));
  $('rd-note').addEventListener('input', (e) => {
    const n = words(e.target.value);
    $('rd-count').textContent = n.toLocaleString('en-US') + ' / 1,000 words';
    $('rd-count').classList.toggle('rd-over', n > WORDS);
  });

  // The waiting steps (report redesign, step 2). The work is one request, so the steps are a clock: they advance on a
  // timer, the last one keeps pulsing until the result arrives. No bar, no percent, no countdown (build plan, rule 7).
  const STEP_MS = { wait: 14000, running: 26000 };
  function runSteps(ol, ms) {
    if (!ol) return () => {};
    const items = Array.from(ol.children);
    let i = 0, t = 0;
    const paint = () => items.forEach((li, k) => { li.className = k < i ? 'rr-done' : k === i ? 'rr-now' : ''; if (k === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
    paint();
    t = setInterval(() => { if (i < items.length - 1) { i++; paint(); } else clearInterval(t); }, ms);
    return () => clearInterval(t);
  }
  function tick() {   // the first wait: the card is drawn from copy.json, "Reading your deck"
    const R = window.RegretReport;
    if (R && T.wait) wait.innerHTML = '<div class="rr-page rr-waitp">' + R.stepsCard(T.wait, 'rd-waitc') + '</div>';
    clearInterval(timer);
    const stop = runSteps(wait.querySelector('.rr-steps'), DEMO ? 1200 : STEP_MS.wait);
    timer = { stop };
  }

  const WHY = { no_key: 'The model key is not set on this address yet.', model_no_credit: 'The model account has no credit. Nothing is wrong with your deck.', sign_in: 'Please sign in again.', not_configured: 'This address is not set up yet.', daily_limit: 'That is the limit for 24 hours. Nothing was charged. Try again tomorrow.', credits_unavailable: 'Credits cannot be checked right now. Nothing was charged. Try again in a minute.', deck_missing: 'We no longer have this deck: we keep the file for 30 days. Upload it again.' };
  const needMsg = (j, kind) => `You need ${(j && j.need) || COST[kind]} credits for this${j && typeof j.left === 'number' ? ' and have ' + j.left : ''}. Nothing was charged.`;
  async function run(id, token, slides) {
    show(wait); tick();
    let r = null, j = null;
    try {
      r = await fetch('/api/ready', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ id }) });
      j = await r.json();
    } catch (e) { j = null; }
    if (timer && timer.stop) timer.stop();
    if (!r || !r.ok || !j || !j.report) { show(up); return j && j.error === 'out_of_credits' ? say(needMsg(j, 'report'), true) : say(WHY[j && j.error] || 'Something went wrong reading the deck. Nothing was charged. Try again.'); }
    try { history.replaceState(null, '', '?report=' + encodeURIComponent(id)); } catch (e) {}
    PICS = {}; REPORT = id; draw(j.report); celebrate('report');   // no waiting for the pictures
    if (slides) slides.then(async (meta) => {   // when the pictures are ready (usually long before the report), into the tiles
      if (!meta || REPORT !== id) return;
      const got = await slidePics(id, meta);
      if (REPORT !== id || !Object.keys(got).length) return;
      PICS = got; putPics();
    });
  }
  // The pictures into the slide tiles already on the page, without drawing the report again (the reader may be scrolling).
  function putPics() {
    for (const [n, u] of Object.entries(PICS)) {
      const shot = res.querySelector(`.rr-tile[data-tile="s${n}"] .rr-shot`);
      if (!shot || shot.querySelector('img') || !/^https:\/\//.test(u)) continue;
      const img = document.createElement('img'); img.className = 'rr-thumb'; img.src = u; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      const ph = shot.querySelector('.rr-ph'); if (ph) ph.replaceWith(img); else shot.appendChild(img);
    }
  }

  // The deck's fingerprint: the same file always gives the same letters. It goes into the stored file's name, so the
  // same deck sent again is found among the founder's own reports (founder, 26 Nov: "you already sent us this deck. Here is the result").
  async function fingerprint(buf) {
    try {
      const d = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(d)).slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return ''; }
  }

  $('rd-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!sb) return say('This page is not connected.');
    if (!file) return say('Add your deck first.');
    const note = $('rd-note').value.trim();
    if (words(note) > WORDS) return say('Keep the text under 1,000 words.');
    const { data } = await sb.auth.getSession();
    const session = data && data.session;
    if (!session) { say('Sign in first. It takes a few seconds.'); return $('rd-signin').click(); }
    const go = $('rd-go'); go.disabled = true; say('Uploading…');
    const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80) || 'deck.pdf';
    // The deck is read into memory once and uploaded from that copy. A file picked from a cloud drive on a phone can be read
    // but then refused when the browser sends it from the original (27 Nov: three tries from an Android phone, the server saw
    // the preflight and never the upload). From memory the browser never goes back to the file.
    let buf = null;
    try { buf = await file.arrayBuffer(); } catch (e) { buf = null; }
    if (!buf) { go.disabled = false; return say('We could not read that file. Save it to your device, then add it again.'); }
    const mark = await fingerprint(buf);
    // Switched off (founder, 30 Nov: "it gives me the same result I already had without checking ... remove that feature for now"):
    // every upload is read fresh. Set SAME_DECK to true to bring the shortcut back.
    const SAME_DECK = false;
    if (SAME_DECK && mark) {   // the same deck again: no second reading, the saved report is shown
      const old = await sb.from('ready_reports').select('id,slides').eq('status', 'done').like('deck_path', session.user.id + '/' + mark + '-%').order('created_at', { ascending: false }).limit(1);
      const hit0 = old.data && old.data[0], seen = hit0 ? await viewReport(hit0.id, session.access_token) : null;
      const hit = seen ? { id: hit0.id, result: seen, slides: hit0.slides } : null;
      if (hit && hit.result) {
        go.disabled = false; say('');
        try { history.replaceState(null, '', '?report=' + encodeURIComponent(hit.id)); } catch (e) {}
        PICS = await slidePics(hit.id, hit.slides);
        REPORT = hit.id; return draw(hit.result, true);
      }
    }
    const path = session.user.id + '/' + (mark ? mark + '-' : '') + Date.now() + '-' + safe;
    const body = new Blob([buf], { type: 'application/pdf' });
    let upl = await sb.storage.from('decks').upload(path, body, { contentType: 'application/pdf', upsert: false });
    if (upl.error && !(upl.error.statusCode == 413 || upl.error.status == 413)) {  // a dropped connection often works the second time: one more go, quietly
      await new Promise((r) => setTimeout(r, 1500));
      upl = await sb.storage.from('decks').upload(path, body, { contentType: 'application/pdf', upsert: false });
      if (upl.error && /already exists|duplicate/i.test(upl.error.message || '')) upl = { error: null };  // the first go got through after all
    }
    if (upl.error) { go.disabled = false; return say(upl.error.statusCode == 413 || upl.error.status == 413 ? 'That file is too large. Export a smaller PDF.' : 'The upload did not go through. Check your connection and try again.'); }
    const ins = await sb.from('ready_reports').insert({ deck_path: path, deck_name: file.name.slice(0, 200), linkedin: $('rd-li').value.trim().slice(0, 200) || null, note: note || null }).select('id').single();
    go.disabled = false;
    if (ins.error || !ins.data) return say('Could not start the report. Try again.');
    say('');
    run(ins.data.id, session.access_token, makeSlides(buf, ins.data.id, session.user.id));   // the pictures are made while the report is read
  });

  const money = (n) => (n >= 1e6 ? '$' + (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : '$' + Math.round(n / 1e3) + 'K');
  const T = (C.copy && C.copy.ready_report) || {};   // the report's words (launch/copy.json, "ready_report")

  // The deck did not say where the company is based: the founder is asked, and the firms are picked again for that country
  // (founder, 26 Nov: "If he doesn't have a location, we can ask him or her"). Country names come from the browser.
  const CODES = 'US GB CA DE FR NL SE NO DK FI IE ES PT IT CH AT BE PL CZ EE LV LT UA RO BG GR TR IL AE SA IN PK SG ID VN TH MY PH JP KR CN HK TW AU NZ BR MX AR CL CO NG KE ZA EG GH'.split(' ');
  function whereBox(r) {
    if (r.research || !REPORT || DEMO || (r.company && r.company.country)) return '';
    let names; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { names = null; }
    const opts = CODES.map((c) => [c, names ? names.of(c) : c]).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
    return `<div class="rr-card rr-quietc rr-where"><label for="rd-cty" class="rr-body rr-b5">Your deck does not say where you are based. Where are you based?</label><select id="rd-cty"><option value="">Choose a country</option>${opts}</select><button type="button" class="rr-btn rr-btn2" id="rd-ctygo">Update the firms</button><span id="rd-ctymsg" class="rr-small" aria-live="polite"></span></div>`;
  }
  async function setCountry(r) {
    const c = $('rd-cty') && $('rd-cty').value, msg = $('rd-ctymsg');
    if (!c || !sb || !REPORT) return;
    const { data } = await sb.auth.getSession();
    if (!data || !data.session) return $('rd-signin').click();
    $('rd-ctygo').disabled = true; msg.textContent = 'Looking…';
    let out = null;
    try { const q = await fetch('/api/ready', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ id: REPORT, country: c }) }); out = q.ok ? await q.json() : null; } catch (e) { out = null; }
    if (!out || !out.report) { $('rd-ctygo').disabled = false; msg.textContent = 'That did not go through. Try again.'; return; }
    redraw(out.report);
  }

  // The full research: the one offer block's button. A research that was charged but stopped before it was saved
  // (r.research_paid) is finished by the same button, free.
  const PAID_MSG = `Your ${COST.research} credits for this research are already taken. Press to finish it: you will not be charged again.`;
  const WHYR = { no_key: 'The model key is not set on this address yet.', model_no_credit: 'The model account has no credit. Try again later.', sign_in: 'Please sign in again.', daily_limit: 'That is the limit for 24 hours. Nothing was charged. Try again tomorrow.', credits_unavailable: 'Credits cannot be checked right now. Nothing was charged. Try again in a minute.' };
  const fill = (s, v) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
  // A research that did not go through: a notice bar in the offer block's place (Round 3, 5a-5c). Out of credits opens the
  // plans pop-up as before; paid but unfinished is finished by the same button, free; anything else: nothing was charged.
  let NOTICE = null;
  function researchFailed(r, j) {
    stopRunning();
    const paid = (j && j.paid) || r.research_paid;
    NOTICE = j && j.error === 'out_of_credits' ? { kind: 'credits', left: typeof j.left === 'number' ? j.left : null, need: j.need || COST.research }
      : paid ? { kind: 'paid' } : { kind: 'failed', text: WHYR[j && j.error] || '' };
    if (paid) r.research_paid = r.research_paid || true;
    redraw(r, '#part2');   // the notice sits at the top of Part 2 (round 4)
    if (NOTICE.kind === 'credits' && !DEMO) plans();
  }
  // While the research runs, its seven steps take the offer block's place at the top of Part 2 and the menu entries being
  // worked on pulse (Round 3, 1a-1d; round 4 step 3). Each redraw brings Part 2's band into view.
  let RUNSTOP = null;
  function researching(r) {
    redraw(r, '#part2', { running: true });
    RUNSTOP = runSteps(res.querySelector('#offer .rr-steps'), DEMO ? 1200 : STEP_MS.running);
  }
  function stopRunning() { if (RUNSTOP) RUNSTOP(); RUNSTOP = null; }
  async function research(r) {
    if (DEMO) return demoResearch(r);
    if (!sb || !REPORT || !$('rd-buy')) return;
    const { data } = await sb.auth.getSession();
    if (!data || !data.session) return $('rd-signin').click();
    researching(r);
    let res2 = null, j = null;
    try {
      res2 = await fetch('/api/research', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ id: REPORT }) });
      j = await res2.json();
    } catch (e) { j = null; }
    if (!res2 || !res2.ok || !j || !j.research) return researchFailed(r, j);
    stopRunning();
    if (j.report && j.report.v === 3) { redraw(j.report, '#part2'); return celebrate('research'); }   // the firms opened with the research
    r.research = j.research; redraw(r, '#part2'); celebrate('research');
  }

  // The report as plain text with an instruction on top, for the founder to hand to an AI together with the deck
  // (founder, 26 Nov: "everyone should give it to AI. They will not change their pitch deck").
  const AI_ASK = 'Here is my pitch deck and its review from Regretamin. Rewrite my slides to fix every point marked REWRITE, slide by slide. Do not invent numbers, customers or facts. For the points marked EARN IT, do not rewrite anything: list them as things I still have to do, each with a first step.';
  function forAI(r) {
    const co = r.company || {}, L = [AI_ASK, '', `REVIEW OF: ${[co.name, co.stage, co.sector].filter(Boolean).join(', ')}`, `VERDICT: ${window.RegretReport.verdictOf(r, T)}${r.scores && r.scores.deck != null ? ' Deck score: ' + window.RegretReport.scoreText(r) + '/10.' : ''}`];
    const tag = (f) => (f.by === 'proof' ? 'EARN IT' : 'REWRITE');
    const flags = (title, list) => { if (!list.length) return; L.push('', title); list.forEach((f, i) => L.push(`${i + 1}. [${tag(f)}] ${f.what}${f.where ? ' (' + f.where + ')' : ''}. Why it matters: ${f.why} Fix: ${f.fix}`)); };
    if (r.v === 3 && r.next) L.push(window.RegretReport.nextTextOf(r, T));
    if (r.v === 3 && r.read) L.push(`HOW YOU READ MY DECK: ${window.RegretReport.blurbText(r)} Stage: ${r.read.stage_read || ''}. Sectors: ${(r.read.sectors || []).join(', ')}.`);
    if (r.v === 3 && r.checks && r.checks.ask && r.checks.ask.text) L.push(`MY ASK: ${r.checks.ask.text}`);
    if (r.v === 3 && r.checks && r.checks.stage) L.push(`MY STAGE: investors will read it as ${r.checks.stage.reads}. ${r.checks.stage.why || ''}`);
    if (r.lead) L.push('', `LEAD WITH THIS: ${r.lead.text}${r.lead.where ? ' (' + r.lead.where + ')' : ''}`);
    if ((r.special || []).length) { L.push('', 'SPECIAL IN MY FIELD (keep and move up):'); r.special.forEach((x) => L.push(`- ${x.what}${x.where ? ' (' + x.where + ')' : ''}`)); }
    if ((r.good || []).length) { L.push('', 'WHAT IS GOOD (keep):'); r.good.forEach((g) => L.push(`- ${g.what}${g.where ? ' (' + g.where + ')' : ''}`)); }
    flags('RED FLAGS (fix first):', r.reds || []); flags('IMPROVE:', r.yellows || []);
    const x = r.research;
    if (x && (x.competitors || []).length) { L.push('', 'COMPETITORS AND WHAT TO SAY ABOUT EACH:'); x.competitors.forEach((c) => L.push(`- ${c.name}: ${c.what}${c.move ? ' My answer: ' + c.move : ''}`)); }
    if (x && x.rounds && (x.rounds.line || x.rounds.n)) L.push('', `MY ASK: ${[window.RegretReport.askCountText(r, T), x.rounds.line || ''].filter(Boolean).join(' ')}`);
    return L.join('\n');
  }

  // Feedback: the box under the closing note. The text is saved in the column `good` of ready_feedback, as before;
  // `missing` and `wrong` stay empty. The box shows only once its table answers.
  async function feedback() {
    const box = $('rd-fb'); if (!box) return;
    const t = $('rd-fbt'), go = $('rd-fbgo'), msg = $('rd-fbmsg');
    if (!DEMO) { if (!sb) { box.hidden = true; return; } const probe = await sb.from('ready_feedback').select('id').limit(1); if (probe.error) { box.hidden = true; return; } }
    go.addEventListener('click', async () => {
      const row = { report_id: REPORT, good: t.value.trim().slice(0, 4000) || null };
      if (!row.good) { t.focus(); return; }
      go.disabled = true;
      const ins = DEMO ? { error: null } : await sb.from('ready_feedback').insert(row);
      if (ins.error) { go.disabled = false; msg.textContent = T.closing.fail; return; }
      box.innerHTML = `<p class="rr-body rr-b5">${esc(T.closing.thanks)}</p>`;
    });
  }

  // The deck strip: a tile picks the slide shown in the card below; the side arrows pick the previous / next slide (round 4,
  // 29 Nov), disabled at the ends. The strip scrolls only as far as needed to keep the chosen tile in view; the page does not move.
  function keepInView(strip, li, smooth) {
    const l = li.offsetLeft - strip.offsetLeft, r = l + li.offsetWidth, pad = 8;
    let to = null;
    if (l - pad < strip.scrollLeft) to = l - pad; else if (r + pad > strip.scrollLeft + strip.clientWidth) to = r + pad - strip.clientWidth;
    if (to == null) return;
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({ left: Math.max(0, to), behavior: smooth && !still ? 'smooth' : 'auto' });
  }
  function pickTile(key, focus) {
    const strip = res.querySelector('.rr-strip'); if (!strip) return;
    const tiles = Array.from(strip.querySelectorAll('.rr-tile')), i = tiles.findIndex((b) => b.dataset.tile === key); if (i < 0) return;
    for (const p of res.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== key;
    tiles.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    res.querySelectorAll('[data-step]').forEach((b) => { b.disabled = Number(b.dataset.step) < 0 ? i === 0 : i === tiles.length - 1; });
    keepInView(strip, tiles[i].parentNode, true);
    if (focus) tiles[i].focus({ preventScroll: true });
  }
  function bindDeck() {
    const strip = res.querySelector('.rr-strip'); if (!strip) return;
    const tiles = () => Array.from(strip.querySelectorAll('.rr-tile'));
    const at = () => tiles().findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    tiles().forEach((b) => b.addEventListener('click', () => pickTile(b.dataset.tile)));
    res.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { const ts = tiles(), n = ts[at() + Number(b.dataset.step)]; if (n) pickTile(n.dataset.tile); }));
    const sel = strip.querySelector('[aria-pressed="true"]');
    if (sel) keepInView(strip, sel.parentNode, false);
    strip.addEventListener('keydown', (e) => {   // left and right arrow keys move along the strip
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const ts = tiles(), i = ts.indexOf(document.activeElement); if (i < 0) return;
      const n = ts[Math.max(0, Math.min(ts.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]; e.preventDefault(); pickTile(n.dataset.tile, true);
    });
  }
  // The left menu marks the section on screen.
  let spy = null;
  function bindMenu() {
    if (spy) spy.disconnect();
    if (!('IntersectionObserver' in window)) return;
    const links = new Map(Array.from(res.querySelectorAll('.rr-mi')).map((a) => [a.getAttribute('href').slice(1), a]));
    spy = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!vis) return;
      links.forEach((a, id) => { if (id === vis.target.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    }, { rootMargin: '-15% 0px -70% 0px' });
    links.forEach((a, id) => { const s = document.getElementById(id); if (s) spy.observe(s); });
  }

  // The bottom-sheet menu on a phone (Round 3, 6e): opens from "Sections", closes on a choice, the close button, Escape or a tap
  // outside; focus goes into the sheet, stays there, and returns to the button.
  function bindSheet() {
    const btn = $('rd-sections'), bg = $('rd-bsheet');
    if (!btn || !bg) return;
    const sheet = bg.querySelector('.rr-bsheet');
    const focusables = () => Array.from(sheet.querySelectorAll('a[href],button:not([disabled])'));
    const close = (back) => { bg.classList.remove('rr-on'); bg.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('keydown', key, true); if (back) btn.focus({ preventScroll: true }); };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key !== 'Tab') return;
      const f = focusables(), i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    };
    btn.addEventListener('click', () => {
      bg.hidden = false; btn.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(() => bg.classList.add('rr-on'));
      const f = focusables(); (f[1] || f[0]).focus({ preventScroll: true });
      document.addEventListener('keydown', key, true);
    });
    $('rd-bsheetx').addEventListener('click', () => close(true));
    bg.addEventListener('click', (e) => { if (e.target === bg) close(true); });
    sheet.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', () => close(false)));
  }

  // Download PDF saves a .pdf file (PM, 29 Nov): the text-only document "PDF 2 · By priority" (ready-report.js, pdfDoc), made in
  // the browser by pdfmake 0.2.23 (MIT; our own copy, /assets/vendor, 1.4 MB, about 570 KB compressed), loaded only when the
  // button is pressed. Geist and Geist Mono come from /assets/fonts (the files the share card already uses) and are embedded. No server, no upload: the report
  // already on the page is all it uses. If the tool or the fonts cannot load, the browser's print box opens on the same document.
  const PDFLIB = '/assets/vendor/pdfmake-0.2.23.min.js', FONTS = '/assets/fonts/';
  let pdfLib = null;
  function loadPdfLib() {
    if (window.pdfMake) return Promise.resolve(window.pdfMake);
    if (!pdfLib) pdfLib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = PDFLIB; s.async = true; s.onload = () => (window.pdfMake ? ok(window.pdfMake) : no(new Error('pdfmake'))); s.onerror = () => { pdfLib = null; no(new Error('pdfmake')); }; document.head.appendChild(s); });
    return pdfLib;
  }
  async function savePdf(r, btn) {
    const R = window.RegretReport;
    if (!R || !R.pdfDoc) return printPdf(r);
    const label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = (T.pdfdoc && T.pdfdoc.busy) || label; }
    try {
      const pm = await loadPdfLib();
      const at = location.origin + FONTS;
      pm.fonts = { Geist: { normal: at + 'Geist-Regular.ttf', bold: at + 'Geist-SemiBold.ttf', italics: at + 'Geist-Regular.ttf', bolditalics: at + 'Geist-SemiBold.ttf' },
        GeistMono: { normal: at + 'GeistMono-Regular.ttf', bold: at + 'GeistMono-Regular.ttf', italics: at + 'GeistMono-Regular.ttf', bolditalics: at + 'GeistMono-Regular.ttf' } };
      const now = new Date().toISOString();
      await new Promise((ok, no) => { try { pm.createPdf(R.pdfDoc(r, { copy: T, date: now })).download(R.pdfName(r, now), ok); } catch (e) { no(e); } setTimeout(ok, 20000); });
    } catch (e) {
      printPdf(r);   // the print box, on the same document
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }
  function printPdf(r) {
    const R = window.RegretReport; if (!R || !R.renderPdf) return window.print();
    const html = R.renderPdf(r, { copy: T, date: new Date().toISOString() });
    const old = document.getElementById('rd-pdff'); if (old) old.remove();
    const f = document.createElement('iframe');
    f.id = 'rd-pdff'; f.title = 'PDF'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    const doc = f.contentWindow.document; doc.open(); doc.write(html); doc.close();
    const title = document.title, go = () => {
      document.title = doc.title;   // the file name the browser suggests
      const done = () => { document.title = title; };
      f.contentWindow.addEventListener('afterprint', done, { once: true });
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.print(); }
      setTimeout(done, 1000);
    };
    (doc.fonts && doc.fonts.ready ? Promise.race([doc.fonts.ready, new Promise((ok) => setTimeout(ok, 1500))]) : Promise.resolve()).then(() => setTimeout(go, 50));
  }

  let SAME = false;
  function redraw(r, to, extra) { const y = window.scrollY; draw(r, SAME, true, extra); if (to && $(to.slice(1))) $(to.slice(1)).scrollIntoView({ block: 'start' }); else window.scrollTo(0, y); }
  function draw(r, same, keep, extra) {
    if (!keep) NOTICE = null;
    SAME = !!same;
    const R = window.RegretReport;
    if (!R) { res.innerHTML = '<p>The report could not be drawn. Refresh the page.</p>'; return show(res); }
    res.innerHTML = '<p class="rd-made"><img src="/logo.svg" alt="">Made with Regretamin · regretamin.com</p>'   // shown only in the PDF (founder, 26 Nov)
      + R.render(r, { copy: T, same: same ? 'You already sent us this deck. Here is the result.' : '', where: whereBox(r), canResearch: !!REPORT || DEMO, paidMsg: PAID_MSG, photoAlt: (((C.copy || {}).site || {}).pricing || {}).photo_alt, notice: NOTICE, pics: PICS, ...(extra || {}) });
    if (!keep) show(res); else { for (const s of [up, wait]) s.hidden = true; res.hidden = false; }
    bindDeck(); bindMenu(); bindSheet();
    $('rd-pdf').addEventListener('click', (e) => savePdf(r, e.currentTarget));
    $('rd-ai').addEventListener('click', async () => { const b = $('rd-ai'); try { await navigator.clipboard.writeText(forAI(r)); b.textContent = T.ai_done; } catch (e) { b.textContent = T.ai_fail; } setTimeout(() => { b.textContent = T.ai; }, 1800); });
    if ($('rd-ctygo')) $('rd-ctygo').addEventListener('click', () => setCountry(r));
    feedback();
    if ($('rd-buy')) $('rd-buy').addEventListener('click', () => { NOTICE = null; research(r); });
    if ($('rd-topup')) $('rd-topup').addEventListener('click', () => (DEMO ? null : plans()));
    $('rd-again').addEventListener('click', () => { try { history.replaceState(null, '', location.pathname); } catch (e) {} show(up); });
  }

  // ---- "Your report is ready." / "Your research is ready." (Round 3, hand-over) ---------------------------------------------
  // The result is already on the page underneath. The page dims, the pop-up springs in, and a burst goes off: a party popper
  // from the pop-up and two cannons from the bottom corners, pieces flipping as they fall. Gold coins for the report, green
  // banknotes for the research. The button, Escape or a click anywhere closes it, and focus goes back where it was.
  // Reduced motion: no burst and no spring; the pop-up simply appears.
  const still = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function celebrate(kind) {
    const words = (T.ready || {})[kind] || {};
    if (!words.h) return;
    const back = document.activeElement;
    const veil = document.createElement('div');
    veil.className = 'rr-veil' + (still() ? ' rr-still' : '');
    veil.innerHTML = `<div class="rr-pop" role="dialog" aria-modal="true" aria-labelledby="rr-poph"><span class="rr-ibox rr-ibg" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="#FFFFFF" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9.5l3.5 3.5 7.5-8"/></svg></span>`
      + `<h2 class="rr-h2" id="rr-poph">${esc(words.h)}</h2><button type="button" class="rr-btn">${esc(words.btn)}</button></div>`;
    document.body.appendChild(veil);
    const btn = veil.querySelector('button'), pop = veil.querySelector('.rr-pop');
    let canvas = null, stopBurst = () => {};
    const close = () => {
      stopBurst(); veil.remove(); document.removeEventListener('keydown', key, true);
      const goal = kind === 'research' ? $('comp') : $('next');
      if (back && back !== document.body && document.contains(back)) back.focus({ preventScroll: true });
      else if (goal) { goal.setAttribute('tabindex', '-1'); goal.focus({ preventScroll: true }); }
    };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') { e.preventDefault(); btn.focus(); } };   // focus stays in the pop-up
    document.addEventListener('keydown', key, true);
    veil.addEventListener('click', close);
    requestAnimationFrame(() => { veil.classList.add('rr-on'); btn.focus({ preventScroll: true }); });
    if (!still()) { canvas = document.createElement('canvas'); canvas.className = 'rr-burst'; canvas.setAttribute('aria-hidden', 'true'); veil.appendChild(canvas); stopBurst = burst(canvas, pop, kind === 'research' ? 'note' : 'coin'); }
  }
  // The burst: one pass, about three seconds, drawn on a canvas over the page. Pieces spin about their long axis as they fall.
  function burst(canvas, from, piece) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; const g = canvas.getContext('2d'); g.scale(dpr, dpr);
    const box = from.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + 10;
    const rnd = (a, b) => a + Math.random() * (b - a), bits = [];
    const add = (x, y, ang, spread, speed, n) => { for (let i = 0; i < n; i++) { const a = ang + rnd(-spread, spread), v = rnd(speed * 0.6, speed); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(0, 6.28), vr: rnd(-0.2, 0.2), f: rnd(0, 6.28), vf: rnd(0.12, 0.3), s: rnd(0.8, 1.2) }); } };
    add(cx, cy, -Math.PI / 2, 1.2, 15, 46);                       // the party popper, from the pop-up
    add(0, H, -Math.PI / 3, 0.35, 24, 40); add(W, H, -2 * Math.PI / 3, 0.35, 24, 40);   // two cannons, bottom corners
    const coin = (b) => { const w = 13 * b.s * Math.abs(Math.cos(b.f)); g.fillStyle = Math.cos(b.f) > 0 ? '#E8B21E' : '#C8920E'; g.beginPath(); g.ellipse(0, 0, Math.max(1, w), 13 * b.s, 0, 0, 6.29); g.fill(); g.strokeStyle = '#9A6B05'; g.lineWidth = 1.2; g.stroke(); };
    const note = (b) => { const w = 30 * b.s, h = 15 * b.s * Math.abs(Math.cos(b.f)); g.fillStyle = Math.cos(b.f) > 0 ? '#2E9E62' : '#0A6B43'; g.fillRect(-w / 2, -h / 2, w, Math.max(1, h)); if (h > 6) { g.fillStyle = '#E2F6EC'; g.font = `600 ${Math.round(h * 0.7)}px Geist, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 0, 1); } };
    const t0 = performance.now(); let raf = 0;
    const frame = (now) => {
      g.clearRect(0, 0, W, H);
      for (const b of bits) { b.vy += 0.45; b.vx *= 0.99; b.vy *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr; b.f += b.vf;
        g.save(); g.translate(b.x, b.y); g.rotate(b.r); (piece === 'coin' ? coin : note)(b); g.restore(); }
      if (now - t0 < 3800 && bits.some((b) => b.y < H + 40)) raf = requestAnimationFrame(frame); else canvas.remove();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }

  window.REGRET_READY_SLIDES = makeSlides;   // for tests (with a stand-in store)
  window.REGRET_READY_DRAW = draw; window.REGRET_READY_AI = forAI;  // for tests and design checks

  // Invented examples for checking the page: /ready/?demo=<name>, on preview addresses (*.pages.dev) only. Never on
  // regretamin.com: the server answers 404 there too (functions/api/ready-demo.js). No sign-in, no credits, nothing saved.
  const DEMO_HOST = /\.pages\.dev$/i.test(location.hostname) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  let DEMO = null;
  async function demoResearch(r) {
    researching(r);
    const a = DEMO && DEMO.after;
    if (a && a.error === 'running') return;   // this example keeps running: the last step pulses
    await new Promise((ok) => setTimeout(ok, a && a.report ? 9000 : 2500));
    if (a && a.report) { stopRunning(); redraw(a.report, '#part2'); return celebrate('research'); }
    researchFailed(r, a ? { error: a.error, paid: r.research_paid, need: COST.research, left: 4 } : null);
  }
  // Invented slide pictures for the demo pages, drawn here: no real deck is ever used for a demo (slide-pictures.md).
  function demoPics(r) {
    const out = {}, n = Math.min(SLIDES.max, Number((r.company || {}).slides) || 10), name = String((r.company || {}).name || 'Example');
    const tones = ['#0A6B43', '#F0861E', '#1F4FBF', '#B42318', '#10201C'];
    for (let i = 1; i <= n; i++) {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 675; const g = c.getContext('2d');
      g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 1200, 675);
      g.fillStyle = tones[i % tones.length]; g.fillRect(0, 0, 1200, 14);
      g.fillStyle = '#5F6F6A'; g.font = '500 26px Geist, sans-serif'; g.fillText(name.toUpperCase() + '  \u00b7  ' + i + ' / ' + n, 72, 90);
      g.fillStyle = '#10201C'; g.font = '600 64px Geist, sans-serif'; g.fillText('Example slide ' + i, 72, 190);
      g.fillStyle = '#DDE6E2'; for (let k = 0; k < 4; k++) g.fillRect(72, 260 + k * 48, 520 - k * 70, 18);
      g.fillStyle = tones[(i + 2) % tones.length]; for (let k = 0; k < 5; k++) { const h = 60 + ((i * 37 + k * 53) % 220); g.fillRect(720 + k * 84, 560 - h, 56, h); }
      out[i] = c.toDataURL('image/jpeg', 0.7);
    }
    return out;
  }
  async function openDemo(name) {
    let j = null;
    try { const q = await fetch('/api/ready-demo?name=' + encodeURIComponent(name)); j = q.ok ? await q.json() : null; } catch (e) { j = null; }
    if (!j || !j.report) return;
    DEMO = j; REPORT = null;
    PICS = j.pics ? demoPics(j.report) : {};
    if (new URLSearchParams(location.search).get('pdf') === 'show' && window.RegretReport) {   // review the PDF document itself on a preview
      document.open(); document.write(window.RegretReport.renderPdf(j.report, { copy: T, date: new Date().toISOString() })); document.close(); return;
    }
    if (j.wait) { show(wait); tick(); setTimeout(() => { if (timer && timer.stop) timer.stop(); draw(j.report); celebrate('report'); }, 9500); return; }   // the first wait, then the report
    draw(j.report);
  }

  // A saved report is read through /api/ready-view, which leaves out the firm groups the page does not show (29 Nov 15:04).
  async function viewReport(id, token) {
    try { const q = await fetch('/api/ready-view', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ id }) }); const j = q.ok ? await q.json() : null; return j && j.report ? j.report : null; } catch (e) { return null; }
  }
  // A saved report opens by its address: /ready/?report=<id>
  (async function open() {
    const q = new URLSearchParams(location.search), demo = q.get('demo');
    if (demo && DEMO_HOST && /^[a-z0-9-]{1,40}$/.test(demo)) return openDemo(demo);
    const id = q.get('report');
    if (!sb || !id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    const { data } = await sb.auth.getSession();
    if (!data || !data.session) return;
    // the report through /api/ready-view (29 Nov 15:04); the pictures' list from the founder's own row
    const [result, meta] = await Promise.all([viewReport(id, data.session.access_token), sb.from('ready_reports').select('slides').eq('id', id).maybeSingle().then((g) => (g.data ? g.data.slides : null), () => null)]);
    if (result) { PICS = await slidePics(id, meta); REPORT = id; draw(result); if (q.get('pdf')) setTimeout(() => savePdf(result, $('rd-pdf')), 600); try { history.replaceState(null, '', '?report=' + encodeURIComponent(id)); } catch (e) {} }   // "Download PDF" on My score: the file, once (a reload does not download again)
  })();
})();
