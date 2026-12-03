/* The new report page, desktop (onboarding step 2, board 2). Draws the blocks of the view that /api/report-view returns, in the build
   plan's order: result, what's exceptional, facts, Your raise, Your deck, Competitors and Who tried this before, Your feedback.
   render() is a pure function of (view, words, scores, extras) so it can be tested; the controller at the bottom reads the page's
   address, the sign-in and the pictures, and moves the deck window. Words come from rn-words.json, phrases from rn-scores.json:
   nothing is spelled out here except the six fixed headers' places. */
(function (root) {
  const P = root.RN || (typeof require !== 'undefined' ? require('./rn-parts.js') : null);
  const { esc, fill, link, button, firmRow, founderQuote } = P;
  const usd = (n) => (n == null ? '' : n >= 1e6 ? '$' + (Math.round(n / 1e5) / 10).toString().replace(/\.0$/, '') + 'M' : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + Math.round(n));
  const num = (n) => Number(n).toLocaleString('en-US');
  const H = (words, key) => words.fixed[key];
  const section = (n, key, words, inner) => `<section class="rn-sec" id="${key}" aria-label="${esc(H(words, key))}"><div class="rn-sh"><span class="rn-num">${String(n).padStart(2, '0')}</span><h2>${esc(H(words, key))}</h2></div>${inner}</section>`;

  // ---- result ---------------------------------------------------------------------------------------------------------------
  // The phrase of the score's range and its picture. A range with no phrase yet shows the plain sentence; a missing picture shows
  // the phrase alone (no empty frame).
  function result(v, W) {
    const r = v.result, ph = r.phrase;
    const phrase = ph && ph.text ? ph.text : (r.score != null ? fill(W.score_fallback, { n: Math.round(r.score * 10) / 10 }) : '');
    const pic = ph && ph.pic ? `<img class="rn-rpic" src="${esc(ph.pic)}" alt="" width="300" height="300">` : '';
    const line = r.topline != null ? fill(W.result_line, { n: `<b>${esc(num(r.topline))}</b>` }).replace(/&lt;b&gt;/g, '<b>') : W.result_line_none;
    const tile = (cls, n, label) => `<div class="rn-tile ${cls}"><b>${esc(n)}</b><span>${esc(label)}</span></div>`;
    return `<section class="rn-result${pic ? '' : ' rn-nopic'}" aria-label="Result">${pic}<div class="rn-rbody"><h1 class="rn-phrase">${esc(phrase)}</h1>${line ? `<p class="rn-rline">${line}</p>` : ''}`
      + `<div class="rn-tiles">${tile('rn-t-score', r.score != null ? String(Math.round(r.score * 10) / 10) : '–', W.tile_score)}${tile('rn-t-fit', r.fit != null ? String(r.fit) : '–', W.tile_fit)}${tile('rn-t-red', String(r.red), W.tile_red)}</div></div></section>`;
  }

  // ---- what's exceptional ---------------------------------------------------------------------------------------------------
  function exceptional(v, W) {
    const e = v.exceptional;
    const card = (c) => `<div class="rn-card rn-exc"><span class="rn-pill">${esc(c.kind || '')}</span><p class="rn-h3">${esc(c.what)}</p>${c.why ? `<p class="rn-small">${esc(c.why)}</p>` : ''}${c.where ? `<span class="rn-slidepill">${esc(c.where)}</span>` : ''}</div>`;
    const short = e.cards.length === 0 ? `<p class="rn-small">${esc(W.exceptional_none)}</p>` : '';
    return `<section class="rn-block rn-green" id="exceptional" aria-label="${esc(W.fixed.exceptional)}"><h2 class="rn-bt">${esc(W.fixed.exceptional)}</h2><div class="rn-cards">${e.cards.map(card).join('')}</div>${short}</section>`;
  }

  // ---- facts: always Stage, Country, Sectors, Ask ---------------------------------------------------------------------------
  function facts(v, W) {
    const f = v.facts, none = W.fact_empty;
    const cell = (label, val, red) => `<div class="rn-fact"><span class="rn-lab">${esc(label)}</span><b${red ? ' class="rn-redv"' : ''}>${esc(val)}</b></div>`;
    return `<section class="rn-facts" aria-label="Facts">${cell(W.fact_stage, f.stage || none)}${cell(W.fact_country, f.country || none)}${cell(W.fact_sectors, f.sectors.length ? f.sectors.join(', ') : none)}${cell(W.fact_ask, f.ask != null ? usd(f.ask) : W.ask_missing, f.ask == null)}</section>`;
  }

  // ---- Your raise -----------------------------------------------------------------------------------------------------------
  function askChart(rd, W) {
    if (!rd || !rd.amounts || rd.amounts.length < 5) return `<p class="rn-small">${esc(W.ask_none)}</p>`;
    const a = rd.amounts, ask = rd.ask, lo = Math.min(a[0], ask == null ? a[0] : ask), hi = Math.max(a[a.length - 1], ask == null ? 0 : ask);
    const w = 936, h = 200, x = (n) => 24 + (w - 48) * (hi === lo ? 0.5 : (n - lo) / (hi - lo));
    const dots = a.map((n, i) => `<circle cx="${x(n).toFixed(1)}" cy="${(70 + (i % 5) * 14).toFixed(0)}" r="4.5" class="rn-cd"/>`).join('');
    const band = rd.p25 != null && rd.p75 != null ? `<rect x="${x(rd.p25).toFixed(1)}" y="40" width="${Math.max(2, x(rd.p75) - x(rd.p25)).toFixed(1)}" height="120" class="rn-cb"/>` : '';
    const mark = ask != null ? `<line x1="${x(ask).toFixed(1)}" x2="${x(ask).toFixed(1)}" y1="24" y2="176" class="rn-ca"/><text x="${x(ask).toFixed(1)}" y="18" text-anchor="middle" class="rn-ct">${esc(usd(ask))}</text>` : '';
    const axis = [lo, rd.p50, hi].filter((n) => n != null).map((n) => `<text x="${x(n).toFixed(1)}" y="${h - 6}" text-anchor="middle" class="rn-cx">${esc(usd(n))}</text>`).join('');
    return `<div class="rn-chart"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(W.ask_title)}">${band}${dots}${mark}${axis}</svg><p class="rn-small">${esc(fill(W.ask_line, { n: rd.n, stage: rd.stage, sector: rd.sector || '', months: rd.months }))}</p></div>`;
  }
  function peers(p, W) {
    if (!p) return `<p class="rn-small">${esc(W.peers_none)}</p>`;
    const c = (pill, pct, text, names) => `<div class="rn-card"><div class="rn-row"><span class="rn-pill rn-grey">${esc(pill)}</span><b class="rn-big">${pct}%</b></div><p class="rn-h3">${esc(text)}</p>${names.length ? `<p class="rn-small">${esc(names.join(', '))}</p>` : ''}</div>`;
    return `<div class="rn-cards">${c(W.peer_uni, p.uni, W.peer_uni_t, p.unis)}${c(W.peer_co, p.co, W.peer_co_t, p.cos)}${c(W.peer_built, p.built, W.peer_built_t, [])}</div>`;
  }
  function raise(v, W, logos) {
    const r = v.raise, rows = r.firms.rows;
    const table = rows.length ? `<div class="rn-table" role="table"><div class="rn-th" role="row"><span></span><span>${esc(W.col_firm)}</span><span>${esc(W.col_fit)}</span><span>${esc(W.col_want)}</span><span>${esc(W.col_status)}</span></div>${rows.map((f, i) => firmRow(f, i, W, logos)).join('')}`
      + `<div class="rn-seeall"><span class="rn-avs">${r.firms.avatars.map((n) => `<i>${esc(P.initials(n))}</i>`).join('')}</span><b>${esc(W.fit_more)}</b>${button(r.firms.fit != null ? fill(W.fit_all, { n: r.firms.fit }) : W.fit_all_none, { kind: 'red', href: `${r.investors_path}?report=${encodeURIComponent(v.id)}` })}</div></div>` : '';
    return `<div class="rn-block rn-cream">${table}</div><h3 class="rn-bt2">${esc(W.ask_title)}</h3><div class="rn-whitebox">${askChart(r.rounds, W)}</div><h3 class="rn-bt2">${esc(W.peers_title)}</h3>${peers(r.peers, W)}`;
  }

  // ---- Your deck: every slide's comments are one long line, in slide order, and the window shows a batch of it. The buttons move the
  // comments (Next on by one batch, Previous back by the same); a slide's tile jumps the comments to that slide. A slide with nothing to
  // fix has one line of its own, so every tile has somewhere to jump to.
  const BATCH = 3;   // comments in the window
  const tileName = (t, W) => (t.n ? String(t.n) : t.key === 'whole' ? W.deck_whole : W.not_in_deck);
  function lineOf(tiles) {
    const out = [];
    tiles.forEach((t, ti) => {
      const before = out.length;
      [['red', t.red], ['amber', t.amber], ['good', t.good]].forEach(([kind, items]) => items.forEach((it) => out.push({ tile: ti, kind, it })));
      if (out.length === before) out.push({ tile: ti, empty: true });
    });
    return out;
  }
  const firstOf = (line, ti) => Math.max(0, line.findIndex((e) => e.tile === ti));
  function deck(v, W, st, pics) {
    const tiles = v.deck.tiles; if (!tiles.length) return '';
    const line = lineOf(tiles), off = Math.min(Math.max(0, st.off || 0), line.length - 1), win = line.slice(off, off + BATCH), on = win[0].tile;
    const worst = (t) => (t.red.length ? 'r' : t.amber.length ? 'a' : t.good.length ? 'g' : 'n');
    const strip = tiles.map((t, k) => `<button type="button" class="rn-dtile rn-w-${worst(t)}" data-tile="${k}" aria-pressed="${win.some((e) => e.tile === k)}"><span class="rn-shot">${t.n && pics && pics[t.n] ? `<img src="${esc(pics[t.n])}" alt="" loading="lazy">` : ''}<span class="rn-sn">${esc(tileName(t, W))}</span></span><span class="rn-cnt">${t.red.length ? `<i class="rn-c-r">${t.red.length}</i>` : ''}${t.amber.length ? `<i class="rn-c-a">${t.amber.length}</i>` : ''}${t.good.length ? `<i class="rn-c-g">${t.good.length}</i>` : ''}</span></button>`).join('');
    const entry = (e) => { const t = tiles[e.tile], slide = `<span class="rn-slidepill">${esc(t.n ? fill(W.slide_pill, { n: t.n }) : tileName(t, W))}</span>`;
      if (e.empty) return `<li class="rn-it rn-it-empty">${slide}<p class="rn-small">${esc(W.deck_empty)}</p></li>`;
      const it = e.it; return `<li class="rn-it rn-it-${e.kind}">${slide}<b>${esc(it.what)}</b>${it.fix ? `<p>${esc(it.fix)}</p>` : ''}${it.why ? `<p class="rn-small">${esc(it.why)}</p>` : ''}</li>`; };
    return `<div class="rn-block rn-blue"><div class="rn-strip"><div class="rn-win" id="rn-win">${strip}</div></div>`
      + `<div class="rn-dnav">${button(W.deck_prev, { id: 'rn-prev', disabled: off === 0 })}${button(W.deck_next, { id: 'rn-next', disabled: off + BATCH >= line.length })}</div>`
      + `<div class="rn-panel" id="rn-panel" data-off="${off}" data-slide="${on}"><ul>${win.map(entry).join('')}</ul></div></div>`;
  }

  // ---- Competitors, who tried -----------------------------------------------------------------------------------------------
  function competitors(v, W) {
    if (!v.competitors.length) return `<p class="rn-small">${esc(W.comp_none)}</p>`;
    return `<div class="rn-comps">${v.competitors.map((c) => `<div class="rn-card rn-comp"><div class="rn-row"><span class="rn-fi">${esc(P.initials(c.name))}</span><b class="rn-h3">${esc(c.name)}</b></div>${c.line ? `<p>${esc(c.line)}</p>` : ''}`
      + (c.has.length ? `<span class="rn-lab">${esc(W.comp_has)}</span><ul>${c.has.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
      + (c.news.length ? `<span class="rn-lab">${esc(W.comp_news)}</span><ul>${c.news.map((n) => `<li>${esc(n.text)}${n.src ? ' ' + link(n.src, W.source || 'Source', W) : ''}</li>`).join('')}</ul>` : '')
      + (c.backers.list.length ? `<span class="rn-lab">${esc(W.comp_backed)}</span><p>${esc(c.backers.list.map((b) => b.name).join(', '))}</p>` : '') + '</div>').join('')}</div>`;
  }
  function tried(v, W) {
    if (!v.tried.length) return `<p class="rn-small">${esc(W.tried_none)}</p>`;
    return `<div class="rn-comps">${v.tried.map((t) => `<div class="rn-card rn-comp"><div class="rn-row"><b class="rn-h3">${esc(t.name)}</b>${t.status ? `<span class="rn-pill rn-grey">${esc(t.status)}</span>` : ''}</div>${t.years ? `<span class="rn-lab">${esc(t.years)}</span>` : ''}<p>${esc(t.happened)}</p>`
      + (t.src ? `<p>${link(t.src, W.tried_read, W)}</p>` : '') + t.founders.filter((f) => f.url).map((f) => `<p>${link(f.url, f.name, W)}</p>`).join('') + '</div>').join('')}</div>`
      + `<div class="rn-block rn-grey"><h3 class="rn-bt2">${esc(W.ask_founders)}</h3><ol>${W.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol></div>`;
  }

  // ---- the page -------------------------------------------------------------------------------------------------------------
  function render(v, W, S, x) {   // S is kept for the callers' sake and is not used: the phrases come with the view
    x = x || {}; const st = x.deck || { off: 0 };
    const Ww = Object.assign({}, W.words, { fixed: W.fixed });
    const toolbar = `<div class="rn-tool"><span class="rn-tt">${esc(Ww.toolbar_title)}</span><span class="rn-acts">${button(Ww.pdf, { kind: 'dark', id: 'rn-pdf' })}${button(Ww.ai, { id: 'rn-ai' })}</span></div>`;
    return `${toolbar}<div class="rn-body">${result(v, Ww)}${exceptional(v, Ww)}${facts(v, Ww)}`
      + section(1, 'raise', Ww, raise(v, Ww, x.logos)) + section(2, 'deck', Ww, deck(v, Ww, st, x.pics)) 
      + section(3, 'competitors', Ww, competitors(v, Ww) + `<h3 class="rn-bt2" id="tried">${esc(Ww.fixed.tried)}</h3>` + tried(v, Ww))
      + section(4, 'feedback', Ww, `${founderQuote(Ww)}<form class="rn-fb" id="rn-fb"><textarea id="rn-fbt" rows="4" maxlength="4000" placeholder="${esc(Ww.feedback_prompt)}" aria-label="${esc(Ww.feedback_prompt)}"></textarea>${button(Ww.feedback_send, { kind: 'dark', id: 'rn-fbs' })}<p class="rn-small" id="rn-fbm" aria-live="polite"></p></form>`) + '</div>';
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

  const API = { render, result, exceptional, facts, raise, deck, competitors, tried, blocksOf, aiText, pdfDoc, BATCH, lineOf, firstOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RNReport = API;
})(typeof window !== 'undefined' ? window : this);
