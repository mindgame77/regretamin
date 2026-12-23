/* People you know: the founder's LinkedIn connections on the Investors page.
   Plan: claude/plans/people-you-know-build.md. Design: canvas "The whole design" (frames F1, F2, F3, F9, F10, F11).
   This file: the banner, the upload pop-up, reading LinkedIn's file in the browser, and the "People you know" cell that
   launch/js/my-investors.js draws. Only the connections list leaves the browser (name, company, title, profile link, date).
   Data: li_save(rows), li_delete(), li_people(null), table li_uploads. All owner-only. Nothing is ever sent to LinkedIn. */
(function (root) {
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  // ---- pure parts (tested in people-you-know.test.mjs)

  // A CSV text as rows of cells. Quoted cells may hold commas, quotes ("") and line ends.
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    const s = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (q) {
        if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); cell = ''; rows.push(row); row = [];
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  const MONTHS = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  // "16 Dec 2026" -> "2026-12-16"; anything else -> ''.
  function isoDate(t) {
    const m = /^\s*(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})\s*$/.exec(String(t || ''));
    const mo = m && MONTHS[m[2].toLowerCase()];
    return mo ? m[3] + '-' + mo + '-' + ('0' + m[1]).slice(-2) : '';
  }
  // LinkedIn's Connections.csv (it starts with a note; the table begins at the line "First Name,Last Name,URL,...") as the rows li_save takes.
  // Returns null when the text is not that file.
  function connections(text) {
    const rows = parseCsv(text);
    const at = rows.findIndex((r) => r[0] && r[0].trim() === 'First Name' && r.some((c) => c.trim() === 'URL'));
    if (at < 0) return null;
    const head = rows[at].map((c) => c.trim());
    const col = (n) => head.indexOf(n);
    const iF = col('First Name'), iL = col('Last Name'), iU = col('URL'), iC = col('Company'), iP = col('Position'), iD = col('Connected On');
    const out = [];
    for (let i = at + 1; i < rows.length; i++) {
      const r = rows[i], g = (k) => (k >= 0 && r[k] != null ? String(r[k]).trim() : '');
      const first = g(iF), last = g(iL);
      if (!first && !last) continue;                  // people who closed their account: a date and nothing else
      out.push({ first: first, last: last, url: g(iU), company: g(iC), position: g(iP), connected: isoDate(g(iD)) });
    }
    return out;
  }
  // li_people's rows -> { by: { firm slug: [person] }, investors, founders }. One line per person and firm; a founder's line names
  // the startup. Sure people first, then by name.
  function group(rows) {
    const by = {}, inv = {}, fou = {}, names = {};
    (rows || []).forEach((r) => {
      if (!r || !r.firm_slug || !r.person) return;
      names[r.firm_slug] = r.firm_name || names[r.firm_slug] || '';
      const key = r.li_url || r.person;
      (by[r.firm_slug] = by[r.firm_slug] || []).push({ kind: r.kind, person: r.person, title: r.title || '', startup: r.startup || '', year: r.deal_year || null, url: r.li_url || '', sure: r.sure !== false });
      if (r.kind === 'founder') fou[key] = 1; else inv[key] = 1;
    });
    Object.keys(by).forEach((k) => {
      by[k].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'works' ? -1 : 1) || (a.sure === b.sure ? 0 : a.sure ? -1 : 1) || a.person.localeCompare(b.person));
    });
    return { by: by, names: names, investors: Object.keys(inv).length, founders: Object.keys(fou).length };
  }
  // What stands in the brackets after a name.
  function role(p) {
    if (p.kind === 'founder') return 'Founder' + (p.startup ? ', ' + p.startup : '') + (p.year ? ' · backed ' + p.year : '');
    return p.title || 'works there';
  }
  // The card's line under the name: who the person is to this firm.
  function whoLine(p, firm) {
    if (p.kind === 'founder') {
      const t = /founder/i.test(p.title || '') ? p.title : 'Founder';
      return t + (p.startup ? ' of ' + p.startup : '') + '.' + (p.startup ? ' ' + firm + ' backed ' + p.startup + (p.year ? ' in ' + p.year : '') + '.' : '');
    }
    return (p.title ? p.title + ' at ' : 'Works at ') + firm + '.';
  }
  // The card. st: {p, firm, state: ready|writing|done|out|error, message, free (free messages left, or null while unknown), want: {want, have}}.
  // Always two buttons in the same places: left Generate message / Writing… / Copy message / Add credits, right Open LinkedIn.
  function cardHtml(st) {
    const p = st.p, okUrl = p.url && /^https:\/\/www\.linkedin\.com\/in\//.test(p.url);
    const left = st.state === 'writing' || st.state === 'slow' ? '<button type="button" class="pk-cb pk-cw" disabled>Writing…</button>'
      : st.state === 'done' ? '<button type="button" class="pk-cb" data-a="copy">Copy message</button>'
      : st.state === 'out' ? '<a class="pk-cb" href="/plans/" data-open="paywall">Add credits</a>'
      : '<button type="button" class="pk-cb" data-a="gen">Generate message</button>';
    const free = st.free > 0 ? st.free + ' of 10 free messages left.' : '';
    const foot = st.state === 'writing' ? 'About a minute.'
      : st.state === 'slow' ? 'Still writing. It will be here when you come back.'
      : st.state === 'out' ? '<span class="pk-cout">You used your 10 free messages and have no credits left. Add credits to generate this message.</span>'
      : st.state === 'error' ? '<span class="pk-cout">That did not work, and nothing was charged. Try again.</span>' : free;
    return '<div class="pk-ch"><div class="pk-ct"><b>' + esc(p.person) + '</b><span>' + esc(whoLine(p, st.firm)) + '</span></div>'
      + '<button type="button" class="pk-cx" data-a="close" aria-label="Close"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'
      + (st.want && st.want.want && st.want.have ? '<span class="pk-cwant">' + esc(st.firm) + ' says it looks for <b>' + esc(st.want.want) + '</b>. Your deck shows <b class="pk-g">' + esc(st.want.have) + '</b>.</span>' : '')
      + (st.state === 'writing' || st.state === 'slow' ? '<div class="pk-cm pk-cs" aria-hidden="true"><span style="width:92%"></span><span style="width:96%"></span><span style="width:58%"></span></div>'
        : st.state === 'done' ? '<div class="pk-cm">' + esc(st.message) + '</div>' : '')
      + '<div class="pk-cbs">' + left + (okUrl ? '<a class="pk-cb pk-co" href="' + esc(p.url) + '" target="_blank" rel="noopener">Open LinkedIn ↗</a>' : '<span class="pk-cb pk-co pk-cw">Open LinkedIn ↗</span>') + '</div>'
      + (foot ? '<span class="pk-cf" role="status">' + foot + '</span>' : '');
  }
  // One person: "Name (Position)". Pressing the name opens the card. Only confirmed people reach the page
  // (in our database, at a firm their LinkedIn names, or confirmed by the web check), so there is nothing to mark as unsure.
  function lineHtml(p) {
    const name = p.url && /^https:\/\/www\.linkedin\.com\/in\//.test(p.url)
      ? '<a class="pk-n" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.person) + '</a>'
      : '<span class="pk-n">' + esc(p.person) + '</span>';
    return '<span class="pk-l">' + name + ' <span class="pk-r">(' + esc(role(p)) + ')</span></span>';
  }
  const cellHtml = (list) => '<span class="mi-ppl">' + (list || []).map(lineHtml).join('') + '</span>';
  const summary = (g) => 'You know ' + g.investors.toLocaleString('en-US') + (g.investors === 1 ? ' investor' : ' investors') + ' and ' + g.founders.toLocaleString('en-US') + (g.founders === 1 ? ' founder' : ' founders') + ' they backed';

  // ---- a ZIP in the browser: find Connections.csv and inflate it. No library: the central directory, then the platform's own inflater.
  const u16 = (v, o) => v.getUint16(o, true), u32 = (v, o) => v.getUint32(o, true);
  function zipEntries(buf) {
    const v = new DataView(buf), n = buf.byteLength;
    let e = -1;
    for (let i = n - 22; i >= Math.max(0, n - 66000); i--) if (u32(v, i) === 0x06054b50) { e = i; break; }
    if (e < 0) return null;
    const count = u16(v, e + 10); let p = u32(v, e + 16);
    const dec = new TextDecoder(), out = [];
    for (let k = 0; k < count && p + 46 <= n; k++) {
      if (u32(v, p) !== 0x02014b50) break;
      const method = u16(v, p + 10), csize = u32(v, p + 20), nl = u16(v, p + 28), xl = u16(v, p + 30), cl = u16(v, p + 32), off = u32(v, p + 42);
      out.push({ name: dec.decode(new Uint8Array(buf, p + 46, nl)), method: method, csize: csize, off: off });
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  async function zipText(buf, entry) {
    const v = new DataView(buf);
    if (u32(v, entry.off) !== 0x04034b50) return null;
    const start = entry.off + 30 + u16(v, entry.off + 26) + u16(v, entry.off + 28);
    const data = new Uint8Array(buf, start, entry.csize);
    if (entry.method === 0) return new TextDecoder().decode(data);
    if (entry.method !== 8 || typeof DecompressionStream !== 'function') return null;
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  }
  // The file the founder chose -> the connection rows, or null when it is not LinkedIn's file.
  async function readFile(file) {
    const buf = await file.arrayBuffer();
    const head = new Uint8Array(buf.slice(0, 4));
    if (head[0] === 0x50 && head[1] === 0x4b) {                 // a ZIP (LinkedIn's archive, as it is)
      const list = zipEntries(buf) || [];
      const hit = list.filter((x) => /(^|\/)Connections\.csv$/i.test(x.name))[0];
      if (!hit) return null;
      const text = await zipText(buf, hit);
      return text == null ? null : connections(text);
    }
    return connections(new TextDecoder().decode(buf));           // the bare Connections.csv
  }

  const api = { parseCsv: parseCsv, isoDate: isoDate, connections: connections, group: group, role: role, whoLine: whoLine, cardHtml: cardHtml, lineHtml: lineHtml, cellHtml: cellHtml, summary: summary, zipEntries: zipEntries, zipText: zipText, readFile: readFile };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- the page
  const PK = root.PYK = Object.assign({ data: null, first: true, list: (slug) => (PK.data && PK.data.by[slug]) || [], has: () => !!(PK.data && Object.keys(PK.data.by).length) }, api);
  const pg = document.querySelector('.firms-pg'), qbox = document.querySelector('.firms-qbox');
  const C = root.REGRET || {}, ROOT = root.REGRET_ROOT || '';
  const ver = (document.querySelector('script[src*="people-you-know.js"]') || { src: '' }).src.split('v=')[1] || '';
  let cssOn = null;                                    // the styles, asked for once; the promise settles when they are in (or cannot be had)
  const loadCss = () => cssOn || (cssOn = new Promise((ok) => { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = (pg ? ROOT : '/') + 'people-you-know.css' + (ver ? '?v=' + ver : ''); css.onload = ok; css.onerror = ok; document.head.appendChild(css); }));
  const LINKEDIN_PAGE = 'https://www.linkedin.com/mypreferences/d/download-my-data';
  const steps = '<ol class="pk-steps">'
    + '<li><span class="pk-num">1</span><a class="pk-open" href="' + LINKEDIN_PAGE + '" target="_blank" rel="noopener">Open LinkedIn’s download page ↗</a></li>'
    + '<li><span class="pk-num">2</span><span>On that page, press “Request archive”. If LinkedIn asks what you want, pick the option that includes Connections.</span></li>'
    + '<li><span class="pk-num">3</span><span>LinkedIn emails you when the file is ready. This can take up to 24 hours. Then open the page again and press “Download archive”.</span></li>'
    + '<li><span class="pk-num">4</span><span>Come back here and choose that file.</span></li></ol>';
  const privacy = '<p class="pk-priv">We read only the connections list: name, company, title, profile link. Never messages. Only you see it, and you can delete it at any time.</p>';
  // The home page's "How to get it": the same instructions as the upload pop-up, with nothing to choose (the home page has its own box).
  let how = null;
  PK.howTo = async () => {
    const back = document.activeElement;
    await loadCss();                                    // shown only once it can look like a pop-up
    if (!how) {
      how = document.createElement('div'); how.className = 'pk-veil';
      how.innerHTML = '<div class="pk-box" role="dialog" aria-modal="true" aria-labelledby="pk-ht"><button type="button" class="pk-x" aria-label="Close">×</button><div class="pk-in">'
        + '<h2 id="pk-ht">Get your connections from LinkedIn</h2><div class="pk-how">' + steps + '</div>' + privacy + '<button type="button" class="pk-go pk-close2">Close</button></div></div>';
      document.body.appendChild(how);
      const shut = () => { how.hidden = true; if (how.back && how.back.focus) how.back.focus(); };
      how.addEventListener('click', (e) => { if (e.target === how || (e.target.closest && e.target.closest('.pk-x, .pk-close2'))) shut(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && how && !how.hidden) shut(); });
    }
    how.back = back; how.hidden = false;
    const f = how.querySelector('.pk-open'); if (f) f.focus({ preventScroll: true });
  };
  if (!pg || !qbox) return;
  loadCss();
  if (!(C.url && C.key && root.supabase)) return;
  const sb = root.supabase.createClient(C.url, C.key);
  const tell = () => { try { document.dispatchEvent(new CustomEvent('pyk:change')); } catch (e) { /* ignore */ } };

  const banner = document.createElement('div');
  banner.className = 'pk-banner'; banner.hidden = true;
  banner.innerHTML = '<span class="pk-dot" aria-hidden="true"></span><b>You may already know people at these firms.</b><span class="pk-sub">Add your LinkedIn connections and see who can introduce you.</span><span class="pk-m">This part works on a computer. Open regretamin.com/investors on your laptop to add your LinkedIn connections.</span><span class="pk-sp"></span><button type="button" class="pk-add">Add my connections</button>';
  qbox.parentNode.insertBefore(banner, qbox);

  const bar = document.createElement('div');
  bar.className = 'pk-bar'; bar.hidden = true;
  const tabsAt = () => document.querySelector('.mi-tabs') || document.getElementById('firms-list');
  function drawBar() {
    if (!PK.has()) { bar.hidden = true; return; }
    const t = tabsAt(); if (t && bar.nextSibling !== t) t.parentNode.insertBefore(bar, t);
    bar.hidden = false;
    bar.innerHTML = '<span class="pk-sum">' + esc(api.summary(PK.data)) + '</span><button type="button" class="pk-link" data-a="replace">Replace file</button><button type="button" class="pk-link" data-a="delete">Delete</button>'
      + (checkLeft > 0 ? '<span class="pk-chk" role="status"><span class="pk-spin" aria-hidden="true"></span>Checking ' + checkLeft.toLocaleString('en-US') + ' more ' + (checkLeft === 1 ? 'person' : 'people') + ' online. They appear here as we confirm them.</span>' : '')
      + '<span class="pk-sp"></span>'
      + '<label class="pk-first"><input type="checkbox" role="switch"' + (PK.first ? ' checked' : '') + '><span class="pk-tog" aria-hidden="true"></span>People I know first</label>';
  }
  bar.addEventListener('change', (e) => { if (e.target && e.target.matches('input[role="switch"]')) { PK.first = e.target.checked; tell(); } });
  bar.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.pk-link'); if (!b) return;
    if (b.getAttribute('data-a') === 'replace') { open('ask'); return; }
    if (!root.confirm('Delete your LinkedIn connections from Regretamin? This cannot be undone.')) return;
    Promise.resolve(sb.rpc('li_delete')).then((r) => { if (r && r.error) return; PK.data = null; drawBar(); banner.hidden = false; tell(); }).catch(() => {});
  });

  // ---- the pop-up: ask (the steps and "Choose file"), reading, wrong (not LinkedIn's file), nobody (no investors among the connections)
  let dlg = null, lastFocus = null;
  function body(state, info) {
    if (state === 'nobody') return '<h2 id="pk-t">You don’t have investors among your connections</h2><p class="pk-lead">We read all ' + esc(Number(info || 0).toLocaleString('en-US')) + ' of them. None works at a firm on this list or founded a startup these firms backed.</p><button type="button" class="pk-go pk-close2">Close</button>';
    const zone = state === 'reading'
      ? '<div class="pk-zone pk-busy" role="status"><b>Reading your file…</b><span class="pk-prog"><span></span></span><span class="pk-note">' + esc(info || 'Finding your connections.') + '</span></div>'
      : '<div class="pk-zone">' + (state === 'wrong' ? '<b class="pk-err" role="alert">This is not the file from LinkedIn. We could not find a connections list in it.</b>' : '')
        + '<button type="button" class="pk-go pk-pick">' + (state === 'wrong' ? 'Choose another file' : 'Choose file') + '</button><span class="pk-note">The ZIP from LinkedIn, as it is</span>'
        + '<input type="file" class="pk-file" accept=".zip,.csv,application/zip,text/csv" hidden></div>';
    return '<h2 id="pk-t">See who you already know</h2><p class="pk-lead">Upload your LinkedIn connections. We show which firms you can reach through someone you know.</p>'
      + '<div class="pk-how"><span class="pk-cap">Get your file from LinkedIn</span>' + steps + '</div>' + zone + privacy;
  }
  function open(state, info) {
    if (!dlg) {
      dlg = document.createElement('div'); dlg.className = 'pk-veil';
      dlg.innerHTML = '<div class="pk-box" role="dialog" aria-modal="true" aria-labelledby="pk-t"><button type="button" class="pk-x" aria-label="Close">×</button><div class="pk-in"></div></div>';
      document.body.appendChild(dlg);
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg || (e.target.closest && e.target.closest('.pk-x, .pk-close2'))) { close(); return; }
        if (e.target.closest && e.target.closest('.pk-pick')) { const f = dlg.querySelector('.pk-file'); if (f) f.click(); }
      });
      dlg.addEventListener('change', (e) => { if (e.target && e.target.classList.contains('pk-file') && e.target.files && e.target.files[0]) take(e.target.files[0]); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dlg && !dlg.hidden) close(); });
      lastFocus = document.activeElement;
    }
    dlg.hidden = false;
    dlg.querySelector('.pk-box').className = 'pk-box' + (state === 'nobody' ? ' pk-small' : '');
    dlg.querySelector('.pk-in').innerHTML = body(state, info);
    const f = dlg.querySelector('.pk-pick, .pk-close2, .pk-x'); if (f) f.focus();
  }
  function close() { if (dlg) dlg.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  banner.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.pk-add')) { lastFocus = e.target; open('ask'); } });

  // ---- the card: press a name in the column. The message is written only when "Generate message" is pressed.
  let card = null, st = null, from = null;
  function drawCard() { if (card && st) card.innerHTML = api.cardHtml(st); }
  function closeCard() { if (card) card.hidden = true; st = null; if (from && from.focus) from.focus(); from = null; }
  function place() {
    const r = ((from.closest && from.closest('.pk-l')) || from).getBoundingClientRect(), w = 440, h = card.offsetHeight, sx = root.scrollX || 0, sy = root.scrollY || 0;
    const left = Math.max(16, Math.min(r.left, document.documentElement.clientWidth - w - 16));
    const below = r.bottom + 8 + h <= root.innerHeight || r.top - 8 - h < 0;
    card.style.left = (left + sx) + 'px';
    card.style.top = ((below ? r.bottom + 8 : r.top - 8 - h) + sy) + 'px';
  }
  function openCard(a, slug, p) {
    if (!card) {
      card = document.createElement('div'); card.className = 'pk-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Intro message');
      document.body.appendChild(card);
      card.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-a]'); if (!b || !st) return;
        const act = b.getAttribute('data-a');
        if (act === 'close') closeCard();
        if (act === 'gen') generate();
        if (act === 'copy' && navigator.clipboard) navigator.clipboard.writeText(st.message).then(() => { b.textContent = 'Copied'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copy message'; }, 1500); }).catch(() => {});
      });
    }
    from = a;
    const mine = st = { slug: slug, p: p, firm: (PK.data && PK.data.names && PK.data.names[slug]) || '', state: 'ready', message: '', free: null, want: null, report: PK.report || null };
    card.hidden = false; drawCard(); place();
    const x = card.querySelector('.pk-cb'); if (x && x.focus) x.focus();
    Promise.resolve(sb.rpc('li_msg_context', { p_firm_slug: slug, p_url: p.url, p_report: mine.report })).then((r) => {
      const c = r && !r.error ? r.data : null;
      if (st !== mine || !c || mine.state === 'writing' || mine.state === 'slow') return;
      mine.want = c.want || null; mine.free = c.free_left;
      if (c.message) { mine.message = c.message; mine.state = 'done'; }
      else if (!(c.free_left > 0) && !(c.credits >= 0.25)) mine.state = 'out';
      drawCard(); place();
    }).catch(() => {});
  }
  async function generate() {
    const mine = st; if (!mine || mine.state === 'writing' || mine.state === 'slow') return;
    mine.state = 'writing'; drawCard(); place();
    const ask = async () => {
      const ss = await sb.auth.getSession(), tok = ss && ss.data && ss.data.session && ss.data.session.access_token;
      const r = tok ? await fetch('/api/li-message', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ firm: mine.slug, url: mine.p.url, report: mine.report }) }) : null;
      return r ? await r.json().catch(() => null) : null;
    };
    let j = await ask().catch(() => null);
    // The research bot writes the message (since 20 Dec): "writing" until it is there. The card looks again every 5 seconds; after
    // 3 minutes it says it is still writing and keeps looking while it is open. The message is kept, so a later open shows it.
    for (let i = 0; j && j.status === 'writing' && st === mine && i < 120; i++) {
      if (i === 36) { mine.state = 'slow'; drawCard(); }
      await new Promise((ok) => setTimeout(ok, 5000));
      if (st !== mine) return;
      j = await ask().catch(() => null);
    }
    if (j && j.status === 'writing') return;
    if (j && j.status === 'ok' && j.message) { mine.state = 'done'; mine.message = j.message; mine.free = j.free_left; }
    else mine.state = j && j.status === 'out' ? 'out' : 'error';
    if (st === mine) { drawCard(); place(); }
  }
  document.addEventListener('click', (e) => {
    const t = e.target; if (!t || !t.closest) return;
    const a = t.closest('.mi-ppl .pk-n');
    if (a) {
      const row = a.closest('[data-slug]'), slug = row && row.getAttribute('data-slug'), line = a.closest('.pk-l');
      const at = line ? Array.prototype.indexOf.call(line.parentNode.children, line) : -1, p = slug ? PK.list(slug)[at] : null;
      if (!p) return;                                     // not ours to open: the link works as a link
      e.preventDefault(); e.stopPropagation();
      if (st && st.slug === slug && st.p === p) closeCard(); else openCard(a, slug, p);
      return;
    }
    if (st && card && !card.contains(t) && !t.closest('.ov')) closeCard();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st) closeCard(); });
  document.addEventListener('pyk:change', () => { if (st) closeCard(); });

  async function people() {
    const got = await Promise.all([sb.rpc('li_people', { p_firm_ids: null }), Promise.resolve(sb.rpc('li_places')).catch(() => null)]);
    const r = got[0], pl = got[1];
    if (!(r && !r.error && Array.isArray(r.data))) return null;
    const g = api.group(r.data);
    g.places = {};                                      // where each firm is based, for "Investors I know"
    ((pl && !pl.error && Array.isArray(pl.data)) ? pl.data : []).forEach((x) => { if (x && x.firm_slug) g.places[x.firm_slug] = { city: x.city || '', state: x.state || '', country: x.country || '' }; });
    return g;
  }
  // The web check for the people our database cannot confirm: a few per call until the server says done. Silent: nothing on the
  // page says it runs; when someone is confirmed the table is drawn again with them in it. onFirst: called at the first person found.
  // While it runs, one small line in the bar says how many people are still being checked; it goes away when the check ends.
  let checking = false, checkLeft = 0, lastLeft = null;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  // The web check runs on our side, in order: the research bot, then the second bot, then the paid model (li_bot_todo in the
  // database). The page does not check anyone itself: it watches how many people are still waiting, twice a minute, and draws
  // the table again when someone was confirmed. onFirst: called at the first person found.
  async function runCheck(onFirst) {
    if (checking) return false;
    checking = true;
    let any = false, prev = null;
    try {
      Promise.resolve(sb.rpc('li_touch')).catch(() => {});   // our own data moves: the kept list is worked out again once a day
      for (let i = 0; i < 240; i++) {                         // two hours of an open page at most
        const r = await Promise.resolve(sb.rpc('li_todo_left')).catch(() => null);
        const left = r && !r.error && typeof r.data === 'number' ? r.data : null;
        if (left == null) break;
        lastLeft = left;
        if (prev != null && left < prev) {
          const g = await people().catch(() => null);
          if (g && Object.keys(g.by).length) { PK.data = g; banner.hidden = true; tell(); if (!any && onFirst) onFirst(); any = true; }
        }
        prev = left; checkLeft = left; drawBar();
        if (left === 0) break;
        await pause(30000);
      }
    } finally { checking = false; checkLeft = 0; drawBar(); }
    return any;
  }
  async function take(file) {
    open('reading');
    let rows = null;
    try { rows = await api.readFile(file); } catch (e) { rows = null; }
    return takeRows(rows);
  }
  // Rows dropped on the home page before sign-in wait in this browser (rn-home-page.js keeps them, like a deck). Taken once, within 30 minutes.
  const heldRows = () => new Promise((ok) => {
    try {
      if (!root.indexedDB) return ok(null);
      const r = root.indexedDB.open('rn-home', 1);
      r.onupgradeneeded = () => { try { r.result.createObjectStore('hold'); } catch (e) { /* ignore */ } };
      r.onerror = () => ok(null);
      r.onsuccess = () => { try {
        const tx = r.result.transaction('hold', 'readwrite'), st2 = tx.objectStore('hold'), q = st2.get('deck');
        q.onerror = () => ok(null);
        q.onsuccess = () => { const v = q.result; if (!v || v.kind !== 'li') return ok(null); st2.delete('deck'); try { root.localStorage.removeItem('rn-deck'); } catch (e) { /* ignore */ }
          ok(Array.isArray(v.rows) && v.rows.length && Date.now() - v.at < 30 * 60 * 1000 ? v.rows : null); };
      } catch (e) { ok(null); } };
    } catch (e) { ok(null); }
  });
  // Each result is recorded for the Analytics page (founder, 22 Dec 2026): where, what happened and two counts, never names or the file.
  const tried = (place, result, rows) => { try {
    const n = Array.isArray(rows) ? rows.length : null, co = Array.isArray(rows) ? rows.filter((x) => x && x.company).length : null;
    Promise.resolve(sb.rpc('li_upload_try', { p_place: place, p_result: result, p_people: n, p_with_company: co })).catch(() => {});
  } catch (e) { /* never in the way */ } };
  async function takeRows(rows, place) {
    place = place === 'home' ? 'home' : 'investors';
    if (!rows || !rows.length) { tried(place, 'wrong', null); open('wrong'); return; }
    open('reading', rows.length.toLocaleString('en-US') + ' connections found. Matching them to investors. A few seconds.');
    const saved = await Promise.resolve(sb.rpc('li_save', { p_rows: rows })).catch(() => null);
    if (!saved || saved.error) { tried(place, 'save_failed', rows); open('wrong'); return; }
    tried(place, 'worked', rows);   // saved: "worked" (the Analytics page shows "Checking" while people are still being checked online)
    // Wake the research bot: it takes the people to check at once. Nothing waits for it.
    Promise.resolve(sb.auth.getSession()).then((ss) => { const tok = ss && ss.data && ss.data.session && ss.data.session.access_token; if (tok) fetch('/api/li-ping', { method: 'POST', headers: { authorization: 'Bearer ' + tok } }).catch(() => {}); }).catch(() => {});
    const g = await people().catch(() => null);
    if (g && Object.keys(g.by).length) { PK.data = g; banner.hidden = true; drawBar(); tell(); close(); runCheck(); return; }
    // Nobody our database can confirm. Some may still be confirmed on the web: the pop-up waits for the first one.
    open('reading', rows.length.toLocaleString('en-US') + ' connections found. Checking them online. This can take up to an hour.');
    const found = await runCheck(close);
    if (found) return;
    if (lastLeft !== 0) { close(); banner.hidden = false; return; }   // still being checked: the file is kept, and they appear on a later visit
    await Promise.resolve(sb.rpc('li_delete')).catch(() => null);   // nobody: nothing is kept, and the page stays as it was
    PK.data = null; drawBar(); banner.hidden = false; tell();
    tried(place, 'nobody', rows);   // the Analytics page shows this instead of the "worked" recorded at the save
    open('nobody', rows.length);
  }

  Promise.resolve(sb.auth.getSession()).then(async (r) => {
    if (!(r && r.data && r.data.session)) return;       // signed out: the page is as it is
    const fromHome = await heldRows();                  // connections dropped on the home page before sign-in
    if (fromHome) { open('reading'); return takeRows(fromHome, 'home'); }
    const up = await sb.from('li_uploads').select('row_count').maybeSingle();
    if (up && up.error) return;                         // the tables are not there: nothing shows
    if (!up || !up.data) { banner.hidden = false; return; }
    const g = await people();
    if (g && Object.keys(g.by).length) { PK.data = g; drawBar(); tell(); } else banner.hidden = false;
    runCheck();                                         // people still waiting for their web check: it carries on from where it stopped
  }).catch(() => {});
  document.addEventListener('pyk:tabs', drawBar);       // my-investors.js drew its tabs: the bar sits right above them
})(typeof window !== 'undefined' ? window : this);
