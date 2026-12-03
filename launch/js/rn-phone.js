/* The phone report (onboarding step 5, board 4 "Mobile report"): its own card design, one card at a time, not the desktop page squeezed.
   Same data as the desktop report (the view /api/report-view returns) and the same rules: what's exceptional 1, 2 or 4 cards; the deck
   card is filled to its size; competitors at most 5; who tried this before 1 to 3; the six fixed headers.
   cards(view, words) is a pure function that returns the list of cards; frame(cards, i, words, state) draws the pager around one of them.
   Nothing here reads the page or the network: the controller (rn-phone-page.js) does. */
(function (root) {
  const P = root.RN || (typeof require !== 'undefined' ? require('./rn-parts.js') : null);
  const R = root.RNReport || (typeof require !== 'undefined' ? require('./rn-report.js') : null);
  const { esc, fill, link, button } = P;
  const num = (n) => Number(n).toLocaleString('en-US');
  const initial = (n) => String(n || '').trim().slice(0, 1).toUpperCase();
  const pill = (t, cls) => `<span class="rp-pill${cls ? ' ' + cls : ''}">${esc(t)}</span>`;
  const head = (kind, title, sub) => `<div class="rp-head">${kind ? P.subhead(kind, title) : `<div class="rp-title">${esc(title)}</div>`}${sub ? `<div class="rp-sub">${esc(sub)}</div>` : ''}</div>`;
  const white = (inner, cls) => `<div class="rp-box${cls ? ' ' + cls : ''}">${inner}</div>`;

  // ---- the cards ------------------------------------------------------------------------------------------------------------
  // 1. Result: the phrase and its picture (square, only when there is one), the line, the three tiles, the two buttons.
  function result(v, W) {
    const r = v.result, ph = r.phrase;
    const phrase = ph && ph.text ? ph.text : (r.score != null ? fill(W.score_fallback, { n: Math.round(r.score * 10) / 10 }) : '');
    const size = phrase.length > 70 ? ' rp-ph3' : phrase.length > 28 ? ' rp-ph2' : '';
    const pic = ph && ph.pic ? `<img class="rp-pic" src="${esc(ph.pic)}" alt="" width="210" height="210">` : `<div class="rp-pic rp-hold" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="8" width="38" height="32" rx="7"/><circle cx="17" cy="19" r="3.5"/><path d="M6 34l10-9 8 7 6-5 12 10"/></svg></div>`;
    const line = r.topline != null ? fill(W.result_line, { n: `<b>${esc(num(r.topline))}</b>` }).replace(/&lt;b&gt;/g, '<b>') : W.result_line_none;
    const t = (cls, n, label, unit) => `<div class="rp-tile ${cls}"><b>${esc(n)}${unit ? `<small>${esc(unit)}</small>` : ''}</b><span>${esc(label)}</span></div>`;
    return { id: 'result', tone: 'cream', section: null, scroll: true, html: `<div class="rp-label">${esc(W.toolbar_title)}</div>${pic}<h1 class="rp-phrase${size}">${esc(phrase)}</h1>${line ? `<p class="rp-line">${line}</p>` : ''}`
      + `<div class="rp-tiles">${t('rp-t-score', r.score != null ? String(Math.round(r.score * 10) / 10) : '–', W.tile_score, r.score != null ? '/10' : '')}${t('rp-t-fit', r.fit != null ? String(r.fit) : '–', W.tile_fit)}${t('rp-t-red', String(r.red), W.tile_red)}</div>`
      + `<div class="rp-acts">${button(W.pdf, { kind: 'dark', id: 'rn-pdf' })}${button(W.ai, { id: 'rn-ai' })}</div>` };
  }
  // 2. What's exceptional: one card for each item the page shows (1, 2 or 4). None found: one card with the waiting line.
  function exceptional(v, W) {
    const cs = v.exceptional.cards;
    if (!cs.length) return [{ id: 'exc-0', tone: 'green', section: null, html: head('exceptional', W.fixed.exceptional) + white(`<p class="rp-small">${esc(W.exceptional_none)}</p>`) }];
    return cs.map((c, i) => ({ id: 'exc-' + i, tone: 'green', section: null, html: head('exceptional', W.fixed.exceptional)
      + white(`<div class="rp-row rp-excrow">${pill(c.kind || '', 'rp-pill-g')}<span class="rp-twelve" aria-label="12 out of 10">12<small>/10</small></span></div><p class="rp-big">${esc(c.what)}</p>${c.why ? `<p class="rp-small">${esc(c.why)}</p>` : ''}${c.more ? `<p class="rp-small rp-found"><b>${esc(W.exc_found)}</b> ${c.more.amount ? `<span class="rp-amt">${esc(c.more.amount)}</span> ` : ''}${link(c.more.src, c.more.text, W, 'rn-ul')}</p>` : ''}${c.where ? `<div class="rp-foot">${pill(c.where)}</div>` : ''}`) }));
  }
  // 3. The four facts, always the same four.
  function facts(v, W) {
    const f = v.facts, none = W.fact_empty, usd = (n) => (n >= 1e6 ? '$' + (Math.round(n / 1e5) / 10).toString().replace(/\.0$/, '') + 'M' : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + Math.round(n));
    const cell = (label, val, red) => `<div class="rp-fact"><span class="rp-lab">${esc(label)}</span><b${red ? ' class="rp-red"' : ''}>${esc(val)}</b></div>`;
    return { id: 'facts', tone: 'grey', section: null, html: `<div class="rp-facts">${cell(W.fact_stage, f.stage || none)}${cell(W.fact_country, f.country || none)}${cell(W.fact_sectors, f.sectors.length ? f.sectors.join(', ') : none)}${cell(W.fact_ask, f.ask != null ? usd(f.ask) : W.ask_missing, f.ask == null)}</div>` };
  }
  // 4. Investors who fit: the five firms of the page, the next ones' initials, and the button to the whole list.
  function firms(v, W) {
    const f = v.raise.firms, rows = f.rows; if (!rows.length) return null;
    const place = (r) => [r.city, r.country].filter(Boolean).join(', ');
    const rest = f.fit != null ? Math.max(0, f.fit - rows.length - f.avatars.length) : 0;
    const stack = f.avatars.length ? `<span class="rp-avs">${f.avatars.map((n) => `<i>${esc(P.initials(n))}</i>`).join('')}${rest > 0 ? `<i class="rp-avn">+${rest}</i>` : ''}</span>` : '';
    return { id: 'firms', tone: 'cream', section: 1, html: head('', W.fit_title, f.fit != null ? fill(W.shown, { n: rows.length, m: f.fit }) : '')
      + white(rows.map((r) => `<div class="rp-firm"><span class="rp-fi">${esc(P.initials(r.name))}</span><div><b>${esc(r.name)}</b>${place(r) ? `<span>${esc(place(r))}</span>` : ''}</div>${r.activity ? pill(r.activity, 'rp-pill-g') : ''}</div>`).join(''), 'rp-list')
      + `<div class="rp-more">${stack}<b>${esc(W.fit_more)}</b></div>`
      + button(f.fit != null ? fill(W.fit_all, { n: f.fit }) : W.fit_all_none, { kind: 'red', href: `${v.raise.investors_path}?report=${encodeURIComponent(v.id)}` }) };
  }
  // 5. The ask against similar rounds. A chart drawn for a phone's width: fewer labels, bigger type (the desktop one would be too small).
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const nice = (max) => { const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
  const money = (a) => (a === 0 ? '$0' : a >= 1e6 ? '$' + (Math.round(a / 1e5) / 10).toString().replace(/\.0$/, '') + 'M' : '$' + Math.round(a / 1e3) + 'K');
  function chart(rd, W) {
    const pts = rd && rd.points ? rd.points : [];
    if (pts.length < 5) return `<p class="rp-small">${esc(W.ask_none)}</p>`;
    const lo = rd.ask_lo != null ? rd.ask_lo : rd.ask, hi = rd.ask_hi != null ? rd.ask_hi : rd.ask;
    // The scale covers 95 in 100 rounds (and the ask). A few giant rounds would otherwise press every other dot onto the bottom line
    // (first real report, 3 Dec: two rounds of $300M and $480M among 460). Those above the scale are counted under the chart, not drawn.
    const sorted = pts.map((p) => p[1]).sort((u, v) => u - v), p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const top = Math.max(p95, hi == null ? 0 : hi * 1.25), step = nice(top), ymax = Math.ceil(top / step) * step || step;
    const shown = pts.filter((p) => p[1] <= ymax), off = pts.length - shown.length, rad = shown.length > 150 ? 0.55 : shown.length > 60 ? 0.75 : 1;
    const X0 = 44, X1 = 306, Y0 = 190, Y1 = 14, y = (a) => Y0 - (Y0 - Y1) * (a / ymax);
    const ds = pts.map((p) => day(p[0])), t0 = Math.min(...ds), t1 = Math.max(...ds), x = (iso) => X0 + (X1 - X0) * (t1 === t0 ? 0.5 : (day(iso) - t0) / (t1 - t0));
    let grid = ''; for (let a = 0; a <= ymax + 1e-6; a += step) grid += `<line x1="${X0}" x2="${X1}" y1="${y(a).toFixed(1)}" y2="${y(a).toFixed(1)}" stroke="#DDE6E2"/><text x="38" y="${(y(a) + 4).toFixed(1)}" text-anchor="end" class="rp-cx">${esc(money(a))}</text>`;
    const d0 = new Date(t0), d1 = new Date(t1), ticks = [], months = (d1.getUTCFullYear() - d0.getUTCFullYear()) * 12 + d1.getUTCMonth() - d0.getUTCMonth(), every = months > 18 ? 12 : months > 8 ? 6 : 3;
    for (let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1)); m.getTime() <= t1; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + every, 1))) ticks.push(m);
    const xl = ticks.map((m) => `<text x="${Math.max(X0 + 8, X0 + (X1 - X0) * ((m.getTime() - t0) / ((t1 - t0) || 1))).toFixed(1)}" y="210" text-anchor="middle" class="rp-cx">${MON[m.getUTCMonth()]} ’${String(m.getUTCFullYear()).slice(2)}</text>`).join('');
    const dots = shown.map((p) => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${(5 * (rad < 1 ? 0.7 : 1)).toFixed(1)}" class="rp-cd"/>`).join('');
    let band = '';
    if (lo != null && hi != null) { const yh = y(hi), yl = y(lo); band = `<rect x="${X0}" y="${(Math.min(yh, yl) - 1.5).toFixed(1)}" width="${X1 - X0}" height="${(Math.abs(yl - yh) + 3).toFixed(1)}" class="rp-ca"/><text x="${X1}" y="${(Math.min(yh, yl) - 7).toFixed(1)}" text-anchor="end" class="rp-ct">${esc(W.ask_label || '')}</text>`; }
    return `<svg viewBox="0 0 320 220" role="img" aria-label="${esc(W.ask_title)}" class="rp-chart">${grid}${xl}${band}${dots}</svg><p class="rp-cap">${esc(fill(W.ask_line, { n: rd.n, stage: rd.stage, sector: rd.sector || '', months: rd.months }))}${off ? ' ' + esc(fill(off === 1 ? W.ask_off_one : W.ask_off, { n: off, cap: money(ymax) })) : ''}</p>`;
  }
  const ask = (v, W) => ({ id: 'ask', tone: 'cream', section: 1, html: head('ask', W.ask_title) + white(chart(v.raise.rounds, W)) });
  // 6. The founders who raised: the three things, or the line that says we hold too little.
  function peers(v, W) {
    const p = v.raise.peers;
    const c = (pl, pct, text, names) => white(`<div class="rp-row">${pill(pl)}<b class="rp-pct">${pct}%</b></div><p class="rp-mid">${esc(text)}</p>${names && names.length ? `<p class="rp-small">${esc(names.join(', '))}</p>` : ''}`);
    return { id: 'peers', tone: 'cream', section: 1, html: head('founders', W.peers_title) + (p ? c(W.peer_uni, p.uni, W.peer_uni_t, p.unis) + c(W.peer_co, p.co, W.peer_co_t, p.cos) + c(W.peer_built, p.built, W.peer_built_t, []) : white(`<p class="rp-small">${esc(W.peers_none)}</p>`)) };
  }

  // 7. The deck: one card per slide (and per page of a slide with many comments). The comments of one card are counted by the room they take,
  //    so a card is filled and never overfull; a card that still overflows scrolls inside itself. The entries and their order are the desktop's own.
  const ROOM = 470;   // px of comments a card holds (below its heading)
  const cost = (e) => { if (e.empty) return 52; const it = e.it; return 38 + 20 * Math.ceil(String(it.what).length / 30) + (it.fix ? 6 + 20 * Math.ceil(it.fix.length / 40) : 0) + (it.why ? 4 + 18 * Math.ceil(it.why.length / 44) : 0) + 10; };
  function chunks(items) { const out = []; let cur = [], room = ROOM; items.forEach((e) => { const c = cost(e); if (cur.length && c > room) { out.push(cur); cur = []; room = ROOM; } cur.push(e); room -= c; }); if (cur.length) out.push(cur); return out; }
  const MARK = { red: ['rp-m-r', '●'], amber: ['rp-m-a', '●'], good: ['rp-m-g', '✓'], empty: ['rp-m-g', '✓'] };
  function deck(v, W) {
    const tiles = v.deck.tiles, line = R.lineOf(tiles), out = [];
    tiles.forEach((t, ti) => {
      const items = line.filter((e) => e.tile === ti && !e.empty); if (!items.length) return;   // a slide with nothing to say gets no card (the board draws none)
      const name = t.n ? fill(W.slide_pill, { n: t.n }) : t.key === 'whole' ? W.deck_whole : W.not_in_deck;
      const fix = t.red.length + t.amber.length, good = t.good.length;
      const sub = [fix ? fill(fix === 1 ? W.deck_fix_1 : W.deck_fix_n, { n: fix }) : '', good ? fill(good === 1 ? W.deck_good_1 : W.deck_good_n, { n: good }) : ''].filter(Boolean).join(' · ');
      const parts = chunks(items);
      parts.forEach((part, pi) => {
        const entry = (e) => { const m = MARK[e.empty ? 'empty' : e.kind];
          if (e.empty) return white(`<div class="rp-ent"><span class="${m[0]}">${m[1]}</span><div><b>${esc(W.deck_empty)}</b></div></div>`);
          const it = e.it; return white(`<div class="rp-ent"><span class="${m[0]}">${m[1]}</span><div><b>${esc(it.what)}</b>${it.fix ? `<p>${esc(it.fix)}</p>` : ''}${it.why ? `<p class="rp-grey">${esc(it.why)}</p>` : ''}</div></div>`); };
        out.push({ id: `deck-${ti}-${pi}`, tone: 'blue', section: 2, scroll: true, html: head('', name, parts.length > 1 ? fill(W.page_n, { n: pi + 1, m: parts.length }) : sub) + part.map(entry).join('') });
      });
    });
    return out;
  }

  // 8. Competitors: one card each (at most 5, as the view already limits them).
  function competitors(v, W) {
    const cs = v.competitors.slice(0, 5);
    if (!cs.length) return [{ id: 'comp-0', tone: 'lilac', section: 3, html: head('', W.fixed.competitors) + white(`<p class="rp-small">${esc(W.comp_none)}</p>`) }];
    return cs.map((c, i) => {
      const blk = (label, inner) => inner ? `<div class="rp-lab">${esc(label)}</div>${inner}<div class="rp-gap"></div>` : '';
      const has = c.has.length ? `<p class="rp-mid">${esc(c.has[0])}</p>${c.has.length > 1 ? `<p class="rp-small">${esc(c.has.slice(1).join('. '))}</p>` : ''}` : '';
      const news = c.news.length ? c.news.map((n) => `<p class="rp-text">${n.src ? link(n.src, n.text, W, 'rn-ul') : esc(n.text)}</p>`).join('') : '';
      const back = c.backers.list.length ? `<p class="rp-text">${esc(c.backers.list.map((b) => b.name).join(', '))}</p>` : '';
      return { id: 'comp-' + i, tone: 'lilac', section: 3, scroll: true, html: head('', fill(W.comp_n, { n: i + 1 }), fill(W.comp_of, { m: cs.length }))
        + white(`<div class="rp-who"><span class="rp-av">${esc(initial(c.name))}</span><b>${esc(c.name)}</b></div>${c.line ? `<p class="rp-small">${esc(c.line)}</p>` : ''}`)
        + (has || news || back ? white(blk(W.comp_has, has) + blk(W.comp_news, news) + blk(W.comp_backed, back)) : '') };
    });
  }
  // 9. Who tried this before: one card each (1 to 3); with none, one card that says so.
  function tried(v, W) {
    const ts = v.tried.slice(0, 3);
    if (!ts.length) return [{ id: 'tried-0', tone: 'lilac', section: 3, html: head('tried', W.fixed.tried) + white(`<p class="rp-small">${esc(W.tried_none)}</p>`) }];
    return ts.map((t, i) => ({ id: 'tried-' + i, tone: 'lilac', section: 3, scroll: true, html: head('tried', W.fixed.tried)
      + white(`<div class="rp-who"><span class="rp-av">${esc(initial(t.name))}</span><div><b>${esc(t.name)}</b>${t.years ? `<span class="rp-grey">${esc(t.years)}</span>` : ''}</div></div><div class="rp-row">${pill(t.status)}</div><p class="rp-text">${esc(t.happened)}</p>`
        + `<div class="rp-links">${t.src ? link(t.src, W.tried_read, W, 'rn-ul') : ''}${t.founders.filter((f) => f.url).map((f) => link(f.url, f.name, W, 'rn-ul')).join('')}</div>`) }));
  }
  const askf = (W) => ({ id: 'askf', tone: 'lilac', section: 3, html: head('askf', W.ask_founders) + W.questions.map((q, i) => white(`<div class="rp-q"><span>${i + 1}</span><p class="rp-mid">${esc(q)}</p></div>`)).join('') });
  // 10. Your feedback: the founder's quote and the box.
  function feedback(W, x) {
    return { id: 'feedback', tone: 'grey', section: 4, scroll: true, html: head('', W.fixed.feedback) + white(P.founderQuote(W, x && x.photo).replace('rn-fq', 'rn-fq rp-fq'))
      + `<form class="rp-fb" id="rn-fb"><textarea id="rn-fbt" rows="4" maxlength="4000" placeholder="${esc(W.feedback_prompt)}" aria-label="${esc(W.feedback_prompt)}">${esc((x && x.draft) || '')}</textarea>${button(W.feedback_send, { kind: 'dark', id: 'rn-fbs', submit: true })}<p class="rp-small" id="rn-fbm" aria-live="polite"></p></form>` };
  }

  // The list of cards, in the order of the board: result, exceptional, facts, raise (firms, ask, founders), deck, competitors, who tried this
  // before, the questions, feedback. A card with nothing to show is left out; the card count is the real count.
  function cards(v, W0, x) {
    const W = Object.assign({}, W0.words || W0, { fixed: W0.fixed || (W0.words && W0.words.fixed) });
    return [result(v, W)].concat(exceptional(v, W), [facts(v, W), firms(v, W), ask(v, W), peers(v, W)].filter(Boolean), deck(v, W), competitors(v, W), tried(v, W), [askf(W), feedback(W, x)]);
  }

  // ---- the pager around one card --------------------------------------------------------------------------------------------
  const SECTION_KEYS = { 1: 'raise', 2: 'deck', 3: null, 4: 'feedback' };
  function frame(list, i, W0, st) {
    const W = Object.assign({}, W0.words || W0, { fixed: W0.fixed || (W0.words && W0.words.fixed) });
    const n = list.length, k = Math.min(Math.max(0, i), n - 1), c = list[k];
    const nameOf = (c) => (c.section === 3 ? (c.id.startsWith('tried') || c.id === 'askf' ? W.fixed.tried : W.fixed.competitors) : SECTION_KEYS[c.section] ? W.fixed[SECTION_KEYS[c.section]] : null);
    const name = nameOf(c), nx = list[k + 1];
    const next = nx && nx.section && nx.section !== 4 && nameOf(nx) !== name ? nameOf(nx) : W.deck_next;   // the last card of a part: the button names the part it opens
    const label = c.section ? `${String(c.section).padStart(2, '0')} ${name}` : W.report_label;
    return `<div class="rp"><div class="rp-top"><span>${esc(label)}</span><span class="rp-pos">${esc(fill(W.of_n, { n: k + 1, m: n }))}</span></div>`
      + `<div class="rp-bar" role="progressbar" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${k + 1}"><i style="width:${(100 * (k + 1) / n).toFixed(1)}%"></i></div>`
      + `<section class="rp-card rp-${c.tone} rp-scroll" id="rp-card" aria-live="polite">${c.html}</section>`
      + `<nav class="rp-nav" aria-label="${esc(W.report_label)}">${button(W.deck_prev, { id: 'rp-prev', disabled: k === 0 })}${button(next, { id: 'rp-next', kind: 'dark', disabled: k === n - 1 })}</nav></div>`;
  }

  const API = { cards, frame, chunks, cost, ROOM };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RNPhone = API;
})(typeof window !== 'undefined' ? window : this);
