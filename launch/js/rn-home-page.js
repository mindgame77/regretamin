/* The new home page's controller (onboarding step 3): the deck box, sign-in, extra information and the reading screen.
   Rules it keeps (founder, 2 Dec): a dropped file stays in THIS browser until there is a sign-in (a copy in the browser's own storage, so
   it survives the trip to Google or the email link; it expires after a day); nothing is uploaded, stored or read before there is an
   account; a link is only kept as text until sign-in and fetched by the server afterwards (/api/report-link: a PDF, 20 MB, public address);
   PDF only. After sign-in: extra information, then the file goes to the private decks bucket, the report row is made, /api/report reads it,
   and the page follows its progress until the report is ready. The report opens on /report-new/. Nothing here touches the live pages. */
(function () {
  const C = window.REGRET || {};
  const sb = C.url && C.key && window.supabase ? window.supabase.createClient(C.url, C.key) : null;
  const RN = window.RN, H = window.RNHome;
  const read = (id) => { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  const SITE = read('rn-words') || { words: {} }, HOME = read('rn-home') || { words: {}, stats: {} };
  const W = Object.assign({}, SITE.words, HOME.words);
  // The numbers. First /api/home-counts: all four counts and how many were added in the last 7 days (database function v2_home_counts,
  // kept 15 minutes; project doc claude/home-counts.md). If that cannot be read, deals come from the map's own headline answer (the map's firm count is not all our firms: it is left out).
  // A number that could not be read stays empty and the page shows the line without it. Never a made-up number.
  const STATS = JSON.parse(JSON.stringify(HOME.stats));
  const whole = (v) => Number.isInteger(v) && v > 0;
  async function loadStats() {
    try {
      const q = await fetch('/api/home-counts');
      const j = q.ok ? await q.json() : null;
      if (j) ['deals', 'firms', 'startups', 'cases'].forEach((k) => { const c = j[k] || {}; if (whole(c.n)) { STATS[k].n = c.n; if (whole(c.week)) STATS[k].d = c.week; } });
    } catch (e) { /* the fallback below */ }
    if (whole(STATS.deals.n)) return;
    if (!sb) return;
    try {
      let r = await sb.rpc('v2_map_cached', { p_key: 'summary' });
      if (r.error || !r.data) r = await sb.rpc('v2_map_summary', {});
      const t = r && !r.error && r.data && r.data.totals && r.data.totals.world;
      if (t && whole(t.deals) && !whole(STATS.deals.n)) STATS.deals.n = t.deals;
    } catch (e) { /* no numbers, no made-up numbers */ }
  }
  const root = document.getElementById('rn-root'), head = document.getElementById('rn-hd');
  const BACK = location.origin + '/?resume=1';
  const DAY = 24 * 3600 * 1000;

  // ---- the browser's own hold (IndexedDB): the dropped file or the link, until sign-in -------------------------------------------
  const idb = () => new Promise((ok, no) => {
    if (!window.indexedDB) return no(new Error('no storage'));
    const r = indexedDB.open('rn-home', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('hold');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  // A small note that a deck was dropped before the trip to sign in. Coming back with no note means the visitor only signed in (the header's
  // Sign in): that is not a lost file. Coming back with the note but without the file is.
  const mark = (on) => { try { if (on) localStorage.setItem('rn-deck', String(Date.now())); else localStorage.removeItem('rn-deck'); } catch (e) {} };
  const marked = () => { try { const t = Number(localStorage.getItem('rn-deck')); return t > 0 && Date.now() - t < DAY; } catch (e) { return false; } };
  // Sign-in is one screen for the whole site (founder, 3 Dec): another page sends the visitor here with ?signin=1&next=<its own address>, and
  // after the sign-in the visitor goes back there. `next` is only ever a path on this site. The friend's invite code and the visit's source go
  // with a new account, as the old sign-in card sent them (the database reads them in redeem_invite and the admin numbers).
  const NEXT = 'rn-next', INV = 'regretamin.invite';
  const okNext = (p) => typeof p === 'string' && p.length > 1 && p.length < 300 && /^\/(?![/\\])[^\s\\]*$/.test(p);
  const keepNext = (p) => { try { if (p) localStorage.setItem(NEXT, JSON.stringify({ p, t: Date.now() })); else localStorage.removeItem(NEXT); } catch (e) {} };
  const takeNext = () => { try { const v = JSON.parse(localStorage.getItem(NEXT) || 'null'); localStorage.removeItem(NEXT); return v && okNext(v.p) && Date.now() - v.t < 30 * 60 * 1000 ? v.p : null; } catch (e) { return null; } };
  (() => { const c = (new URLSearchParams(location.search).get('i') || '').toUpperCase(); if (/^[A-Z0-9]{4,12}$/.test(c)) { try { localStorage.setItem(INV, JSON.stringify({ c, t: Date.now() })); } catch (e) {} } })();
  const invite = () => { try { const v = JSON.parse(localStorage.getItem(INV) || 'null'); return v && Date.now() - v.t < 30 * 864e5 ? String(v.c) : ''; } catch (e) { return ''; } };
  const source = () => { try { const j = JSON.parse(sessionStorage.getItem('rg.src') || 'null'); if (j && j.src) return j; } catch (e) {} return window.REGRET_SRC || {}; };
  const hold = {
    async put(v) { mark(true); keepNext(null); try { const d = await idb(); await new Promise((ok, no) => { const t = d.transaction('hold', 'readwrite'); t.objectStore('hold').put(Object.assign({ at: Date.now() }, v), 'deck'); t.oncomplete = ok; t.onerror = () => no(t.error); }); return true; } catch (e) { return false; } },
    async get() { try { const d = await idb(); const v = await new Promise((ok, no) => { const q = d.transaction('hold').objectStore('hold').get('deck'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); if (v && Date.now() - v.at > DAY) { await hold.clear(); return null; } return v || null; } catch (e) { return null; } },
    async clear() { mark(false); try { const d = await idb(); await new Promise((ok) => { const t = d.transaction('hold', 'readwrite'); t.objectStore('hold').delete('deck'); t.oncomplete = ok; t.onerror = ok; }); } catch (e) {} },
  };
  // When the browser cannot keep the file over the trip, it is kept in memory only: it is lost when the page goes to Google.
  let mem = null;

  // The LinkedIn tab (founder, 19 Dec): the file is read here, in the browser, by the same code the Investors page uses
  // (people-you-know.js, loaded only when the tab is used). The rows wait in this browser through sign-in, like a deck does, and the
  // Investors page saves them and shows "Investors I know". Nothing about the connections is sent before sign-in.
  const LI_TO = '/investors/#iknow';
  let pykLoad = null;
  const pyk = () => pykLoad || (pykLoad = new Promise((ok, no) => {
    if (window.PYK && window.PYK.readFile) return ok(window.PYK);
    const el = document.createElement('script'); el.src = '/people-you-know.js'; el.onload = () => (window.PYK && window.PYK.readFile ? ok(window.PYK) : no(new Error('no reader'))); el.onerror = () => no(new Error('no reader'));
    document.head.appendChild(el);
  }).catch((e) => { pykLoad = null; throw e; }));
  const S = { tab: 'pdf', file: null, li: null, link: '', error: null, kind: 'in' };   // sign in comes first, sign up second (handoff)
  const say = (html) => { root.innerHTML = html; };
  // The reading screen moves (a sliding bar, a spinning ring on the lines being worked on), so it must not be redrawn on every look at the
  // progress: that would restart every animation. Only the lines whose state changed are replaced.
  const sayReading = (job) => {
    const html = H.reading(W, STATS, job), cur = root.querySelector('.rh-steps');
    if (!cur) return say(html);
    const tmp = document.createElement('div'); tmp.innerHTML = html;
    const a = cur.children, b = tmp.querySelectorAll('.rh-s');
    if (a.length !== b.length) return say(html);
    for (let i = 0; i < b.length; i += 1) if (a[i].outerHTML !== b[i].outerHTML) a[i].replaceWith(b[i]);
  };
  const $ = (sel) => root.querySelector(sel);
  const err = (key) => { const e = $('#rh-err'); if (e) { e.textContent = key ? (W[key] || key) : ''; e.hidden = !key; } };

  // ---- the home page ---------------------------------------------------------------------------------------------------------
  let OPEN = true;   // false when /api/report-status says the report is switched off: the box then takes nothing
  async function loadOpen() {
    try { const q = await fetch('/api/report-status', { cache: 'no-store' }); const j = q.ok ? await q.json() : null; if (j && j.open === false) OPEN = false; } catch (e) { /* unknown: the box stays, /api/report still decides */ }
  }
  function showHome() {
    say(H.home(W, STATS, { closed: !OPEN, tab: S.tab, file: S.file && { name: S.file.name, size: S.file.size }, li: S.li && { name: S.li.name, count: S.li.rows.length }, error: S.error, photo: C.photo }));
    S.error = null;
    const drop = $('#rh-drop'), pick = $('#rh-pick'), inp = $('#rh-file');
    root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.tab === 'li' ? 'li' : 'pdf'; if (S.tab === 'li') pyk().catch(() => {}); showHome(); }));
    const how = $('#rh-how'); if (how) how.addEventListener('click', (e) => { e.stopPropagation(); pyk().then((P) => P.howTo()).catch(() => {}); });
    if (drop) {
      const takeLi = async (f) => {
        let rows = null;
        try { rows = await (await pyk()).readFile(f); } catch (e) { rows = null; }
        if (!rows || !rows.length) {
          // recorded for the Analytics page (founder, 22 Dec 2026): a wrong file on the home page, with no account and no file content
          try { if (sb) Promise.resolve(sb.rpc('li_upload_try', { p_place: 'home', p_result: 'wrong' })).catch(() => {}); } catch (e) { /* never in the way */ }
          S.li = null; return fail('err_li_file', backToBox('li'));
        }
        S.li = { name: f.name || 'LinkedIn connections', rows: rows }; showHome();
      };
      const take = S.tab === 'li' ? takeLi : (f) => { const bad = H.checkFile(f); if (bad) { S.file = null; return fail(bad, backToBox('pdf')); } S.file = f; showHome(); };
      if (pick) pick.addEventListener('click', (e) => { e.stopPropagation(); inp.click(); });
      drop.addEventListener('click', () => inp.click());
      drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
      inp.addEventListener('change', () => { if (inp.files[0]) take(inp.files[0]); });
      ['dragenter', 'dragover'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) take(f); });
    }
    if (!OPEN) return;
    $('#rh-check').addEventListener('click', onCheck);
    const l = $('#rh-link'); if (l) l.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onCheck(); } });
  }

  // The first bytes are looked at here, in the browser, on the founder's own machine: this is not reading the deck, only telling a PDF from a renamed file.
  async function onCheck() {
    if (S.tab === 'pdf') {
      const bad = H.checkFile(S.file);
      if (bad) return fail(bad, backToBox('pdf'));
      let head5 = null; try { head5 = new Uint8Array(await S.file.slice(0, 5).arrayBuffer()); } catch (e) { head5 = null; }
      if (!head5) return fail('err_unreadable', backToBox('pdf'));
      if (!H.isPdfBytes(head5)) return fail('err_not_pdf', backToBox('pdf'));
      mem = { kind: 'file', file: S.file };
      await hold.put({ kind: 'file', file: S.file, name: S.file.name, size: S.file.size });
    } else {
      if (!S.li) return fail('err_li_none', backToBox('li'));
      mem = { kind: 'li', rows: S.li.rows };
      await hold.put({ kind: 'li', rows: S.li.rows, name: S.li.name });
      const ses = await session();
      if (ses) return location.assign(LI_TO);          // signed in already: the Investors page takes the held rows
      return showAuth(S.kind);
    }
    next();
  }

  // ---- after the drop: sign in if there is no account, then the extra information, then the reading ---------------------------------
  async function session() { if (!sb) return null; const r = await sb.auth.getSession(); return r.data && r.data.session; }
  async function next() {
    const ses = await session();
    if (!ses) return showAuth(S.kind);
    showExtra(ses);
  }
  function showAuth(kind) {
    S.kind = kind; say(H.auth(W, kind, { invited: kind === 'up' && !!invite() }));
    $('#rh-swap').addEventListener('click', (e) => { e.preventDefault(); showAuth(kind === 'up' ? 'in' : 'up'); });
    $('#rh-google').addEventListener('click', async () => {
      if (!sb) return err('err_off');
      const r = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: BACK } });
      if (r.error) err('err_upload');
    });
    $('#rh-auth').addEventListener('submit', async (e) => {
      e.preventDefault();
      const mail = $('#rh-email').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) return err('email_bad');
      const b = $('#rh-mail'); b.disabled = true;
      const sr = source();
      const r = await sb.auth.signInWithOtp({ email: mail, options: { emailRedirectTo: BACK, data: { src: sr.src || '', code: sr.code || invite() || '' } } });   // an email we do not know yet gets its account, as on the live sign-in: no dead end on either screen
      b.disabled = false;
      // Asked twice within a minute: the sign-in service refuses the second e-mail ("you can only request this after N seconds"). A link
      // was just sent, so the page says so (founder, 4 Dec: it said "The upload did not go through. Check your connection", which was wrong).
      const tooSoon = r.error && (r.error.status === 429 || r.error.code === 'over_email_send_rate_limit' || /only request this after|rate limit/i.test(r.error.message || ''));
      if (r.error && !tooSoon) return err(kind === 'in' && /signups? not allowed|not found/i.test(r.error.message || '') ? 'no_such_account' : 'err_upload');
      say(H.mail(W, mail));
      $('#rh-other').addEventListener('click', () => showAuth(kind));
    });
  }
  function showExtra(ses) {
    say(H.extra(W, {}));
    $('#rh-extra').addEventListener('submit', async (e) => {
      e.preventDefault();
      const note = $('#rh-note').value.trim();
      if (H.words(note) > 1000) return err('note_long');
      const go = $('#rh-cont'); go.disabled = true;
      await run(ses, { linkedin: $('#rh-li').value.trim().slice(0, 200) || null, note: note || null }, () => { go.disabled = false; });
    });
  }

  // ---- the reading: upload, make the row, start the job, follow its progress, open the report -------------------------------------
  const fingerprint = async (buf) => { try { const d = await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(d).slice(0, 16)).map((b) => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return ''; } };
  const PDFJS = '/assets/vendor/pdfjs-6.5.438/', SL = { max: 40, width: 1200, quality: 0.72, again: 0.55, cap: 150 * 1024 };
  let pdfjs = null;
  const loadPdfjs = () => { if (!pdfjs) pdfjs = import(PDFJS + 'pdf.min.mjs').then((lib) => { lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; return lib; }).catch(() => { pdfjs = null; return null; }); return pdfjs; };
  const jpeg = (c, q) => new Promise((ok) => c.toBlob((b) => ok(b), 'image/jpeg', q));
  // The slide pictures for the deck tiles, made here from the file in memory, as the live page makes them. They never block the reading;
  // a deck that fails here simply has tiles without pictures.
  async function makeSlides(buf, rid, uid) {
    let pdf = null;
    try {
      const lib = await loadPdfjs(); if (!lib) return null;
      pdf = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;
      if (!pdf.numPages || pdf.numPages > SL.max) return null;
      const bytes = []; let w = 0, h = 0;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i), one = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: SL.width / one.width });
        const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
        await page.render({ canvas: c, viewport: v, background: 'rgb(255,255,255)' }).promise;
        let blob = await jpeg(c, SL.quality); if (blob && blob.size > SL.cap) blob = await jpeg(c, SL.again);
        if (!blob) return null;
        if (i === 1) { w = c.width; h = c.height; }
        const up = await sb.storage.from('deck-slides').upload(`${uid}/${rid}/${i}.jpg`, blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error && !/exists|duplicate/i.test(up.error.message || '')) return null;
        bytes.push(blob.size); page.cleanup(); c.width = c.height = 0;
      }
      const meta = { n: bytes.length, w, h, bytes, at: new Date().toISOString() };
      const saved = await sb.rpc('ready_slides_save', { p_report: rid, p_slides: meta });
      return saved.error || saved.data !== true ? null : meta;
    } catch (e) { return null; } finally { try { if (pdf) pdf.destroy(); } catch (e) {} }
  }

  // An error screen: what went wrong, one button. What the button does is `retry`; by default it goes back to the box.
  const fail = (key, retry) => { say(H.stopped(W, key)); $('#rh-retry').addEventListener('click', () => (retry || showHome)()); };
  const backToBox = (tab) => () => { if (tab) S.tab = tab === 'li' ? 'li' : 'pdf'; S.file = null; S.li = null; showHome(); };
  async function run(ses, extra, release) {
    const held = mem || (await hold.get());
    if (!held) { release(); return fail('err_gone'); }   // the browser lost it: back to the box, with one plain line
    const uid = ses.user.id, tok = ses.access_token;
    sayReading(null);
    let path, name, buf = null;
    if (held.kind === 'file') {
      const file = held.file instanceof Blob ? held.file : null;
      try { buf = await file.arrayBuffer(); } catch (e) { buf = null; }
      if (!buf) { await hold.clear(); mem = null; return fail('err_unreadable', backToBox('pdf')); }
      name = held.name || file.name || 'deck.pdf';
      const mark = await fingerprint(buf), safe = String(name).replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80) || 'deck.pdf';
      path = `${uid}/${mark ? mark + '-' : ''}${Date.now()}-${safe}`;
      const body = new Blob([buf], { type: 'application/pdf' });
      let up = await sb.storage.from('decks').upload(path, body, { contentType: 'application/pdf', upsert: false });
      if (up.error && !(up.error.statusCode == 413 || up.error.status == 413)) {   // a dropped connection often works the second time
        await new Promise((r) => setTimeout(r, 1500));
        up = await sb.storage.from('decks').upload(path, body, { contentType: 'application/pdf', upsert: false });
        if (up.error && /already exists|duplicate/i.test(up.error.message || '')) up = { error: null };
      }
      if (up.error) return fail(up.error.statusCode == 413 || up.error.status == 413 ? 'err_too_large' : 'err_upload', () => run(ses, extra, release));
    } else {
      const q = await fetch('/api/report-link', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ url: held.url }) }).catch(() => null);
      const j = q ? await q.json().catch(() => ({})) : {};
      if (!q || !q.ok) {
        const key = !q ? 'err_upload' : q.status === 401 ? 'err_gone' : q.status === 404 ? 'err_off' : j.error === 'too_large' ? 'err_too_large' : j.error === 'not_pdf' ? 'err_link_pdf' : j.error === 'unreachable' ? 'err_link_gone' : j.error === 'bad_link' ? 'err_link' : 'err_upload';
        if (key === 'err_upload') return fail(key, () => run(ses, extra, release));   // the connection, not the link: the same link again
        await hold.clear(); mem = null; S.link = held.url; S.tab = 'link';           // the link is shown again in the box
        return fail(key, backToBox('link'));
      }
      path = j.path; name = j.name;
    }
    // One report for one deck (founder, 4 Dec): the same account sending the same deck again within 5 minutes follows the report it
    // already has (being read, or done) and no second one is made. Another account's report of the same deck is never touched.
    try {
      const same = await sb.from('ready_reports').select('id,status').eq('user_id', uid).eq('deck_name', String(name).slice(0, 200)).in('status', ['working', 'done'])
        .gte('created_at', new Date(Date.now() - 5 * 60 * 1000).toISOString()).order('created_at', { ascending: false }).limit(1);
      const had = same && !same.error && same.data && same.data[0];
      if (had) { await hold.clear(); mem = null; return follow(had.id, tok); }
    } catch (e) { /* the check could not be made: the report is made as before */ }
    const ins = await sb.from('ready_reports').insert({ deck_path: path, deck_name: String(name).slice(0, 200), linkedin: extra.linkedin, note: extra.note }).select('id').single();
    if (ins.error || !ins.data) return fail('err_upload', () => run(ses, extra, release));
    const rid = ins.data.id;
    await hold.clear(); mem = null;                    // from here the deck is in the founder's own private folder: the browser's copy is not needed
    // The slide pictures are made while the report is read, however the deck came in (founder, 4 Dec): a dropped file is already here;
    // a deck from a link was fetched by the server, so its PDF is read back from the founder's own folder first. (Until then a link
    // report had no pictures at all: makeSlides ran only for a dropped file.)
    if (buf) makeSlides(buf, rid, uid);
    else sb.storage.from('decks').download(path).then((got) => (got && got.data ? got.data.arrayBuffer() : null)).then((b) => { if (b) makeSlides(b, rid, uid); }).catch(() => {});
    follow(rid, tok);
  }
  // Following a report. The request to /api/report stays open while the report is written; the page reads the progress next to it.
  // One ending only (the report, or one error screen). A failed run writes job.fail.screen (could_not_read / still_working): that picks the screen.
  // When the answer is "a run is already going" (a second press, or a connection that dropped), the page keeps reading the progress until that run ends.
  async function follow(rid, tok) {
    let over = false, watch = false;
    const end = (fn) => { if (over) return; over = true; fn(); };
    const open = () => { location.href = '/report-new/?report=' + encodeURIComponent(rid); };
    const again = () => { say(H.reading(W, STATS, null)); follow(rid, tok); };
    const failed = (job) => (job && job.fail && job.fail.screen === 'could_not_read' ? fail('err_unreadable', backToBox('pdf')) : fail('err_busy', again));
    const look = async () => { try { const g = await sb.from('ready_reports').select('status,job:result->job').eq('id', rid).maybeSingle(); return g.data || null; } catch (e) { return null; } };
    const poll = async () => {
      if (over) return;
      const row = await look(), job = row && row.job;
      if (over) return;
      if (watch && job && job.stage === 'failed') return end(() => failed(job));
      if (watch && row && row.status === 'done' && job && job.kind === 'full') return end(open);
      // the research bot path (functions/api/_report/bot.js): when the bot has answered, one more press puts the report together from its answers
      // (once). The bot has no time limit and the site never makes research of its own: until then the page says it is being prepared.
      const nudge = !watch || !job ? '' : job.bot === 'answered' ? 'answered' : '';
      if (nudge && !pressed[nudge]) { pressed[nudge] = true; press(); }
      if (job && job.stage !== 'failed') sayReading(job);
      setTimeout(poll, 3000);
    };
    setTimeout(poll, 2500);
    const pressed = {};
    const press = async () => {
      const q = await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ id: rid }) }).catch(() => null);
      const j = q ? await q.json().catch(() => ({})) : {};
      if (q && q.ok && j.report) return end(open);
      if (q && q.ok && j.running) { watch = true; return; }
      const key = !q ? null : q.status === 402 ? 'err_credits' : q.status === 429 ? 'err_limit' : q.status === 404 ? 'err_off' : q.status === 401 ? 'err_gone' : null;
      if (key) return end(() => fail(key, key === 'err_credits' ? again : backToBox('pdf')));
      const row = await look();                              // the run failed, or the connection did: the run's own note says which screen
      end(() => failed(row && row.job));
    };
    press();
  }

  // ---- start ------------------------------------------------------------------------------------------------------------------
  async function start() {
    const q = new URLSearchParams(location.search), ses = await session();
    await Promise.race([Promise.all([loadStats(), loadOpen()]), new Promise((r) => setTimeout(r, 1500))]);   // the numbers that arrive later are used by the reading screen
    head.innerHTML = RN.header(W, { signed: !!ses, signin: '/?signin=1' });
    document.getElementById('rn-ft').innerHTML = RN.footer(W);
    RN.wireHeader(document);
    const nx = okNext(q.get('next')) ? q.get('next') : null;
    if (q.get('signin') === '1' && ses && nx) return location.replace(nx);                       // already signed in: straight back
    if (q.get('signin') === '1' && !ses) { keepNext(nx); S.kind = q.has('i') && invite() ? 'up' : 'in'; return showAuth(S.kind); }
    // Back from Google or the email link: the held deck goes on to the extra information. The sign-in normally returns to /?resume=1; if it
    // returns to the plain home page instead (the address was not on the sign-in allow-list), a deck dropped in the last 30 minutes still goes on.
    // A report that was left half done (the tab was closed, the page moved on): its owner opening it picks the run back up (founder, 4 Dec).
    const half = q.get('follow');
    if (ses && half && /^[0-9a-f-]{36}$/i.test(half)) {
      try { history.replaceState(null, '', '/'); } catch (e) {}
      const g = await sb.from('ready_reports').select('status,job:result->job').eq('id', half).eq('user_id', ses.user.id).maybeSingle().then((x) => x.data, () => null);
      if (g && g.status === 'done') return location.replace('/report-new/?report=' + encodeURIComponent(half));
      if (g && g.status === 'working' && g.job && g.job.kind === 'full') { sayReading(g.job); return follow(half, ses.access_token); }
    }
    // Held LinkedIn connections (dropped before sign-in, in the last 30 minutes): on to the Investors page, which saves and shows them.
    // This does not depend on the report being switched on.
    if (ses) { const li = await hold.get().catch(() => null); if (li && li.kind === 'li' && Date.now() - li.at < 30 * 60 * 1000) return location.replace(LI_TO); }
    const back = q.get('resume') === '1';
    const recent = ses && !back && OPEN ? await hold.get() : null;
    if (ses && (back || (recent && Date.now() - recent.at < 30 * 60 * 1000))) {
      const held = OPEN ? await hold.get() : null;
      const to = takeNext(); if (to) return location.replace(to);   // the sign-in was started on another page (later than any deck drop): back to it
      try { history.replaceState(null, '', '/'); } catch (e) {}
      if (!OPEN) { await hold.clear(); return showHome(); }
      if (held) { mem = held; return showExtra(ses); }
      if (marked()) { mark(false); return fail('err_gone'); }   // a deck was dropped and the browser did not keep it
      return showHome();                                        // only signed in: the home page, signed in
    }
    showHome();
  }
  start();
})();
