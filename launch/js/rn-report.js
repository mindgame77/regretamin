/* The new report page, desktop (onboarding step 2, board 2). Draws the blocks of the view that /api/report-view returns, in the build
   plan's order: result, what's exceptional, facts, Your raise, Your deck, Competitors and Who tried this before, Your feedback.
   render() is a pure function of (view, words, scores, extras) so it can be tested; the controller at the bottom reads the page's
   address, the sign-in and the pictures, and moves the deck window. Words come from rn-words.json, phrases from rn-scores.json:
   nothing is spelled out here except the six fixed headers' places. */
(function (root) {
  const P = root.RN || (typeof require !== 'undefined' ? require('./rn-parts.js') : null);
  const { esc, fill, link, button } = P;
  const usd = (n) => (n == null ? '' : n >= 1e6 ? '$' + (Math.round(n / 1e5) / 10).toString().replace(/\.0$/, '') + 'M' : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + Math.round(n));
  const num = (n) => Number(n).toLocaleString('en-US');
  const H = (words, key) => words.fixed[key];
  const section = (n, key, words, inner) => `<section class="rn-sec" id="${key}" aria-label="${esc(H(words, key))}"><div class="rn-sh"><span class="rn-num">${String(n).padStart(2, '0')}</span><h2>${esc(H(words, key))}</h2></div>${inner}</section>`;

  // ---- result ---------------------------------------------------------------------------------------------------------------
  // The phrase of the score's range and its picture, the picture on the left of the phrase (the board's square). A range with no phrase
  // yet shows the plain sentence; a missing picture shows the placeholder square in its place (founder, 3 Dec: pictures are decided later).
  function result(v, W) {
    const r = v.result, ph = r.phrase;
    const phrase = ph && ph.text ? ph.text : (r.score != null ? fill(W.score_fallback, { n: Math.round(r.score * 10) / 10 }) : '');
    const pic = ph && ph.pic ? `<img class="rn-rpic" src="${esc(ph.pic)}" alt="" width="300" height="300">` : `<div class="rn-rpic rn-rhold" aria-hidden="true"><svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="8" width="38" height="32" rx="7"/><circle cx="17" cy="19" r="3.5"/><path d="M6 34l10-9 8 7 6-5 12 10"/></svg></div>`;
    const line = r.topline != null ? fill(W.result_line, { n: `<b>${esc(num(r.topline))}</b>` }).replace(/&lt;b&gt;/g, '<b>') : W.result_line_none;
    const tile = (cls, n, label, unit) => `<div class="rn-tile ${cls}"><b>${esc(n)}${unit ? `<small>${esc(unit)}</small>` : ''}</b><span>${esc(label)}</span></div>`;
    // The summary (one short paragraph, never more than 3 lines on screen) stands where the "N VC funds" line stood (founder, 4 Dec). A report with no summary keeps that line.
    const sum = r.summary ? `<p class="rn-rsum">${esc(r.summary)}</p>` : (line ? `<p class="rn-rline">${line}</p>` : '');
    return `<section class="rn-result" aria-label="Result">${pic}<div class="rn-rbody"><div><h1 class="rn-phrase">${esc(phrase)}</h1>${sum}</div>`
      + `<div class="rn-tiles">${tile('rn-t-score', r.score != null ? String(Math.round(r.score * 10) / 10) : '–', W.tile_score, r.score != null ? ' /10' : '')}${tile('rn-t-fit', r.fit != null ? String(r.fit) : '–', W.tile_fit)}${tile('rn-t-red', String(r.red), W.tile_red)}</div></div></section>`;
  }

  // ---- what's exceptional ---------------------------------------------------------------------------------------------------
  // An exceptional card is a badge with no number (founder, 4 Dec: "badges with no number, remove 12/10"; it was a fixed mark until then).
  function exceptional(v, W) {
    const e = v.exceptional;
    if (!e.cards.length) return '';   // nothing found: the block is not drawn (rule 0.2); the page goes on with the facts
    // What our own search found about this (a founder's earlier company): the sentence, the amount when a page states one, and the page.
    const found = (c, W) => (c.more ? `<p class="rn-found"><b>${esc(W.exc_found)}</b> ${c.more.amount ? `<span class="rn-amt">${esc(c.more.amount)}</span> ` : ''}${link(c.more.src, c.more.text, W, 'rn-ul')}</p>` : '');
    // Four rows in every card (kind, the sentence, what we found, the slide), empty when there is nothing, so two cards in a line
    // keep "We found" and the slide pill level with each other (founder, 4 Dec, 23:09; the cards share rows with a CSS subgrid).
    const card = (c) => `<div class="rn-card rn-exc"><div class="rn-excrow">${c.kind ? `<span class="rn-pill">${esc(c.kind)}</span>` : ''}</div><div class="rn-exct"><p class="rn-h3">${esc(c.what)}</p>${c.why ? `<p class="rn-small">${esc(c.why)}</p>` : ''}</div><div class="rn-excf">${found(c, W)}</div><div class="rn-excs">${c.where ? `<span class="rn-slidepill">${esc(c.where)}</span>` : ''}</div></div>`;
    return `<section class="rn-block rn-green" id="exceptional" aria-label="${esc(W.fixed.exceptional)}">${P.subhead('exceptional', W.fixed.exceptional)}<div class="rn-cards">${e.cards.map(card).join('')}</div></section>`;
  }

  // ---- facts: always Stage, Country, Sectors, Ask ---------------------------------------------------------------------------
  function facts(v, W) {
    const f = v.facts, none = W.fact_empty;
    const cell = (label, val, red, note) => `<div class="rn-fact"><span class="rn-lab">${esc(label)}</span><b${red ? ' class="rn-redv"' : ''}>${esc(val)}</b>${note ? `<span class="rn-note">${esc(note)}</span>` : ''}</div>`;
    return `<section class="rn-facts" aria-label="Facts">${cell(W.fact_stage, f.stage || none, false, f.stage && f.stage_note)}${cell(W.fact_country, f.country || none)}${cell(W.fact_sectors, f.sectors.length ? f.sectors.join(', ') : none)}${cell(W.fact_ask, f.ask != null ? usd(f.ask) : W.ask_missing, f.ask == null)}</section>`;
  }
  // Schooling and past jobs under each founder's name (founder, 6 Dec 2026): a short line, each part a link to its source, same style as a competitor name + site.
  function founders(v, W) {
    const list = v.founders || [];
    if (!list.length) return '';
    const bits = (f) => f.line.map((x) => (x.src ? link(x.src, x.text, W, 'rn-ul') : esc(x.text))).join(' · ');
    return `<section class="rn-founders" aria-label="Founders">${list.map((f) => `<div class="rn-frow"><div class="rn-who"><span class="rn-av">${esc(initial(f.name))}</span><b>${esc(f.name)}</b></div>${f.line.length ? `<p class="rn-site">${bits(f)}</p>` : ''}</div>`).join('')}</section>`;
  }

  // ---- Your raise -----------------------------------------------------------------------------------------------------------
  const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  // The ask chart (founder, 3 Dec): every similar round is a small ring dot on a 10x scale (so a $480M round and a $1M round both fit),
  // and one smooth line runs through the average of each quarter. Three quarters carry their amount: the highest average (green), the
  // lowest (red) and the latest (dark). A quarter needs 5 rounds and 25 days inside the window to count. No band for the ask: the founder
  // took it off the chart. askCurve draws the inside of the picture for a given size, so the desktop and the phone share one drawing.
  const DAY = 864e5, C_HI = '#0A6B43', C_LO = '#B5382A', C_NOW = '#10201C', C_LINE = '#F0861E';
  const short = (a) => { const t = (n) => (Math.round(n * 10) / 10).toString(); return a >= 1e9 ? '$' + t(a / 1e9) + 'B' : a >= 1e6 ? '$' + t(a / 1e6) + 'M' : '$' + Math.round(a / 1e3) + 'K'; };
  function askQuarters(rd) {
    const pts = rd && rd.points ? rd.points : []; if (!pts.length) return [];
    const ds = pts.map((p) => day(p[0])), t0 = Math.min(...ds), t1 = Math.max(...ds);
    return (rd.quarters || []).map((q) => { const s = day(q[0]), d = new Date(s), e = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
      return { a: Math.max(s, t0), b: Math.min(e, t1), n: q[1], m: q[2], label: `Q${Math.floor(d.getUTCMonth() / 3) + 1}’${String(d.getUTCFullYear()).slice(2)}` }; })
      .filter((q) => q.n >= 1 && q.m > 0 && q.b - q.a >= 25 * DAY)   // one round is enough for a quarter (founder, 4 Dec).sort((u, v) => u.a - v.a);
  }
  function askCurve(rd, g) {
    const pts = rd.points, ds = pts.map((p) => day(p[0])), t0 = Math.min(...ds), t1 = Math.max(...ds), amts = pts.map((p) => p[1]);
    const lo = Math.floor(Math.log10(Math.min(...amts))), hi = Math.max(lo + 1, Math.ceil(Math.log10(Math.max(...amts)))), l0 = lo - 0.5;
    const x = (t) => g.X0 + (g.X1 - g.X0) * (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)), y = (a) => g.Y0 - (g.Y0 - g.Y1) * ((Math.log10(Math.max(a, Math.pow(10, l0))) - l0) / (hi - l0));
    let grid = ''; for (let d = lo; d <= hi; d++) { const yy = y(Math.pow(10, d)).toFixed(1); grid += `<line x1="${g.X0}" x2="${g.X1}" y1="${yy}" y2="${yy}" stroke="#DDE6E2"/><text x="${g.lx}" y="${(+yy + g.fx * 0.35).toFixed(1)}" text-anchor="end" class="${g.cx}">${esc(short(Math.pow(10, d)))}</text>`; }
    const dots = pts.map((p) => `<circle cx="${x(day(p[0])).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${g.r}" fill="#fff" stroke="#C9D2CF" stroke-width="${g.sw}"/>`).join('');
    const P = askQuarters(rd).map((q) => ({ x: x((q.a + q.b) / 2), y: y(q.m), m: q.m, label: q.label }));
    const every = P.length > g.max ? 2 : 1;
    const xl = P.map((q, i) => ((P.length - 1 - i) % every ? '' : `<text x="${q.x.toFixed(1)}" y="${g.ly}" text-anchor="middle" class="${g.cx}">${esc(q.label)}</text>`)).join('');
    if (P.length < 2) return grid + dots + xl;
    let line = `M${P[0].x.toFixed(1)} ${P[0].y.toFixed(1)}`;
    for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(i - 1, 0)], b = P[i], c = P[i + 1], d = P[Math.min(i + 2, P.length - 1)];
      line += ` C${(b.x + (c.x - a.x) / 6).toFixed(1)} ${(b.y + (c.y - a.y) / 6).toFixed(1)} ${(c.x - (d.x - b.x) / 6).toFixed(1)} ${(c.y - (d.y - b.y) / 6).toFixed(1)} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`; }
    const last = P.length - 1; let hiI = 0, loI = 0; P.forEach((q, i) => { if (q.m > P[hiI].m) hiI = i; if (q.m < P[loI].m) loI = i; });
    const col = { [last]: C_NOW }; if (hiI !== loI) { col[hiI] = C_HI; col[loI] = C_LO; }
    const marks = P.map((q, i) => (col[i] ? `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${g.big}" fill="${col[i]}" stroke="#fff" stroke-width="${g.big * 0.38}"/>`
      : `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${g.small}" fill="#fff" stroke="${C_LINE}" stroke-width="${g.small * 0.5}"/>`)).join('');
    const amount = (i, up) => `<text x="${P[i].x.toFixed(1)}" y="${(P[i].y + (up ? -g.big * 2 : g.big * 2 + g.fs * 0.72)).toFixed(1)}" text-anchor="${i === 0 ? 'start' : i === last ? 'end' : 'middle'}" class="rn-cq" style="font-size:${g.fs}px;fill:${col[i]};stroke-width:${g.fs * 0.32}px">${esc(short(P[i].m))}</text>`;
    const labels = Object.keys(col).map(Number).map((i) => amount(i, i !== loI || hiI === loI)).join('');
    const area = `${line} L${P[last].x.toFixed(1)} ${g.Y0} L${P[0].x.toFixed(1)} ${g.Y0} Z`;
    return grid + dots + xl + `<path d="${area}" fill="${C_LINE}" opacity=".14"/><path d="${line}" fill="none" stroke="#fff" stroke-width="${g.lw * 2}" stroke-linecap="round"/><path d="${line}" fill="none" stroke="${C_LINE}" stroke-width="${g.lw}" stroke-linecap="round"/>` + marks + labels;
  }
  // The same three marks askCurve draws, as plain data for Copy for AI and Download PDF: highest, lowest and latest quarterly average.
  // Same rule as the page: a quarter counts with 1 round and 25 days; a line needs 2 quarters; the highest and lowest are marked only when
  // they are different quarters; the latest is marked once (it takes the highest's or lowest's place when it is one of them).
  function askMarks(rd) {
    const P = askQuarters(rd); if (P.length < 2) return [];
    const last = P.length - 1; let hiI = 0, loI = 0; P.forEach((q, i) => { if (q.m > P[hiI].m) hiI = i; if (q.m < P[loI].m) loI = i; });
    const out = []; if (hiI !== loI) { out.push({ kind: 'hi', q: P[hiI] }, { kind: 'lo', q: P[loI] }); }
    out.push({ kind: 'now', q: P[last], also: hiI !== loI && (last === hiI || last === loI) });
    return out.filter((m) => !(m.kind === 'now' && m.also));
  }
  function askChart(rd, W) {
    const pts = rd && rd.points ? rd.points : [];
    if (pts.length < 5) return `<p class="rn-small">${esc(W.ask_none)}</p>`;
    const inside = askCurve(rd, { X0: 64, X1: 904, Y0: 296, Y1: 18, lx: 54, ly: 326, cx: 'rn-cx', fx: 14, r: 4.2, sw: 1.5, lw: 4.5, big: 9.5, small: 5, fs: 20, max: 12});
    return `<div class="rn-chart"><svg viewBox="0 0 936 340" role="img" aria-label="${esc(fill(W.ask_title, {}))}">${inside}</svg><p class="rn-cap">${esc(fill(W.ask_line, { n: rd.n, stage: rd.stage, sector: rd.sector || '', months: rd.months }))}</p></div>`;
  }
  // Investor names, at most 5: one we hold is a link to its page in a new window, the others plain text (founder, 3 Dec).
  const CHECK = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9.5l3.5 3.5 7.5-8"/></svg>';
  const investors = (items) => { const l = (items || []).slice(0, 5); return l.length ? `<p class="rn-grey-t rn-inv">${l.map((b) => (b.slug ? `<a href="/vc/${esc(b.slug)}/" target="_blank" rel="noopener">${esc(b.name)}</a>` : esc(b.name))).join(', ')}</p>` : ''; };
  function peers(p, W) {
    if (!p) return `<p class="rn-small">${esc(W.peers_none)}</p>`;
    // A green check on a card when this deck's own founders have that thing (founder, 3 Dec). Only when the reading or the founder lookup found it.
    const m = p.mine || {}, yes = `<span class="rn-has" role="img" aria-label="${esc(W.peer_yours)}">${CHECK}</span>`;   // an icon on the card's corner and a green edge, no words (founder chose this design)
    const c = (pill, pct, text, names, has) => `<div class="rn-card rn-peer${has === true ? ' rn-mine' : ''}"><div class="rn-row"><span class="rn-pill rn-grey">${esc(pill)}</span><b class="rn-big">${pct}%</b></div><p class="rn-h3">${esc(text)}</p>${names.length ? `<p class="rn-small">${esc(names.join(', '))}</p>` : ''}${has === true ? yes : ''}</div>`;
    return `<div class="rn-cards">${c(W.peer_uni, p.uni, W.peer_uni_t, p.unis, m.uni)}${c(W.peer_co, p.co, W.peer_co_t, p.cos, m.co)}${c(W.peer_built, p.built, W.peer_built_t, [], m.built)}</div>`;
  }
  // The firms table is the live My investors row (js/my-investors-report.js and its stylesheet), drawn by RN.firmTable; under it the dark
  // "more" row: the stack of the next firms' initials, the "+N" chip, the words and the red button.
  function moreRow(v, W) {
    const f = v.raise.firms, rest = f.fit != null ? Math.max(0, f.fit - f.rows.length - f.avatars.length) : 0;
    const stack = f.avatars.length ? `<span class="rn-avs">${f.avatars.map((n) => `<i>${esc(P.initials(n))}</i>`).join('')}${rest > 0 ? `<i class="rn-avn">+${rest}</i>` : ''}</span>` : '';
    return `<div class="rn-seeall"><div class="rn-seel">${stack}<b>${esc(W.fit_more)}</b></div>${button(f.fit != null ? fill(W.fit_all, { n: f.fit }) : W.fit_all_none, { kind: 'red', href: `${v.raise.investors_path}?report=${encodeURIComponent(v.id)}` })}</div>`;
  }
  function raise(v, W, x) {
    const r = v.raise, rows = r.firms.rows;
    const table = rows.length ? P.firmTable(rows, { report: v.id, logos: x && x.logos, rule: x && x.rule, after: moreRow(v, W) }) : '';
    return `<div class="rn-block rn-cream">${table}<div class="rn-sub">${P.subhead('ask', W.ask_title)}<div class="rn-whitebox">${askChart(r.rounds, W)}</div></div>`
      + `<div class="rn-sub">${P.subhead('founders', W.peers_title)}${peers(r.peers, W)}</div></div>`;
  }

  // ---- Your deck: every slide's comments are one long line, in slide order, and the window shows as much of it as fits (founder,
  // 2 Dec: no empty space in the window). The line is drawn from the first comment in view to its end and the window cuts it; the page
  // counts what fits and moves by that (Next on by one window, Previous back by the same); a slide's tile jumps the comments to that slide. A slide with nothing to
  // fix has one line of its own, so every tile has somewhere to jump to ("Whole deck" with nothing has none: its tile shows the start).
  const BATCH = 3;   // the step when the page cannot measure the window (no layout)
  const tileName = (t, W) => (t.n ? String(t.n) : t.key === 'whole' ? W.deck_whole : W.not_in_deck);
  function lineOf(tiles) {
    const out = [];
    tiles.forEach((t, ti) => {
      const before = out.length;
      [['red', t.red], ['amber', t.amber], ['good', t.good]].forEach(([kind, items]) => items.forEach((it) => out.push({ tile: ti, kind, it })));
      if (out.length === before && t.key !== 'whole') out.push({ tile: ti, empty: true });
    });
    return out;
  }
  const firstOf = (line, ti) => Math.max(0, line.findIndex((e) => e.tile === ti));
  // Next and Previous go one slide at a time (founder, 4 Dec). `fit` is how many whole comments the window shows. A slide with more comments than fit
  // is paged inside first; then the next press starts the next slide. A slide with nothing to fix has its one "nothing" line, so it is never skipped.
  const endOf = (line, off) => { let e = off; while (e < line.length && line[e].tile === line[off].tile) e += 1; return e; };
  const nextOff = (line, off, fit) => { if (!line.length) return 0; const e = endOf(line, off), n = Math.max(1, fit || 1); return e - off > n ? off + n : (e < line.length ? e : off); };
  const prevOff = (line, off, fit) => { if (!line.length) return 0; const s = firstOf(line, line[off].tile); if (off > s) return Math.max(s, off - Math.max(1, fit || 1)); return s === 0 ? 0 : firstOf(line, line[s - 1].tile); };
  const canNext = (line, off, fit) => line.length > 0 && nextOff(line, off, fit) !== off;
  const MARK = { red: ['rn-m-r', '●'], amber: ['rn-m-a', '●'], good: ['rn-m-g', '✓'], empty: ['rn-m-g', '✓'] };
  function deck(v, W, st, pics) {
    const tiles = v.deck.tiles; if (!tiles.length) return '';
    const line = lineOf(tiles), off = Math.min(Math.max(0, st.off || 0), Math.max(0, line.length - 1)), win = line.slice(off);
    const worst = (t) => (t.red.length ? 'r' : t.amber.length ? 'a' : t.good.length ? 'g' : 'n');
    const cnt = (cls, n) => (n ? `<i class="${cls}">${n}</i>` : '');
    const strip = tiles.map((t, k) => `<button type="button" class="rn-dtile rn-w-${worst(t)}" data-tile="${k}" aria-pressed="${win.length > 0 && win[0].tile === k}"><span class="rn-shot">${t.n && pics && pics[t.n] ? `<img src="${esc(pics[t.n])}" alt="" loading="lazy">` : ''}<span class="rn-sn">${esc(tileName(t, W))}</span>${t.n && pics && pics[t.n] ? '' : '<span class="rn-bars"><u></u><u></u></span>'}</span><span class="rn-cnt">${cnt('rn-c-r', t.red.length)}${cnt('rn-c-a', t.amber.length)}${cnt('rn-c-g', t.good.length)}</span></button>`).join('');
    const entry = (e) => { const m = MARK[e.empty ? 'empty' : e.kind];
      if (e.empty) return `<div class="rn-dc" data-e><div class="rn-dh"><span class="${m[0]}">${m[1]}</span><b>${esc(W.deck_empty)}</b></div></div>`;
      const it = e.it; return `<div class="rn-dc" data-e><div class="rn-dh"><span class="${m[0]}">${m[1]}</span><b>${esc(it.what)}</b></div>${it.fix || it.why ? `<p>${esc(it.fix || '')}${it.why ? ` <span class="rn-grey-t">${esc(it.why)}</span>` : ''}</p>` : ''}</div>`; };
    // the comments of one slide go under one heading; a line between slides
    const groups = []; win.forEach((e) => { const g = groups[groups.length - 1]; if (g && g.tile === e.tile) g.items.push(e); else groups.push({ tile: e.tile, items: [e] }); });
    const body = groups.map((g) => { const t = tiles[g.tile]; return `<div class="rn-dg"><h3>${esc(t.n ? fill(W.slide_pill, { n: t.n }) : tileName(t, W))}</h3>${g.items.map(entry).join('')}</div>`; }).join('');
    return `<div class="rn-block rn-blue"><div class="rn-strip"><div class="rn-win" id="rn-win">${strip}</div></div>`
      + `<div class="rn-panel" id="rn-panel" data-off="${off}" data-len="${line.length}" data-slide="${win.length ? win[0].tile : 0}">${body}<div class="rn-fade"></div>`
      + `<div class="rn-dnav">${button(W.deck_prev, { id: 'rn-prev', disabled: off === 0, chip: '↑', chipLeft: true })}${button(W.deck_next, { id: 'rn-next', kind: 'dark', disabled: off >= line.length - 1, chip: '↓' })}</div></div></div>`;
  }

  // ---- Competitors, who tried (one lilac block with the questions to ask), rows of four columns ------------------------------------
  const initial = (n) => String(n || '').trim().slice(0, 1).toUpperCase();
  // A competitor's logo: only one we hold ourselves (assets/logos: startups by name, companies by slug), never a picture from another site;
  // without one, the initial in a circle. Its website: the address the research gave, shown as the bare domain.
  const logoOf = (name, L) => {
    if (!L) return null; const k = String(name || '').trim().toLowerCase(); if (!k) return null;
    const id = L.startups && L.startups[k]; if (id) return '/assets/logos/s-' + encodeURIComponent(id) + '.png';
    const slug = k.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return slug && L.companies && L.companies.indexOf(slug) >= 0 ? '/assets/logos/c-' + slug + '.png' : null;
  };
  const avatar = (name, L, cls) => { const src = logoOf(name, L); return src ? `<img class="${cls} ${cls}l" src="${esc(src)}" alt="" width="36" height="36" loading="lazy">` : `<span class="${cls}">${esc(initial(name))}</span>`; };
  const siteName = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '');
  function competitors(v, W, L) {
    if (!v.competitors.length) return `<p class="rn-small">${esc(W.comp_none)}</p>`;
    const col = (label, inner) => `<div><div class="rn-lab rn-lab-b">${esc(label)}</div>${inner}</div>`;
    // "In the news" is drawn only when some competitor has news; a competitor without news then gets a blank cell so the columns line up.
    const anyNews = v.competitors.some((c) => (c.news || []).length);
    const hl = (c, i) => (c.hasSrc && c.hasSrc[i] ? link(c.hasSrc[i], c.has[i], W, 'rn-ul') : esc(c.has[i]));   // a "They have" line links to the page it was read from
    return `<div class="rn-rows${anyNews ? '' : ' rn-nonews'}">${v.competitors.map((c) => `<div class="rn-crow"><div><div class="rn-who">${avatar(c.name, L, 'rn-av')}<b>${esc(c.name)}</b></div>${c.site ? `<p class="rn-site">${link(c.site, siteName(c.site), W, 'rn-ul')}</p>` : ''}${c.line ? `<p class="rn-grey-t">${esc(c.line)}</p>` : ''}</div>`
      + col(W.comp_has, c.has.length ? `<b class="rn-b16">${hl(c, 0)}</b>${c.has.length > 1 ? `<p class="rn-grey-t">${c.has.slice(1).map((_, k) => hl(c, k + 1)).join('. ')}</p>` : ''}` : '')
      + (c.news.length ? col(W.comp_news, c.news.map((n) => `<p>${n.src ? link(n.src, n.text, W, 'rn-ul') : esc(n.text)}</p>`).join('')) : anyNews ? '<div></div>' : '')
      + col(W.comp_backed, investors(c.backers.list)) + '</div>').join('')}</div>`;
  }
  const STATUS = { 'Acquired': 'rn-s-a', 'Changed direction': 'rn-s-c', 'Shut down': 'rn-s-s' };
  function tried(v, W) {
    if (!v.tried.length) return `<p class="rn-small">${esc(W.tried_none)}</p>`;
    return `<div class="rn-rows">${v.tried.map((t) => `<div class="rn-crow"><div><div class="rn-who"><span class="rn-av">${esc(initial(t.name))}</span><b>${esc(t.name)}</b></div>${t.years ? `<p class="rn-years">${esc(t.years)}</p>` : ''}</div>`
      + `<div><div class="rn-status ${STATUS[t.status] || ''}"><i></i>${esc(t.status)}</div><p class="rn-grey-t">${esc(t.happened)}</p></div>`
      + `<div class="rn-links">${t.src ? link(t.src, W.tried_read, W, 'rn-ul') : ''}${t.founders.filter((f) => f.url).map((f) => link(f.url, f.name, W, 'rn-ul')).join('')}</div>`
      + `<div>${(t.backers || []).length ? `<div class="rn-lab rn-lab-b">${esc(W.comp_backed)}</div>${investors(t.backers)}` : ''}</div></div>`).join('')}</div>`;   // investors: blank when we know none
  }
  const askFounders = (W) => `<div class="rn-askf">${P.subhead('askf', W.ask_founders)}<ol>${W.questions.map((q, i) => `<li><span>${i + 1}</span>${esc(q)}</li>`).join('')}</ol></div>`;
  const lilac = (v, W, L) => `<div class="rn-block rn-lilac">${competitors(v, W, L)}<div class="rn-sub" id="tried">${P.subhead('tried', W.fixed.tried)}${tried(v, W)}</div>${v.tried.length ? askFounders(W) : ''}</div>`;   // the questions are for the founders of those companies: nobody listed, no block

  // ---- your feedback: the founder's photo and quote, then the box ----------------------------------------------------------------
  function feedback(W, x) {
    return P.founderQuote(W, x && x.photo)
      + `<form class="rn-fb" id="rn-fb"><textarea id="rn-fbt" rows="4" maxlength="4000" placeholder="${esc(W.feedback_prompt)}" aria-label="${esc(W.feedback_prompt)}"></textarea><div class="rn-fbr">${button(W.feedback_send, { kind: 'dark', id: 'rn-fbs' })}</div><p class="rn-small" id="rn-fbm" aria-live="polite"></p></form>`;
  }

  // ---- the page -------------------------------------------------------------------------------------------------------------
  function render(v, W, S, x) {   // S is kept for the callers' sake and is not used: the phrases come with the view
    x = x || {}; const st = x.deck || { off: 0 };
    const Ww = Object.assign({}, W.words, { fixed: W.fixed });
    const toolbar = `<div class="rn-tool"><span class="rn-tt">${esc(Ww.toolbar_title)}</span><span class="rn-acts">${button(Ww.pdf, { kind: 'dark', id: 'rn-pdf' })}${button(Ww.ai, { id: 'rn-ai' })}${button(Ww.upload, { href: '/', id: 'rn-new' })}</span></div>`;   // "Upload a new version" opens the home page's box: a new report, 25 credits (founder, 3 Dec)
    return `${toolbar}<div class="rn-body">${result(v, Ww)}${strip(v, Ww)}${exceptional(v, Ww)}${facts(v, Ww)}${founders(v, Ww)}`
      + section(1, 'raise', Ww, raise(v, Ww, x)) + section(2, 'deck', Ww, deck(v, Ww, st, x.pics))
      + section(3, 'competitors', Ww, lilac(v, Ww, x.clogos))
      + (x.example ? '' : section(4, 'feedback', Ww, feedback(Ww, x))) + '</div>';   // the example report has no feedback section at all (founder, 4 Dec): nothing can be sent from it
  }

  // ---- the scores strip -------------------------------------------------------------------------------------------------------
  // Five area scores on one white strip under the result block, and a "?" that opens "How we score" (board "Report: the scores strip").
  // One part for the computer and the phone (the phone passes short: icons and numbers only). The total is not repeated here.
  // Colours: 7 to 10 green, 4 to 6 yellow, 1 to 3 red. An area with no number shows a dash. No strip when the report has no area scores.
  const AREA_ICON = {
    team: '<circle cx="7" cy="6.5" r="2.5"/><path d="M2 15c0-2.8 2.2-4.3 5-4.3s5 1.5 5 4.3M12.5 4.3a2.3 2.3 0 010 4.4M13.5 10.9c1.6.4 2.6 1.6 2.6 4.1"/>',
    idea: '<path d="M6.5 13h5M7.3 15.5h3.4M9 2.5a4.5 4.5 0 00-2.5 8.2c.5.4.8 1 .8 1.8h3.4c0-.8.3-1.4.8-1.8A4.5 4.5 0 009 2.5z"/>',
    moat: '<path d="M9 2l6 2.2v4.6c0 3.3-2.4 5.7-6 7-3.6-1.3-6-3.7-6-7V4.2z"/><path d="M6.5 9l1.8 1.8L11.5 7.5"/>',
    competition: '<path d="M4 16V3M4 3.5h8l-1.6 3 1.6 3H4"/>',
    traction: '<path d="M2.5 13.5l4.5-4.5 3 3 5.5-6M11.5 6h4v4"/>',
  };
  const areaIcon = (id) => `<span class="rn-ssi" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${AREA_ICON[id] || ''}</svg></span>`;
  const areaTone = (n) => (n == null ? 'rn-ss-n' : n >= 7 ? 'rn-ss-g' : n >= 4 ? 'rn-ss-y' : 'rn-ss-r');
  const weightText = (n) => String(n).replace(/\.0$/, '');
  function strip(v, W, o) {
    const areas = v && v.result && v.result.areas; if (!Array.isArray(areas) || !areas.length) return '';
    const short = !!(o && o.short), names = W.areas || {}, long = W.areas_long || names;
    const cell = (a) => `<span class="rn-ssc" role="listitem" aria-label="${esc(long[a.id] || a.id)}: ${a.score == null ? '–' : a.score}">${areaIcon(a.id)}${short ? '' : `<span class="rn-ssl">${esc(names[a.id] || a.id)}</span>`}<b class="${areaTone(a.score)}">${a.score == null ? '–' : esc(a.score)}</b></span>`;
    const row = (a) => `<div class="rn-howr">${areaIcon(a.id)}<span>${esc(long[a.id] || a.id)}</span><i>${esc(fill(W.how_counts, { n: weightText(a.weight) }))}</i></div>`;
    return `<div class="rn-ss${short ? ' rn-ss-short' : ''}"><div class="rn-ssrow" role="list" aria-label="${esc(W.areas_aria)}">${areas.map(cell).join('')}</div>`
      + `<button type="button" class="rn-ssq" id="rn-ssq" aria-expanded="false" aria-controls="rn-how" aria-label="${esc(W.how_title)}">?</button>`
      + `<div class="rn-how" id="rn-how" role="dialog" aria-label="${esc(W.how_title)}" hidden><h3>${esc(W.how_title)}</h3><p>${esc(W.how_sub)}</p>${areas.map(row).join('')}</div></div>`;
  }
  // The "?" opens and closes the card; a press anywhere else, or Escape, closes it. Called by both pages after they draw.
  function wireStrip(root, doc) {
    const q = root.querySelector('#rn-ssq'), card = root.querySelector('#rn-how'); if (!q || !card) return;
    const set = (open) => { card.hidden = !open; q.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    q.addEventListener('click', (e) => { e.stopPropagation(); set(card.hidden); });
    card.addEventListener('click', (e) => e.stopPropagation());
    const d = doc || (typeof document !== 'undefined' ? document : null); if (!d || root.__ssWired) return; root.__ssWired = true;
    d.addEventListener('click', () => { const c = root.querySelector('#rn-how'), b = root.querySelector('#rn-ssq'); if (c && !c.hidden) { c.hidden = true; if (b) b.setAttribute('aria-expanded', 'false'); } });
    d.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const c = root.querySelector('#rn-how'), b = root.querySelector('#rn-ssq'); if (c && !c.hidden) { c.hidden = true; if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); } } });
  }

  // ---- Copy for AI and Download PDF: both built from the view's blocks, nothing else --------------------------------------------
  function blocksOf(v, W) {
    const w = Object.assign({}, W.words, { fixed: W.fixed }), out = [], r = v.result;
    out.push({ k: 'h1', t: w.toolbar_title }, { k: 'p', t: [r.score != null ? `${w.tile_score}: ${r.score}/10` : '', r.fit != null ? `${w.tile_fit}: ${r.fit}` : '', `${w.tile_red}: ${r.red}`].filter(Boolean).join(' · ') });
    if (r.summary) out.push({ k: 'p', t: r.summary });
    if (Array.isArray(r.areas) && r.areas.length) out.push({ k: 'p', t: r.areas.map((a) => `${(w.areas_long || {})[a.id] || a.id}: ${a.score == null ? '–' : a.score}`).join(' · ') });
    // Same order and same words as the page: the strongest thing first (the view puts it first), no number on a card,
    // and under a card "We found:" with the amount when a page states one and the page's address.
    // Nothing found: no heading and no line (rule 0.2, a block with nothing in it is not drawn).
    if (v.exceptional.cards.length) out.push({ k: 'h2', t: w.fixed.exceptional });
    v.exceptional.cards.forEach((c) => {
      out.push({ k: 'p', t: `${c.kind ? c.kind + ': ' : ''}${c.what}${c.why ? ' ' + c.why : ''}${c.where ? ' (' + c.where + ')' : ''}` });
      if (c.more) out.push({ k: 'p', t: `${w.exc_found} ${c.more.amount ? c.more.amount + ' ' : ''}${c.more.text}${/^https?:\/\//i.test(c.more.src || '') ? ' ' + c.more.src : ''}`, url: /^https?:\/\//i.test(c.more.src || '') ? c.more.src : null });
    });
    out.push({ k: 'h2', t: w.fixed.raise }, { k: 'p', t: [`${w.fact_stage}: ${v.facts.stage || ''}${v.facts.stage && v.facts.stage_note ? ' (' + v.facts.stage_note + ')' : ''}`, `${w.fact_country}: ${v.facts.country || ''}`, `${w.fact_sectors}: ${v.facts.sectors.join(', ')}`, `${w.fact_ask}: ${v.facts.ask != null ? usd(v.facts.ask) : w.ask_missing}`].join(' · ') });
    (v.founders || []).forEach((f) => out.push({ k: 'p', t: `${f.name}${f.line && f.line.length ? ': ' + f.line.map((x) => x.text).join(' · ') : ''}` }));

    v.raise.firms.rows.forEach((f, i) => out.push({ k: 'p', t: `${i + 1}. ${f.name}${f.want ? ' — ' + f.want.text + (f.want.have ? ' / ' + f.want.have : '') : ''}` }));
    // The ask chart as words and numbers, in the page's place (after the firms): the caption line, then the highest, lowest and latest
    // quarterly average with their quarters. Fewer than 5 rounds in all: the line the page shows instead.
    const rd = v.raise.rounds, pts = rd && rd.points ? rd.points : [];
    out.push({ k: 'h3', t: w.ask_title });
    if (pts.length < 5) out.push({ k: 'p', t: w.ask_none });
    else {
      out.push({ k: 'p', t: fill(w.ask_line, { n: rd.n, stage: rd.stage, sector: rd.sector || '', months: rd.months }) });
      askMarks(rd).forEach((m) => out.push({ k: 'p', t: `${m.kind === 'hi' ? w.ask_hi : m.kind === 'lo' ? w.ask_lo : w.ask_now}: ${short(m.q.m)} (${m.q.label})` }));
    }
    const pe = v.raise.peers;
    out.push({ k: 'h3', t: w.peers_title });
    if (!pe) out.push({ k: 'p', t: w.peers_none });
    else { const m = pe.mine || {}; [[pe.uni, w.peer_uni_t, pe.unis, m.uni], [pe.co, w.peer_co_t, pe.cos, m.co], [pe.built, w.peer_built_t, [], m.built]].forEach(([pct, t, l, has]) =>
      out.push({ k: 'p', t: `${pct}%: ${t}${(l || []).length ? ' (' + l.join(', ') + ')' : ''}${has === true ? '. ' + w.peer_yours + '.' : ''}` })); }
    out.push({ k: 'h2', t: w.fixed.deck });
    v.deck.tiles.forEach((t) => { const n = tileName(t, w); [['red', w.deck_red], ['amber', w.deck_amber], ['good', w.deck_good]].forEach(([k, lab]) => t[k].forEach((it) => out.push({ k: 'p', t: `${n} · ${lab}: ${it.what}${it.fix ? ' → ' + it.fix : ''}` }))); });
    // Competitors and who tried before carry what the page's columns carry (founder, 3 Dec: the PDF follows every change of the page):
    // They have, In the news with each source, Backed by (at most 5); for those who tried: years, status, what happened, the source,
    // the founders, and their investors when we know any.
    const names = (l) => (l || []).slice(0, 5).map((x) => x.name).filter(Boolean).join(', ');
    out.push({ k: 'h2', t: w.fixed.competitors });
    if (!v.competitors.length) out.push({ k: 'p', t: w.comp_none });
    v.competitors.forEach((c) => {
      out.push({ k: 'p', t: `${c.name}${c.line ? ': ' + c.line : ''}` });
      if ((c.has || []).length) out.push({ k: 'p', t: `${w.comp_has}: ${c.has.join('; ')}` });
      (c.news || []).forEach((n) => { const t = n && (n.text || n.what); if (t) out.push({ k: 'p', t: `${w.comp_news}: ${t}${n.src ? ' ' + n.src : ''}`, url: n.src || null }); });
      if (c.backers && names(c.backers.list)) out.push({ k: 'p', t: `${w.comp_backed}: ${names(c.backers.list)}` });
    });
    out.push({ k: 'h2', t: w.fixed.tried });
    v.tried.forEach((t) => {
      out.push({ k: 'p', t: `${t.name}${t.years ? ', ' + t.years : ''}${t.status ? ' (' + t.status + ')' : ''}: ${t.happened}${t.src ? ' ' + t.src : ''}`, url: t.src || null });
      const f = (t.founders || []).map((x) => x.name).filter(Boolean).join(', '); if (f) out.push({ k: 'p', t: f });
      if (names(t.backers)) out.push({ k: 'p', t: `${w.comp_backed}: ${names(t.backers)}` });
    });
    return out;
  }
  const aiText = (v, W) => blocksOf(v, W).map((b) => (b.k === 'h1' ? '# ' : b.k === 'h2' ? '\n## ' : b.k === 'h3' ? '\n### ' : '') + b.t).join('\n');
  function pdfDoc(v, W) {
    const b = blocksOf(v, W).map((x) => (x.k === 'h1' ? { text: x.t, fontSize: 24, bold: true, margin: [0, 0, 0, 8] } : x.k === 'h2' ? { text: x.t, fontSize: 15, bold: true, margin: [0, 16, 0, 6], headlineLevel: 1 } : x.k === 'h3' ? { text: x.t, fontSize: 12, bold: true, margin: [0, 10, 0, 4] } : x.url ? { text: [{ text: x.t.slice(0, x.t.length - x.url.length) }, { text: x.url, link: x.url, color: '#0A6B43', decoration: 'underline' }], margin: [0, 2, 0, 2] } : { text: x.t, margin: [0, 2, 0, 2] }));
    return { pageSize: 'LETTER', pageMargins: [72, 72, 72, 72], info: { title: W.words.toolbar_title, author: 'Regretamin' }, defaultStyle: { font: 'Geist', fontSize: 10.5, lineHeight: 1.25, color: '#10201C' }, content: b,
      pageBreakBefore: (node, following) => node.headlineLevel === 1 && following.length === 0 };
  }

  const API = { avatar, siteName, strip, wireStrip, investors, render, result, exceptional, facts, founders, raise, deck, competitors, tried, lilac, feedback, askChart, askCurve, askQuarters, askMarks, blocksOf, aiText, pdfDoc, BATCH, lineOf, firstOf, nextOff, prevOff, canNext };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RNReport = API;
})(typeof window !== 'undefined' ? window : this);
