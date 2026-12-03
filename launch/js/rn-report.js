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
    return `<section class="rn-result" aria-label="Result">${pic}<div class="rn-rbody"><div><h1 class="rn-phrase">${esc(phrase)}</h1>${line ? `<p class="rn-rline">${line}</p>` : ''}</div>`
      + `<div class="rn-tiles">${tile('rn-t-score', r.score != null ? String(Math.round(r.score * 10) / 10) : '–', W.tile_score, r.score != null ? ' /10' : '')}${tile('rn-t-fit', r.fit != null ? String(r.fit) : '–', W.tile_fit)}${tile('rn-t-red', String(r.red), W.tile_red)}</div></div></section>`;
  }

  // ---- what's exceptional ---------------------------------------------------------------------------------------------------
  // Every exceptional card carries the fixed mark 12/10 (off the scale), as on the boards and on the old report. It is a mark, not a score from the data.
  const TWELVE = '<span class="rn-twelve" aria-label="12 out of 10">12<small>/10</small></span>';
  function exceptional(v, W) {
    const e = v.exceptional;
    // What our own search found about this (a founder's earlier company): the sentence, the amount when a page states one, and the page.
    const found = (c, W) => (c.more ? `<p class="rn-found"><b>${esc(W.exc_found)}</b> ${c.more.amount ? `<span class="rn-amt">${esc(c.more.amount)}</span> ` : ''}${link(c.more.src, c.more.text, W, 'rn-ul')}</p>` : '');
    const card = (c) => `<div class="rn-card rn-exc"><div class="rn-excrow"><span class="rn-pill">${esc(c.kind || '')}</span>${TWELVE}</div><p class="rn-h3">${esc(c.what)}</p>${c.why ? `<p class="rn-small">${esc(c.why)}</p>` : ''}${found(c, W)}${c.where ? `<span class="rn-slidepill">${esc(c.where)}</span>` : ''}</div>`;
    const none = e.cards.length === 0 ? `<p class="rn-small">${esc(W.exceptional_none)}</p>` : '';
    return `<section class="rn-block rn-green" id="exceptional" aria-label="${esc(W.fixed.exceptional)}">${P.subhead('exceptional', W.fixed.exceptional)}<div class="rn-cards">${e.cards.map(card).join('')}</div>${none}</section>`;
  }

  // ---- facts: always Stage, Country, Sectors, Ask ---------------------------------------------------------------------------
  function facts(v, W) {
    const f = v.facts, none = W.fact_empty;
    const cell = (label, val, red) => `<div class="rn-fact"><span class="rn-lab">${esc(label)}</span><b${red ? ' class="rn-redv"' : ''}>${esc(val)}</b></div>`;
    return `<section class="rn-facts" aria-label="Facts">${cell(W.fact_stage, f.stage || none)}${cell(W.fact_country, f.country || none)}${cell(W.fact_sectors, f.sectors.length ? f.sectors.join(', ') : none)}${cell(W.fact_ask, f.ask != null ? usd(f.ask) : W.ask_missing, f.ask == null)}</section>`;
  }

  // ---- Your raise -----------------------------------------------------------------------------------------------------------
  // The ask chart: each similar round is a ring dot (date along the bottom, amount up the side); the founder's ask is a band across the
  // chart with a bracket on the right. The deck holds one ask, so the band is as thin as the ask; a range (ask_lo, ask_hi) draws as a band.
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const niceStep = (max) => { const raw = max / 6, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
  function askChart(rd, W) {
    const pts = rd && rd.points ? rd.points : [];
    if (pts.length < 5) return `<p class="rn-small">${esc(W.ask_none)}</p>`;
    const lo = rd.ask_lo != null ? rd.ask_lo : rd.ask, hi = rd.ask_hi != null ? rd.ask_hi : rd.ask;
    // The scale covers 95 in 100 rounds (and the ask). A few giant rounds would otherwise press every other dot onto the bottom line
    // (first real report, 3 Dec: two rounds of $300M and $480M among 460). Those above the scale are counted under the chart, not drawn.
    const sorted = pts.map((p) => p[1]).sort((u, v) => u - v), p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const top = Math.max(p95, hi == null ? 0 : hi * 1.25), step = niceStep(top), ymax = Math.ceil(top / step) * step || step;
    const shown = pts.filter((p) => p[1] <= ymax), off = pts.length - shown.length, rad = shown.length > 150 ? 0.55 : shown.length > 60 ? 0.75 : 1;
    const X0 = 52, X1 = 872, Y0 = 300, Y1 = 20, y = (a) => Y0 - (Y0 - Y1) * (a / ymax);
    const t0 = day(pts.reduce((m, p) => (p[0] < m ? p[0] : m), pts[0][0])), t1 = day(pts.reduce((m, p) => (p[0] > m ? p[0] : m), pts[0][0]));
    const x = (iso) => X0 + (X1 - X0) * (t1 === t0 ? 0.5 : (day(iso) - t0) / (t1 - t0));
    const axisY = []; for (let a = 0; a <= ymax + 1e-6; a += step) axisY.push(a);
    const money = (a) => (a === 0 ? '$0M' : a >= 1e6 ? '$' + (Math.round(a / 1e5) / 10).toString().replace(/\.0$/, '') + 'M' : '$' + Math.round(a / 1e3) + 'K');
    const grid = axisY.map((a) => `<line x1="${X0}" x2="${X1}" y1="${y(a).toFixed(1)}" y2="${y(a).toFixed(1)}" stroke="#DDE6E2"/><text x="42" y="${(y(a) + 5).toFixed(1)}" text-anchor="end" class="rn-cx">${esc(money(a))}</text>`).join('');
    const d0 = new Date(t0), ticks = []; for (let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1)); m.getTime() <= t1; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 3, 1))) ticks.push(m);
    const xl = ticks.map((m) => { const tx = Math.max(X0, X0 + (X1 - X0) * ((m.getTime() - t0) / ((t1 - t0) || 1))); return `<text x="${tx.toFixed(1)}" y="328" text-anchor="middle" class="rn-cx">${MON[m.getUTCMonth()]} ’${String(m.getUTCFullYear()).slice(2)}</text>`; }).join('');
    const dots = shown.map((p) => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${(9 * rad).toFixed(1)}" class="rn-cd"${rad < 1 ? ' style="stroke-width:1.8"' : ''}/>`).join('');
    let band = '';
    if (lo != null && hi != null) {
      const yh = y(hi), yl = y(lo), bh = Math.max(yl - yh, 16), yt = yh - (bh - (yl - yh)) / 2;
      band = `<line x1="${X0}" x2="${X1}" y1="${yh.toFixed(1)}" y2="${yh.toFixed(1)}" class="rn-ca"/>` + (yl - yh > 1 ? `<line x1="${X0}" x2="${X1}" y1="${yl.toFixed(1)}" y2="${yl.toFixed(1)}" class="rn-ca"/>` : '')
        + `<path d="M882 ${yt.toFixed(1)} h8 v${bh.toFixed(1)} h-8" class="rn-cbr"/>${String(W.ask_label || '').split(/\s+/, 2).map((w, i) => `<text x="898" y="${(yt + bh / 2 - 2 + i * 18).toFixed(1)}" class="rn-ct">${esc(w)}</text>`).join('')}`;
    }
    return `<div class="rn-chart"><svg viewBox="0 0 936 340" role="img" aria-label="${esc(fill(W.ask_title, {}))}">${grid}${xl}${band}${dots}</svg><p class="rn-cap">${esc(fill(W.ask_line, { n: rd.n, stage: rd.stage, sector: rd.sector || '', months: rd.months }))}${off ? ' ' + esc(fill(off === 1 ? W.ask_off_one : W.ask_off, { n: off, cap: money(ymax) })) : ''}</p></div>`;
  }
  function peers(p, W) {
    if (!p) return `<p class="rn-small">${esc(W.peers_none)}</p>`;
    const c = (pill, pct, text, names) => `<div class="rn-card rn-peer"><div class="rn-row"><span class="rn-pill rn-grey">${esc(pill)}</span><b class="rn-big">${pct}%</b></div><p class="rn-h3">${esc(text)}</p>${names.length ? `<p class="rn-small">${esc(names.join(', '))}</p>` : ''}</div>`;
    return `<div class="rn-cards">${c(W.peer_uni, p.uni, W.peer_uni_t, p.unis)}${c(W.peer_co, p.co, W.peer_co_t, p.cos)}${c(W.peer_built, p.built, W.peer_built_t, [])}</div>`;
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
  function competitors(v, W) {
    if (!v.competitors.length) return `<p class="rn-small">${esc(W.comp_none)}</p>`;
    const col = (label, inner) => `<div><div class="rn-lab rn-lab-b">${esc(label)}</div>${inner}</div>`;
    return `<div class="rn-rows">${v.competitors.map((c) => `<div class="rn-crow"><div><div class="rn-who"><span class="rn-av">${esc(initial(c.name))}</span><b>${esc(c.name)}</b></div>${c.line ? `<p class="rn-grey-t">${esc(c.line)}</p>` : ''}</div>`
      + col(W.comp_has, c.has.length ? `<b class="rn-b16">${esc(c.has[0])}</b>${c.has.length > 1 ? `<p class="rn-grey-t">${esc(c.has.slice(1).join('. '))}</p>` : ''}` : '')
      + col(W.comp_news, c.news.length ? c.news.map((n) => `<p>${n.src ? link(n.src, n.text, W, 'rn-ul') : esc(n.text)}</p>`).join('') : '')
      + col(W.comp_backed, c.backers.list.length ? `<p class="rn-grey-t">${esc(c.backers.list.map((b) => b.name).join(', '))}</p>` : '') + '</div>').join('')}</div>`;
  }
  const STATUS = { 'Acquired': 'rn-s-a', 'Changed direction': 'rn-s-c', 'Shut down': 'rn-s-s' };
  function tried(v, W) {
    if (!v.tried.length) return `<p class="rn-small">${esc(W.tried_none)}</p>`;
    return `<div class="rn-rows">${v.tried.map((t) => `<div class="rn-crow"><div><div class="rn-who"><span class="rn-av">${esc(initial(t.name))}</span><b>${esc(t.name)}</b></div>${t.years ? `<p class="rn-years">${esc(t.years)}</p>` : ''}</div>`
      + `<div><div class="rn-status ${STATUS[t.status] || ''}"><i></i>${esc(t.status)}</div><p class="rn-grey-t">${esc(t.happened)}</p></div>`
      + `<div class="rn-links">${t.src ? link(t.src, W.tried_read, W, 'rn-ul') : ''}${t.founders.filter((f) => f.url).map((f) => link(f.url, f.name, W, 'rn-ul')).join('')}</div></div>`).join('')}</div>`;
  }
  const askFounders = (W) => `<div class="rn-askf">${P.subhead('askf', W.ask_founders)}<ol>${W.questions.map((q, i) => `<li><span>${i + 1}</span>${esc(q)}</li>`).join('')}</ol></div>`;
  const lilac = (v, W) => `<div class="rn-block rn-lilac">${competitors(v, W)}<div class="rn-sub" id="tried">${P.subhead('tried', W.fixed.tried)}${tried(v, W)}</div>${askFounders(W)}</div>`;

  // ---- your feedback: the founder's photo and quote, then the box ----------------------------------------------------------------
  function feedback(W, x) {
    return P.founderQuote(W, x && x.photo)
      + `<form class="rn-fb" id="rn-fb"><textarea id="rn-fbt" rows="4" maxlength="4000" placeholder="${esc(W.feedback_prompt)}" aria-label="${esc(W.feedback_prompt)}"></textarea><div class="rn-fbr">${button(W.feedback_send, { kind: 'dark', id: 'rn-fbs' })}</div><p class="rn-small" id="rn-fbm" aria-live="polite"></p></form>`;
  }

  // ---- the page -------------------------------------------------------------------------------------------------------------
  function render(v, W, S, x) {   // S is kept for the callers' sake and is not used: the phrases come with the view
    x = x || {}; const st = x.deck || { off: 0 };
    const Ww = Object.assign({}, W.words, { fixed: W.fixed });
    const toolbar = `<div class="rn-tool"><span class="rn-tt">${esc(Ww.toolbar_title)}</span><span class="rn-acts">${button(Ww.pdf, { kind: 'dark', id: 'rn-pdf' })}${button(Ww.ai, { id: 'rn-ai' })}</span></div>`;
    return `${toolbar}<div class="rn-body">${result(v, Ww)}${exceptional(v, Ww)}${facts(v, Ww)}`
      + section(1, 'raise', Ww, raise(v, Ww, x)) + section(2, 'deck', Ww, deck(v, Ww, st, x.pics))
      + section(3, 'competitors', Ww, lilac(v, Ww))
      + section(4, 'feedback', Ww, feedback(Ww, x)) + '</div>';
  }

  // ---- Copy for AI and Download PDF: both built from the view's blocks, nothing else --------------------------------------------
  function blocksOf(v, W) {
    const w = Object.assign({}, W.words, { fixed: W.fixed }), out = [], r = v.result;
    out.push({ k: 'h1', t: w.toolbar_title }, { k: 'p', t: [r.score != null ? `${w.tile_score}: ${r.score}/10` : '', r.fit != null ? `${w.tile_fit}: ${r.fit}` : '', `${w.tile_red}: ${r.red}`].filter(Boolean).join(' · ') });
    out.push({ k: 'h2', t: w.fixed.exceptional }); v.exceptional.cards.forEach((c) => out.push({ k: 'p', t: `${c.what}${c.why ? ' ' + c.why : ''}${c.where ? ' (' + c.where + ')' : ''}` }));
    out.push({ k: 'h2', t: w.fixed.raise }, { k: 'p', t: [`${w.fact_stage}: ${v.facts.stage || ''}`, `${w.fact_country}: ${v.facts.country || ''}`, `${w.fact_sectors}: ${v.facts.sectors.join(', ')}`, `${w.fact_ask}: ${v.facts.ask != null ? usd(v.facts.ask) : w.ask_missing}`].join(' · ') });
    v.raise.firms.rows.forEach((f, i) => out.push({ k: 'p', t: `${i + 1}. ${f.name}${f.want ? ' — ' + f.want.text + (f.want.have ? ' / ' + f.want.have : '') : ''}` }));
    out.push({ k: 'h2', t: w.fixed.deck });
    v.deck.tiles.forEach((t) => { const n = tileName(t, w); [['red', w.deck_red], ['amber', w.deck_amber], ['good', w.deck_good]].forEach(([k, lab]) => t[k].forEach((it) => out.push({ k: 'p', t: `${n} · ${lab}: ${it.what}${it.fix ? ' → ' + it.fix : ''}` }))); });
    out.push({ k: 'h2', t: w.fixed.competitors }); v.competitors.forEach((c) => out.push({ k: 'p', t: `${c.name}${c.line ? ': ' + c.line : ''}` }));
    out.push({ k: 'h2', t: w.fixed.tried }); v.tried.forEach((t) => out.push({ k: 'p', t: `${t.name}${t.status ? ' (' + t.status + ')' : ''}: ${t.happened}` }));
    return out;
  }
  const aiText = (v, W) => blocksOf(v, W).map((b) => (b.k === 'h1' ? '# ' : b.k === 'h2' ? '\n## ' : '') + b.t).join('\n');
  function pdfDoc(v, W) {
    const b = blocksOf(v, W).map((x) => (x.k === 'h1' ? { text: x.t, fontSize: 24, bold: true, margin: [0, 0, 0, 8] } : x.k === 'h2' ? { text: x.t, fontSize: 15, bold: true, margin: [0, 16, 0, 6], headlineLevel: 1 } : { text: x.t, margin: [0, 2, 0, 2] }));
    return { pageSize: 'LETTER', pageMargins: [72, 72, 72, 72], info: { title: W.words.toolbar_title, author: 'Regretamin' }, defaultStyle: { font: 'Geist', fontSize: 10.5, lineHeight: 1.25, color: '#10201C' }, content: b,
      pageBreakBefore: (node, following) => node.headlineLevel === 1 && following.length === 0 };
  }

  const API = { render, result, exceptional, facts, raise, deck, competitors, tried, lilac, feedback, askChart, blocksOf, aiText, pdfDoc, BATCH, lineOf, firstOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RNReport = API;
})(typeof window !== 'undefined' ? window : this);
