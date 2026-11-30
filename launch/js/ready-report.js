/* The raise report, drawn as one page (report redesign, step 1; founder's pick 29 Nov 2026: "B3 · Same page, standardised").
   Layout and presentation only: the report data comes as it always has (functions/api/ready.js and research.js). This file
   turns one report into HTML and nothing else (no network, no sign-in), so it can be tested and shown with invented examples.
   Order: how we read your deck; your next step and score; what's exceptional; the deck, slide by slide; the offer for the full
   research (until it is bought); competitors; firms that fit (with the ask); who tried this before; the closing note and feedback.
   Styles: only the standards sheet (launch/style.css, ".rr-page"). Words: launch/copy.json, "ready_report". */
(function (root) {
  // Only http: and https: addresses may become a link; anything else (javascript:, data:, mailto: ...) is shown as plain text.
  // Written with the URL parser, so tabs, line breaks and upper case in "java\tscript:" do not get past it. A path such as /investors/ is our own site.
  const BASE = typeof location !== 'undefined' && /^https?:/i.test(location.origin || '') ? location.origin : 'https://regretamin.com';
  const safeUrl = (u) => { const raw = String(u == null ? '' : u).trim(); if (!raw) return ''; try { const p = new URL(raw, BASE); return p.protocol === 'http:' || p.protocol === 'https:' ? p.href : ''; } catch (e) { return ''; } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fill = (s, v) => String(s == null ? '' : s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
  const day = (d) => { const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? '' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  const usd = (n) => (n >= 1e9 ? '$' + (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : '$' + Math.round(n / 1e3) + 'K');
  const COST = { report: 10, research: 15 };   // labels only; the database decides what is charged
  const READY = 8;                             // no Pitch button under this deck score (founder, 26 Nov)
  // The deck score as shown: one decimal for reports scored that way ("7.0"), the whole number as given for reports from before.
  function scoreText(r) { const s = r && r.scores; if (!s || s.deck == null) return ''; const n = Number(s.deck); return s.dp ? n.toFixed(1) : String(n); }
  const GROUPS_AT = 7;                         // from this score: the firm groups and "What to say" (founder, 29 Nov 15:04; was 8)
  // Not shown and not drawn: "knows your sector, not buying now" and "long shots" (founder, 29 Nov 15:04). The server already
  // leaves them out of what it sends (forPage in _ready/pick.js); this keeps any older copy of a report from drawing them.
  const HIDDEN = { feedback: 1, long: 1 };
  function pageCopy(r) {
    if (!r || !Array.isArray(r.firms) || !r.firms.some((f) => f && HIDDEN[f.tier])) return r;
    const gone = new Set(r.firms.filter((f) => f && HIDDEN[f.tier]).map((f) => f.slug));
    const out = { ...r, firms: r.firms.filter((f) => !(f && HIDDEN[f.tier])) };
    if (out.research && Array.isArray(out.research.investors)) out.research = { ...out.research, investors: out.research.investors.filter((i) => !gone.has(i && i.slug)) };
    return out;
  }
  // Reports made before 29 Nov 15:04 with a deck of 7 to 7.9 hold one plain list ("aim"). They get the groups the picker now
  // gives such a deck, by the same rule and in the same order: the first is the best match, the next three strong targets.
  function withGroups(firms) {
    let k = 0;
    return firms.map((f) => (f && f.tier === 'aim' ? { ...f, tier: k++ === 0 ? 'best' : k <= 4 ? 'strong' : 'rest' } : f));
  }

  // Icons from the designs: 18 x 18, drawn with a 1.7 stroke.
  const P = {
    flame: '<path d="M9 16c-3 0-5-2-5-4.8C4 8 7 6.5 7 3c2.5 1.5 3.5 3.5 3.5 5 1-.5 1.5-1.5 1.5-2.5 1.5 1.5 2 3.3 2 5.2C14 14 12 16 9 16z"/>',
    star: '<path d="M9 2l2.1 4.4 4.9.6-3.6 3.3.9 4.8L9 12.8 4.7 15.1l.9-4.8L2 7l4.9-.6z"/>',
    screen: '<rect x="2" y="3.5" width="14" height="9.5" rx="1.5"/><path d="M9 13v2.5M6 15.5h6"/>',
    arrow: '<path d="M3 9h12M10.5 4.5 15 9l-4.5 4.5"/>',
    back: '<path d="M15 9H3M7.5 4.5 3 9l4.5 4.5"/>',
    hammer: '<path d="M9.5 6.5 3 13a1.4 1.4 0 0 0 2 2l6.5-6.5"/><path d="M8 4l3-2 5 5-2 3z"/>',
    pencil: '<path d="M12.5 2.5l3 3L6 15H3v-3z"/><path d="M10.5 4.5l3 3"/>',
    check: '<path d="M3.5 9.5l3.5 3.5 7.5-8"/>',
    people: '<circle cx="6.5" cy="6.5" r="2.5"/><path d="M2 15c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4"/><circle cx="12.5" cy="5.5" r="2"/><path d="M12 10c2.5 0 4 1.3 4 3.5"/>',
    target: '<circle cx="9" cy="9" r="7"/><circle cx="9" cy="9" r="3.5"/><circle cx="9" cy="9" r=".8"/>',
    ruler: '<path d="M2 12 12 2l4 4L6 16z"/><path d="M5 9l1.5 1.5M7.5 6.5 9 8M10 4l1.5 1.5"/>',
    warn: '<path d="M9 2 16.5 15h-15z"/><path d="M9 7v3.5M9 12.8v.2"/>',
    ban: '<circle cx="9" cy="9" r="7"/><path d="M4 14 14 4"/>',
    flag: '<path d="M4 16V2.5M4 3h9l-2 3 2 3H4"/>',
    acq: '<path d="M2 6h6l3 3-3 3H2"/><path d="M11 9h5"/>',
    turn: '<path d="M4 15V9a4 4 0 0 1 4-4h6"/><path d="M11 2l3 3-3 3"/>',
    shut: '<circle cx="9" cy="9" r="7"/><path d="M6.5 6.5l5 5M11.5 6.5l-5 5"/>',
    lock: '<rect x="3.5" y="8" width="11" height="8" rx="2"/><path d="M6 8V5.5a3 3 0 0 1 6 0V8"/>',
    talk: '<path d="M3 3.5h12v8.5H8l-4 3v-3H3z"/>',
    list: '<rect x="2.5" y="3" width="13" height="12" rx="2"/><path d="M5.5 6.5h7M5.5 9.5h7M5.5 12.5h4"/>',
    bolt: '<path d="M10 1.5 3.5 10H9l-1 6.5L14.5 8H9z"/>',
    close: '<path d="M4.5 4.5l9 9M13.5 4.5l-9 9"/>',
    coin: '<circle cx="9" cy="9" r="7"/><path d="M11 6.5H8.3a1.5 1.5 0 0 0 0 3h1.4a1.5 1.5 0 0 1 0 3H7M9 5v1.5M9 12.5V14"/>',
  };
  const ico = (k, px, color) => `<svg aria-hidden="true" width="${px || 16}" height="${px || 16}" viewBox="0 0 18 18" fill="none" stroke="${color || 'currentColor'}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="rr-i">${P[k] || P.arrow}</svg>`;

  // ---- what goes where ------------------------------------------------------------------------------------------------------
  // Every feedback item says where it is in the deck ("Slide 9", "Not in the deck"; rules.js asks for exactly that). One slide:
  // that slide. "Not in the deck": the Not in deck tile. Two or more slides, or no slide we can read: the Whole deck tile, where
  // the item keeps the slides it names.
  function placeOf(where) {
    const w = String(where || '').trim();
    if (/^not in the deck$/i.test(w) || /^missing$/i.test(w)) return { key: 'missing' };
    const nums = (w.match(/\d+/g) || []).map(Number).filter((n) => n > 0 && n < 500);
    if (nums.length === 1 && !/…|\.\.\./.test(w)) return { key: 's' + nums[0], n: nums[0] };
    return { key: 'whole', n: null, where: w };
  }
  // A sector inside a sentence: "consumer pre-seed rounds", but "AI agents" and "SaaS" keep their capitals (29 Nov).
  const sectorWord = (x) => { const v = String(x || ''); return /^[A-Z][a-z]+(\b|$)/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v; };
  // Under "They want": who said it, but not the firm's own name, which is already at the top of the card (founder, 29 Nov).
  // "LongJump", "Saama Capital", "The Partners at Accel" go; a person's name and the year stay.
  // The firm's own words in quotation marks, first letter capital (29 Nov 17:04); our summary, when that is all we hold, without.
  function wantText(w) { const s = String((w && w.text) || '').trim(); if (!w || !w.quoted || !s) return s; return '\u201C' + s.charAt(0).toUpperCase() + s.slice(1) + '\u201D'; }
  function whoOf(w, f) {
    const who = String((w && w.who) || '').trim(), firm = String((f && f.name) || '').trim().toLowerCase();
    if (!who || (w && w.title === 'Firm')) return '';
    const a = who.toLowerCase(), first = firm.split(/\s+/)[0];
    return firm && (a.includes(first) || firm.includes(a)) ? '' : who;
  }
  function blurbText(r) {
    const rd = r.read || null, co = r.company || {};
    const b = (rd && rd.blurb) || co.blurb;
    if (b) return String(b);
    const s = String((rd ? rd.story : co.story || co.one_line) || '');
    if (!/…$/.test(s)) return s;
    const cut = s.slice(0, -1), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    return end > 0 ? cut.slice(0, end + 1) : s;
  }
  function slideMap(r) {
    const tiles = new Map();
    const tile = (key, n) => { if (!tiles.has(key)) tiles.set(key, { key, n, red: [], amber: [], good: [], exc: 0 }); return tiles.get(key); };
    const add = (list, kind) => (list || []).forEach((it) => { const p = placeOf(it.where); tile(p.key, p.n)[kind].push(it); });
    add(r.reds, 'red'); add(r.yellows, 'amber'); add(r.good, 'good');
    (r.special || []).concat(r.lead ? [r.lead] : []).forEach((x) => { const p = placeOf(x.where); if (p.n) tile(p.key, p.n).exc++; });
    const co = r.company || {};
    const top = Math.max(Number(co.slides) || 0, ...Array.from(tiles.values()).map((t) => t.n || 0));
    const out = [];
    if (tiles.has('whole') && tiles.get('whole').red.length + tiles.get('whole').amber.length + tiles.get('whole').good.length) out.push(tiles.get('whole'));
    for (let i = 1; i <= top; i++) out.push(tiles.get('s' + i) || tile('s' + i, i));
    if (tiles.has('missing')) out.push(tiles.get('missing'));
    return out;
  }

  // Firm groups, in this order; a group shows only when it has firms (build plan, rule 5). "aim" is what a deck under 8 gets.
  // Firms that hold a competitor are not a group: they go to the skip box (founder, 29 Nov).
  const GROUPS = ['best', 'strong', 'rest', 'aim', 'feedback', 'long'];
  const NOPITCH = { feedback: 1, long: 1, held: 1 };
  function groupsOf(firms) {
    const by = new Map();
    const list = firms.filter((f) => f.tier !== 'held');
    for (const f of list) { const t = GROUPS.includes(f.tier) ? f.tier : f.tier ? 'rest' : 'none'; if (!by.has(t)) by.set(t, []); by.get(t).push(f); }
    if (by.has('none')) return [{ tier: 'none', firms: list }];   // reports from before 28 Nov have no groups: one list, no heading
    return GROUPS.filter((t) => by.has(t)).map((t) => ({ tier: t, firms: by.get(t) }));
  }

  // ---- the waiting steps (step 2): a card with seven steps; ready.js moves them on a timer --------------------------------------
  // Every step starts as "next"; the client marks done / now. The last one keeps pulsing until the result arrives.
  function stepsCard(w, id) {
    w = w || {};
    return `<section${id ? ` id="${id}"` : ''} class="rr-card rr-stepsc" aria-label="${esc(w.h)}"><div class="rr-sh"><span class="rr-ibox">${ico('bolt', 16)}</span><h2 class="rr-h2">${esc(w.h)}</h2></div>`
      + (w.line ? `<p class="rr-small">${esc(w.line)}</p>` : '')
      + `<ol class="rr-steps" aria-label="${esc(w.aria || '')}">${(w.steps || []).map((st) => `<li><span class="rr-st" aria-hidden="true">${ico('check', 15)}<span class="rr-pulse"></span></span><span class="rr-body">${esc(st)}</span></li>`).join('')}</ol></section>`;
  }

  // ---- the page -------------------------------------------------------------------------------------------------------------
  // A deck with no red flags that scores under 8 (founder, 29 Nov 15:24): "Almost ready." and "Polish the yellow items to reach 8.
  // Then pitch." Set by rule when the page is drawn, so reports made before read right too. Red flags or 8 and up: as before.
  const almost = (r) => { const d = r && r.scores && r.scores.deck != null ? Number(r.scores.deck) : null; return d != null && d < READY && !((r.reds || []).length); };
  function verdictOf(r, T) { return almost(r) ? ((T && T.next && T.next.almost) || 'Almost ready.') : (r && r.verdict) || ''; }
  function nextTextOf(r, T) { return almost(r) ? ((T && T.firms && T.firms.polish_first) || 'Polish the yellow items to reach 8. Then pitch.') : (r && r.next && r.next.text) || ''; }
  // "N … rounds in the last 24 months / 5 years with a known amount.": the window the research used (29 Nov 15:43); a report
  // without it reads as 24 months. Copy for AI uses the same sentence.
  function askCountText(r, T) {
    const rr = r && r.research && r.research.rounds; if (!rr || !rr.n) return '';
    const A = (T && T.ask) || {}, what = [rr.sector ? sectorWord(rr.sector) : '', String(rr.stage || '').toLowerCase()].filter(Boolean).join(' ');
    return fill(A.count || '', { n: Number(rr.n).toLocaleString('en-US'), what, when: Number(rr.months) === 60 ? A.when_60 : A.when_24 });
  }
  function render(r, o) {
    o = o || {}; r = pageCopy(r);
    const T = o.copy || {}, t = (path, v) => { let x = T; for (const k of path.split('.')) x = x && x[k]; if (Array.isArray(x) && v && 'n' in v) x = x[Number(v.n) === 1 ? 0 : 1]; return esc(fill(x == null ? path : x, v)); };
    const co = r.company || {}, v3 = r.v === 3, x = r.research || null;
    const deck = r.scores && r.scores.deck != null ? Number(r.scores.deck) : null, ready = deck == null || deck >= READY;
    const groupsOn = deck == null || deck >= GROUPS_AT;
    const stageW = String((r.read && r.read.stage_read !== 'Idea' && r.read.stage_read) || co.stage || '').toLowerCase();
    const country = String((r.read && r.read.country) || co.country || '').toUpperCase();
    const nowLine = (key) => (x && x.todo && x.todo[key] ? x.todo[key] : '');
    const doThis = (text) => (text ? `<div class="rr-do">${ico('arrow', 16, '#F0861E')}<span class="rr-label rr-amb">${t('dothis')}</span><span class="rr-body rr-b5">${esc(text)}</span></div>` : '');
    const head = (icon, title, opt) => `<div class="rr-sh">${`<span class="rr-ibox${opt && opt.cls ? ' ' + opt.cls : ''}">${ico(icon, 16, opt && opt.stroke)}</span>`}<h2 class="rr-h2${opt && opt.locked ? ' rr-mut' : ''}">${title}</h2>${opt && opt.locked ? `<span class="rr-tag">${ico('lock', 13)}${t('locked.tag')}</span>` : ''}</div>`;
    const meter = (n, kind) => { const c = kind === 'red' ? 'r' : kind === 'amber' ? 'a' : 'g', k = Math.max(0, Math.min(10, Math.round(Number(n) || 0)));
      return `<span class="rr-meter rr-m${c}" role="img" aria-label="${t('deck.score_aria', { n: k })}">${'<i class="on"></i>'.repeat(k)}${'<i></i>'.repeat(10 - k)}<span class="rr-num">${k}/10</span></span>`; };
    const dot = (c) => `<span aria-hidden="true" class="rr-dot rr-d${c}"></span>`;
    const ext = (u, label, cls) => { const h = safeUrl(u); return h ? `<a class="${cls || 'rr-link'}" target="_blank" rel="noopener nofollow" href="${esc(h)}">${esc(label)}<span aria-hidden="true"> ↗</span></a>` : esc(label); };
    const firmLink = (f, cls) => `<a class="${cls || 'rr-link'}" target="_blank" rel="noopener" href="/vc/${encodeURIComponent(f.slug)}/">${esc(f.name)}</a>`;
    const initials = (s) => esc(String(s || '?').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?');
    const sections = [];   // [id, menu label, '', locked]

    // Header
    const header = `<header class="rr-top"><div class="rr-topl"><span class="rr-h3">${t('title')}</span></div>`
      + `<nav class="rr-acts" aria-label="Report actions"><button type="button" class="rr-btn" id="rd-pdf">${t('pdf')}</button><button type="button" class="rr-btn rr-btn2" id="rd-ai">${t('ai')}</button><button type="button" class="rr-btn rr-btn2" id="rd-again">${t('again')}</button></nav></header>`;

    // How we read your deck (reports from 28 Nov on; older reports show what their company line holds)
    const rd = r.read || null;
    // Our blurb first (29 Nov); older reports: their story, ended at the last full sentence, never on "…" mid-sentence
    const story = blurbText(r);
    const stage = rd ? (rd.stage_read || co.stage) : co.stage;
    const claimed = rd && rd.stage_claimed && rd.stage_read && rd.stage_claimed !== rd.stage_read ? ' <span class="rr-small">' + t('read.claimed', { stage: String(rd.stage_claimed).toLowerCase() }) + '</span>' : '';
    let cname = country; try { if (country) cname = new Intl.DisplayNames(['en'], { type: 'region' }).of(country); } catch (e) { cname = country; }
    const sectors = rd && rd.sectors && rd.sectors.length ? rd.sectors.join(', ') : co.sector && co.sector !== 'Other' ? co.sector : '';
    const ask = rd ? rd.ask_usd : co.ask_usd;
    const cell = (k, v, red) => `<div class="rr-cell"><span class="rr-label">${k}</span><span class="rr-body rr-b5${red ? ' rr-red' : ''}">${v}</span></div>`;
    const read = story || stage || sectors ? `<section id="read" aria-label="${t('read.label')}" class="rr-card">`
      + `<span class="rr-label">${t('read.label')}</span>${story ? `<p class="rr-body">${esc(story)}</p>` : ''}`
      + `<div class="rr-grid4">${stage ? cell(t('read.stage'), esc(stage) + claimed) : ''}${v3 || country ? cell(t('read.country'), cname ? esc(cname) : t('read.not_in'), !cname) : ''}`
      + `${sectors ? cell(t('read.sectors'), esc(sectors)) : ''}${cell(t('read.ask'), ask ? esc(usd(ask)) : t('read.not_in'), !ask)}</div>`
      + (v3 ? `<p class="rr-small">${t('read.note')}</p>` : '') + '</section>' : '';
    if (read) sections.push(['read', t('menu.read'), '']);

    // Your next step and the score
    const kind = r.next && r.next.kind, reds = r.reds || [], yel = r.yellows || [], good = r.good || [];
    const h1 = kind === 'pitch' ? t('next.pitch') : kind === 'not_vc' ? t('next.not_vc') : esc(verdictOf(r, T));
    const c = r.checks || {};
    const notes = [kind === 'not_vc' ? `<p class="rr-body">${t('next.not_vc_line')}</p>` : '',
      c.stage ? `<p class="rr-small">${t('next.stage_check', { claimed: String(c.stage.claimed).toLowerCase(), reads: c.stage.reads === 'Idea' ? 'an idea' : String(c.stage.reads).toLowerCase(), why: c.stage.why || '' })}${c.stage.reads !== 'Idea' ? ' ' + t('next.stage_firms', { reads: String(c.stage.reads).toLowerCase() }) : ''}</p>` : '',
      c.ask && c.ask.text ? `<p class="rr-small">${t('next.ask_check', { text: c.ask.text })}</p>` : ''].join('');
    const segc = deck == null ? '' : deck >= READY ? 'g' : deck >= 5 ? 'o' : 'r';
    const next = `<section id="next" aria-label="${t('menu.next')}" class="rr-next"><div class="rr-nextl"><h1 class="rr-display">${h1}</h1>`
      + `<div class="rr-counts">${reds.length ? `<span class="rr-small">${dot('r')}${t('next.reds', { n: reds.length })}</span>` : ''}${yel.length ? `<span class="rr-small">${dot('a')}${t('next.polish', { n: yel.length })}</span>` : ''}${good.length ? `<span class="rr-small">${dot('g')}${t('next.strengths', { n: good.length })}</span>` : ''}</div>${notes}</div>`
      + (deck != null ? (() => {   // ten segments: whole ones for the whole part, the next one filled in part (round 4 frame)
        const d = Math.max(0, Math.min(10, deck)), whole = Math.floor(d), frac = Math.round((d - whole) * 100);
        return `<div class="rr-score"><div class="rr-scn"><span class="rr-display">${scoreText(r)}</span><span class="rr-num">${t('next.score')}</span></div><div class="rr-bar rr-s${segc}" role="img" aria-label="${t('next.score_aria', { n: scoreText(r) })}">`
          + '<i class="on"></i>'.repeat(whole) + (frac ? `<i class="on rr-segp" style="--f:${frac}%"></i>` : '') + '<i></i>'.repeat(10 - whole - (frac ? 1 : 0)) + '</div></div>'; })() : '')
      + '</section>';
    sections.push(['next', t('menu.next'), '']);

    // What's exceptional about you: the 12/10 things and "Lead with this"
    const special = r.special || [], lead = r.lead;
    const slideTag = (w) => (w ? `<span><span class="rr-tag rr-tline">${esc(w)}</span></span>` : '');
    const exc = special.length || lead ? `<section id="exceptional" aria-label="${t('exceptional.h')}" class="rr-exc">${head('flame', t('exceptional.h'), { cls: 'rr-ibg', stroke: '#FFFFFF' })}`
      + (special.length ? `<div class="rr-excs">${special.map((s) => `<div class="rr-card rr-excc"><div class="rr-row1"><span class="rr-tag rr-tgrn">${ico('flame', 13)}${esc(s.kind)}</span><span class="rr-h2 rr-grn">12<span class="rr-num rr-grn">/10</span></span></div>`
        + `<p class="rr-h3">${esc(s.what)}</p>${s.why ? `<p class="rr-small">${esc(s.why)}</p>` : ''}${slideTag(s.where)}</div>`).join('')}</div>` : '')
      + (lead ? `<div class="rr-lead">${ico('star', 20, '#FFFFFF')}<div class="rr-leadt"><span class="rr-label rr-lgrn">${t('exceptional.lead')}${lead.where ? ' · ' + esc(String(lead.where).toLowerCase()) : ''}</span><p class="rr-h3">${esc(lead.text)}</p></div>`
        + (placeOf(lead.where).n && placeOf(lead.where).n !== 1 ? `<span class="rr-body rr-b5">${t('exceptional.move')}</span>` : '') + '</div>' : '')
      + '</section>' : '';
    if (exc) sections.push(['exceptional', t('menu.exceptional'), '']);

    // The deck, slide by slide
    const tiles = slideMap(r);
    const tileName = (tl) => (tl.key === 'whole' ? t('deck.whole') : tl.key === 'missing' ? t('deck.missing') : String(tl.n));
    const worst = (tl) => (tl.red.length ? 'r' : tl.amber.length ? 'a' : tl.good.length ? 'g' : 'n');
    const counts = (tl) => [['r', tl.red.length], ['a', tl.amber.length], ['g', tl.good.length]].filter((p) => p[1]).map((p) => `<span class="rr-num rr-cnt">${dot(p[0])}${p[1]}</span>`).join('');
    // The page opens on "Whole deck" (round 4, answer 5). "Whole deck" holds only notes about the deck as a whole; a deck with none
    // has no such tile, and the page opens on the first slide with a red flag, else the first with anything to fix (29 Nov).
    const firstOpen = tiles.find((tl) => tl.key === 'whole') || tiles.find((tl) => tl.red.length) || tiles.find((tl) => tl.amber.length) || tiles[0];
    const card = (it, kind) => `<li class="rr-card rr-item"><div class="rr-row1 rr-wrap"><p class="rr-h3 rr-what">${dot(kind === 'red' ? 'r' : 'a')}${esc(it.what)}</p>`
      + (it.by ? `<span class="rr-tag${it.by === 'proof' ? ' rr-tink' : ''}">${ico(it.by === 'proof' ? 'hammer' : 'pencil', 13)}${it.by === 'proof' ? t('deck.earn') : t('deck.rewrite')}</span>` : '') + '</div>'
      + (it.fix ? `<p class="rr-body rr-fix">${ico('arrow', 16)}<span>${esc(it.fix)}</span></p>` : '')
      + `<div class="rr-row1 rr-wrap">${it.why ? `<p class="rr-small">${esc(it.why)}</p>` : '<span></span>'}${it.score != null ? meter(it.score, kind) : ''}</div>`
      + (placeOf(it.where).key === 'whole' && it.where ? `<span><span class="rr-tag rr-tline">${esc(it.where)}</span></span>` : '') + '</li>';
    const goodRow = (g) => `<li class="rr-line rr-good">${ico('check', 16, '#0A6B43')}<div class="rr-goodt"><div class="rr-row1 rr-wrap"><p class="rr-h3">${esc(g.what)}</p>${g.score != null ? meter(g.score, 'good') : ''}</div>`
      + `${g.why ? `<p class="rr-small">${esc(g.why)}</p>` : ''}${placeOf(g.where).key === 'whole' && g.where ? `<span><span class="rr-tag rr-tline">${esc(g.where)}</span></span>` : ''}</div></li>`;
    // Pictures of the slides, when the report has them (o.pics: slide number -> a short-lived signed https address, or an invented
    // picture drawn in code for the demo pages). In the strip tiles only; nothing opens large (round 4, answer 8). Otherwise the
    // grey tiles, as before.
    const pic = (n) => { const u = n && o.pics ? String(o.pics[n] || '') : ''; return /^https:\/\//.test(u) || /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(u) ? u : ''; };
    // Under the strip: one card with the chosen slide's items only. No preview, no buttons, no heading (round 4, frame B).
    // An empty slide: one of five short lines (founder, 29 Nov), the same one for the same slide every time it opens.
    const noneLine = (tl) => { const L = Array.isArray(T.deck && T.deck.none) ? T.deck.none : [T.deck && T.deck.none].filter(Boolean); return esc(L.length ? L[(Number(tl.n) || 0) % L.length] : ''); };
    const panel = (tl) => {
      const empty = !tl.red.length && !tl.amber.length && !tl.good.length;
      return `<div class="rr-card rr-panel${empty ? ' rr-pempty' : ''}" data-panel="${esc(tl.key)}" role="region" aria-label="${tl.n ? t('deck.slide', { n: tl.n }) : tileName(tl)}"${tl === firstOpen ? '' : ' hidden'}>`
        + (tl.red.length || tl.amber.length ? `<ul class="rr-items">${tl.red.map((it) => card(it, 'red')).join('')}${tl.amber.map((it) => card(it, 'amber')).join('')}</ul>` : '')
        + (tl.good.length ? `<ul>${tl.good.map(goodRow).join('')}</ul>` : '') + (empty ? `<p class="rr-small">${noneLine(tl)}</p>` : '') + '</div>';
    };
    const deckSec = tiles.length ? `<section id="deck" aria-label="${t('deck.h')}" class="rr-sec">${head('screen', t('deck.h'))}`
      + `<div class="rr-stripw"><button type="button" class="rr-btn rr-btn2 rr-btni" data-step="-1" aria-label="${t('deck.prev')}"${tiles[0] === firstOpen ? ' disabled' : ''}>${ico('back', 16)}</button>`
      + `<ul class="rr-strip" aria-label="${t('deck.strip')}">${tiles.map((tl) => `<li><button type="button" class="rr-tile" data-tile="${esc(tl.key)}" aria-pressed="${tl === firstOpen}" aria-label="${tl.n ? t('deck.slide', { n: tl.n }) : tileName(tl)}">`
        + `<span class="rr-shot rr-shot-${worst(tl)}${tl.key === 'missing' ? ' rr-miss' : ''}"><span class="rr-num rr-tn">${esc(tileName(tl))}</span>${tl.key === 'missing' ? '' : pic(tl.n) ? `<img class="rr-thumb" src="${esc(pic(tl.n))}" alt="" loading="lazy" decoding="async">` : '<span class="rr-ph" aria-hidden="true"><i></i><i></i></span>'}</span>`
        + `<span class="rr-tc">${counts(tl)}</span></button></li>`).join('')}</ul>`
      + `<button type="button" class="rr-btn rr-btn2 rr-btni" data-step="1" aria-label="${t('deck.next')}"${tiles[tiles.length - 1] === firstOpen ? ' disabled' : ''}>${ico('arrow', 16)}</button></div>`
      + tiles.map(panel).join('') + '</section>' : '';
    if (deckSec) sections.push(['deck', t('menu.deck'), '']);

    // The firms: the first 2 come with the report; the others, why each fits and the ask come with the full research.
    const firms = groupsOn ? withGroups(r.firms || []) : r.firms || [];
    const shown = x || v3 ? firms : firms.slice(0, 2);   // older reports held every firm; the page showed 2 before the research, as it did
    const more = x ? 0 : v3 ? Number(r.firms_more) || 0 : Math.max(0, firms.length - 2);
    const tipOf = new Map(((x && x.investors) || []).map((f) => [f.slug, f]));
    const AWARDED = ['The Magnificent 100', 'Shot Caller', 'Fast & Curious', 'Pathfinder', 'Laser Focus', 'Hot & Fresh'];
    const usHome = (f) => country === 'US' && String(f.country || '').toUpperCase() === 'US';
    const firmCard = (f, i) => {
      const tip = tipOf.get(f.slug) || {}, badges = tip.badges || [], two = f.n24_stage != null && f.n24 != null;
      const place = [f.city, f.country].filter(Boolean).join(', ');
      const applyUrl = safeUrl(f.apply) || safeUrl(tip.apply);
      const pitchOk = ready && !NOPITCH[f.tier] && applyUrl && (v3 ? true : !!x);
      const awarded = badges.filter((b) => AWARDED.includes(b.v)).map((b) => `<span class="rr-tag rr-tink">${ico('star', 13)}${esc(b.v)}</span>`).join('');
      const marks = (f.marks || []).map((m) => `<span class="rr-tag rr-tgrn">${ico('check', 13)}${esc(m)}</span>`).join('');
      const why = (f.reasons || []).filter((x2) => ['model', 'country', 'region', 'feedback', 'held'].includes(x2.k) && !(x2.k === 'country' && usHome(f))).map((x2) => `<p class="rr-small">${esc(x2.text)}</p>`).join('');
      const col = (label, body) => (body ? `<div class="rr-col"><span class="rr-label">${label}</span>${body}</div>` : '');
      const nCty = two && f.n24_country != null ? Number(f.n24_country) : Number(f.n_country);
      const geo = f.geo === 'country' && !usHome(f) ? `<p class="rr-small">${nCty ? t('firms.geo_country', { n: nCty }) : t('firms.geo_home')}</p>`
        : f.geo === 'region' ? `<p class="rr-small">${t('firms.geo_region')}</p>` : '';
      const fitN = two ? f.n24_fit : f.fit;
      const fit = (marks ? `<div class="rr-tags">${marks}</div>` : '') + (Number(fitN) ? `<p class="rr-body rr-b5">${t('firms.fit_n', { n: fitN, stage: stageW })}</p><p class="rr-num">${two ? t('firms.in2y') : t('firms.in12m')}</p>` : '') + geo + why;
      const act0 = two ? `<p class="rr-body rr-b5">${t('firms.deals', { n: f.n24 })}</p>${f.last_deal ? `<p class="rr-num">${t('firms.last', { date: day(f.last_deal) })}</p>` : ''}`
        : f.n12 != null ? `<p class="rr-body rr-b5">${t('firms.deals12', { n: f.n12 })}</p>${Number(f.n90) || f.last_deal ? `<p class="rr-num">${[Number(f.n90) ? t('firms.n90', { n: f.n90 }) : '', f.last_deal ? t('firms.last', { date: day(f.last_deal) }) : ''].filter(Boolean).join(' \u00b7 ')}</p>` : ''}` : '';
      const pct = two && Number(f.n24) ? Math.round((100 * Number(f.n24_stage)) / Number(f.n24)) : f.stage_pct != null ? Number(f.stage_pct) : null;
      const stg = pct == null ? '' : `<div class="rr-track"><i style="width:${Math.max(2, Math.min(100, pct))}%"></i></div>`
        + (two ? `<p class="rr-body rr-b5">${t('firms.of_stage', { a: f.n24_stage, n: f.n24, stage: stageW })}</p>${Number(f.n24_sector) ? `<p class="rr-num">${t('firms.in_field', { n: f.n24_sector })}</p>` : ''}`
          : `<p class="rr-body rr-b5">${t('firms.stage_pct', { n: pct })}</p>${Number(f.sector_pct) ? `<p class="rr-num">${t('firms.sector_pct', { n: f.sector_pct })}</p>` : ''}`);
      // Leads and cheque size sit under Activity, as drawn (round 4); "How to get in" is gone.
      const ways = badges.filter((b) => !AWARDED.includes(b.v)).map((b) => `<p class="rr-body rr-b5 rr-gap">${esc(b.v)}</p>${b.n ? `<p class="rr-num">${esc(b.n)}</p>` : ''}`).join('');
      const size = f.rounds && f.rounds.n >= 5 ? `<p class="rr-body rr-b5 rr-gap">${t('firms.rounds', { lo: usd(f.rounds.lo), hi: usd(f.rounds.hi) })}</p><p class="rr-num">${t('firms.rounds_n', { n: f.rounds.n, stage: stageW })}</p>` : '';
      const full = groupsOn && !NOPITCH[f.tier];   // under 7: no "what to say" (29 Nov 15:04; was 8)
      // What they look for (round 4): up to 4 statements, each "They want" and, with the research, "You have" when the deck
      // shows it. Before the research: the statement the report holds, "They want" only. Nothing known: no column.
      const wants = tip.wants && tip.wants.length ? tip.wants : f.wants && f.wants.length ? f.wants : f.summary && f.summary.text ? [{ text: f.summary.text, who: f.summary.who, title: f.summary.title, year: f.summary.year }] : [];
      const pair = (w) => { const src = safeUrl(w.src);
        return `<div class="rr-want"><div class="rr-wrow"><span class="rr-wi" aria-hidden="true">${ico('target', 14)}</span><div class="rr-wt"><span class="rr-num">${t('firms.want')}</span>`
          + `<p class="rr-body">${esc(wantText(w))}${src ? ` <a class="rr-link rr-src" target="_blank" rel="noopener nofollow" href="${esc(src)}">${t('comp.source')}</a>` : ''}</p>`
          + `${whoOf(w, f) || w.year ? `<p class="rr-num">${esc([whoOf(w, f), w.year].filter(Boolean).join(', '))}</p>` : ''}</div></div>`
          + (w.have ? `<div class="rr-wrow rr-whave"><span class="rr-wc" aria-hidden="true">${ico('check', 14, '#FFFFFF')}</span><div class="rr-wt"><span class="rr-num rr-grn">${t('firms.have')}</span><p class="rr-body rr-b6">${esc(w.have)}</p></div></div>` : '')
          + '</div>'; };
      const look = wants.length === 1 ? col(t('firms.look'), pair(wants[0])) : '';
      const lookWide = wants.length > 1 ? `<div class="rr-col"><span class="rr-label">${t('firms.look')}</span><div class="rr-wants">${wants.map((w) => `<div class="rr-wbox">${pair(w)}</div>`).join('')}</div></div>` : '';
      const pitch = pitchOk ? `<a class="rr-btn rr-pitch" target="_blank" rel="noopener nofollow" href="${esc(applyUrl)}" aria-label="${t('firms.pitch_to', { name: f.name })}">${t('firms.pitch')}${ico('arrow', 16)}</a>` : '';
      const sayText = full && f.tier !== 'long' && f.say ? `<div class="rr-sayt"><span class="rr-label">${t('firms.say')}</span><p class="rr-body rr-b5">${esc(f.say)}</p></div>` : '';
      const say = sayText || pitch ? `<div class="rr-quiet rr-say${sayText ? '' : ' rr-sayp'}">${sayText}${pitch}</div>` : '';   // Pitch sits with what to say (Round 3, 4.8)
      return `<article class="rr-card rr-firm"><div class="rr-row1 rr-wrap rr-top0"><div class="rr-fh"><span class="rr-num rr-ink">${i + 1}</span>`
        + `<span class="rr-av"><img src="/assets/logos/f-${encodeURIComponent(f.slug)}.png" alt="" onerror="this.parentNode.textContent='${initials(f.name)}'"></span>`
        + `<div class="rr-fn"><div class="rr-tags">${firmLink(f, 'rr-h3 rr-nm')}${f.tier === 'best' ? `<span class="rr-tag rr-tgrn">${t('firms.groups.best')}</span>` : ''}${f.match === 'wider' ? `<span class="rr-tag">${t('firms.wider')}</span>` : ''}</div><p class="rr-num">${esc(place)}</p></div></div>`
        + `<div class="rr-tags">${awarded}</div></div>`
        + `<div class="rr-grid4${look ? '' : ' rr-g3'}">${col(t('firms.fit'), fit)}${col(t('firms.activity'), act0 + ways + size)}${col(t('firms.stage'), stg)}${look}</div>` + lookWide + say + '</article>';
    };
    // Knows your sector, Long shots: a light row each (Round 3, artboards 4.4 and 4.5), not numbered, no Pitch.
    const lightRow = (f) => {
      const place = [f.city, f.country].filter(Boolean).join(', ');
      const fb = (f.reasons || []).find((x2) => x2.k === 'feedback');
      const fitN = f.n24_fit != null ? f.n24_fit : f.fit;
      const fact = f.tier === 'feedback' ? (fb ? esc(fb.text) : t('firms.light_feedback'))
        : f.n24_stage != null && Number(f.n24) ? t('firms.of_stage', { a: f.n24_stage, n: f.n24, stage: stageW }) : t('firms.light_long');
      return `<li class="rr-line rr-lrow"><span class="rr-av rr-av32">${initials(f.name)}</span><div class="rr-lname">${firmLink(f, 'rr-h3 rr-nm')}${place ? `<p class="rr-num">${esc(place)}</p>` : ''}</div><p class="rr-small rr-lfact">${fact}</p></li>`;
    };
    const GTONE = { best: ['star', 'g'], strong: ['check', 'g'], rest: ['target', 'n'], feedback: ['talk', 'b'], long: ['flag', 'a'] };
    const LIGHT = { feedback: 1, long: 1 };   // Knows your sector, Long shots: light rows (Round 3, 4.4 and 4.5). Also a fit is a full card (round 4).
    let pos = 0;
    const groupHtml = groupsOf(shown).map((g) => (g.tier === 'none' || g.tier === 'aim' ? '<div class="rr-group">' : `<div class="rr-group rr-g${GTONE[g.tier][1]}"><div class="rr-gh"><span class="rr-ibox">${ico(GTONE[g.tier][0], 16)}</span><h3 class="rr-h3">${t('firms.groups.' + g.tier)}</h3></div>`)
      + (LIGHT[g.tier] ? `<ul>${g.firms.map(lightRow).join('')}</ul>` : g.firms.map((f) => firmCard(f, pos++)).join('')) + '</div>').join('');
    // Your ask: a card in Part 3, after the firms, with the drawn title (round 4). Today's content: the answer, the count, the
    // scale, the peers, what to do. No dot chart in this work.
    const rr = x && x.rounds;
    // Round 4, as drawn: one ring per similar round on a line from $0, stacked where amounts meet; "For you" over the middle
    // half of those rounds (the quartiles the research holds); the founder's ask as the yellow dot on the line.
    const dotChart = (rd) => {
      const am = rd.amounts, ask = Number(rd.ask) || 0;
      const need = Math.max(rd.p90 * 1.4, rd.p75 * 1.6, ask * 1.15, 1);
      let step = 0; for (let k = 3; !step; k++) for (const m of [1, 2, 2.5, 5]) { const st = m * 10 ** k; if (st * 5 >= need) { step = st; break; } }
      const top = step * 5, at = (v) => Math.max(0, Math.min(100, (100 * v) / top));
      const lab = (v) => (top >= 2e6 ? '$' + String(+(v / 1e6).toFixed(1)) + 'M' : '$' + Math.round(v / 1e3) + 'K');
      const bins = new Map(); let over = 0;
      for (const v of am) { if (v > top) over++; const b = Math.min(40, Math.max(1, Math.round(v / (top / 40)))); bins.set(b, (bins.get(b) || 0) + 1); }
      const tall = Math.max(...bins.values()), sp = Math.max(5, Math.min(15, Math.floor(108 / tall))), dot = Math.max(4, sp - 3);
      const rings = [...bins].map(([b, n]) => Array.from({ length: n }, (_, i) => `<i style="left:${(b * 2.5).toFixed(1)}%;--k:${i}"></i>`).join('')).join('');
      const lo = at(rd.p25), hi = at(rd.p75);
      const ticks = [0, 1, 2, 3, 4, 5].map((i) => `<span class="rr-num" style="left:${i * 20}%;transform:translateX(-${i ? (i === 5 ? 100 : 50) : 0}%)">${lab(i * step)}${i === 5 && over ? '+' : ''}</span>`).join('');
      return `<div class="rr-dots" style="--s:${sp}px;--d:${dot}px;--n:${tall}" role="img" aria-label="${t('ask.chart_aria', { n: am.length, top: lab(top), lo: usd(rd.p25), hi: usd(rd.p75) })}${ask ? ' ' + t('ask.you', { ask: usd(ask) }) + '.' : ''}">`
        + `<div class="rr-dfor" style="left:clamp(64px,${((lo + hi) / 2).toFixed(1)}%,calc(100% - 64px))"><span class="rr-label rr-rev">${t('ask.for_you')}</span><p class="rr-h3">${esc(usd(rd.p25))}–${esc(usd(rd.p75))}</p></div>`
        + `<div class="rr-dplot"><div class="rr-dzone" aria-hidden="true" style="left:${lo.toFixed(1)}%;width:${(hi - lo).toFixed(1)}%"></div><div class="rr-drings" aria-hidden="true">${rings}</div></div>`
        + `<div class="rr-daxis">${ask ? `<span class="rr-dyou" aria-hidden="true" style="left:${at(ask).toFixed(1)}%"></span>` : ''}</div><div class="rr-dticks">${ticks}</div></div>`;
    };
    const askBody = rr && Array.isArray(rr.amounts) && rr.amounts.length >= 5 ? (() => {
      const what = [rr.sector ? sectorWord(rr.sector) : '', String(rr.stage || '').toLowerCase()].filter(Boolean).join(' ');
      const pe = rr.peers && rr.ask ? rr.peers : null;
      return `<div class="rr-sh rr-sh3"><span class="rr-ibox">${ico('coin', 16)}</span><h3 class="rr-h3">${t('ask.title')}</h3></div>`
        + (rr.n ? `<p class="rr-small">${t('ask.count', { n: Number(rr.n).toLocaleString('en-US'), what, when: t(Number(rr.months) === 60 ? 'ask.when_60' : 'ask.when_24') })}</p>` : '')
        + dotChart(rr)
        + (rr.ask ? '' : `<p class="rr-small rr-red rr-warn">${ico('warn', 16)}${t('ask.none')}</p>`)
        + (pe ? `<span class="rr-label rr-peh">${t('ask.peers_h', { ask: usd(rr.ask) })}</span><ul class="rr-peers">`
          + [t('ask.peers_uni', { n: pe.uni }), t('ask.peers_co', { n: pe.co }), t('ask.peers_built', { n: pe.built })].map((v) => `<li class="rr-quiet"><p class="rr-h3 rr-b5">${v}</p></li>`).join('') + '</ul>' : '');
    })() : rr ? (() => {   // a report from before the round amounts were kept: today's content
      const top = Math.max(rr.p90 * 1.12, (rr.ask || 0) * 1.12), at = (v) => Math.max(0, Math.min(100, (100 * v) / top));
      const mark = (v, low) => `<div class="rr-am${low ? ' rr-am2' : ''}" style="left:${at(v).toFixed(1)}%"><span class="rr-h3">${esc(usd(v))}</span></div>`;   // on a phone every other amount sits a line lower
      const what = [rr.sector ? sectorWord(rr.sector) : '', String(rr.stage || '').toLowerCase()].filter(Boolean).join(' ');
      const pe = rr.peers && rr.ask ? rr.peers : null;
      return `<div class="rr-sh rr-sh3"><span class="rr-ibox">${ico('coin', 16)}</span><h3 class="rr-h3">${t('ask.title')}</h3></div>`
        + (rr.ask ? (rr.line ? `<p class="rr-h3">${esc(rr.line)}</p>` : '') : `<p class="rr-h3 rr-red rr-warn">${ico('warn', 16)}${t('ask.none')}</p>`)
        + (rr.n ? `<p class="rr-small">${t('ask.count', { n: Number(rr.n).toLocaleString('en-US'), what, when: t(Number(rr.months) === 60 ? 'ask.when_60' : 'ask.when_24') })}</p>` : '')
        + `<div class="rr-scale" role="img" aria-label="${t('ask.aria', { p25: usd(rr.p25), p50: usd(rr.p50), p75: usd(rr.p75), p90: usd(rr.p90) })}"><div class="rr-strk"></div><div class="rr-band" style="left:${at(rr.p25).toFixed(1)}%;width:${(at(rr.p75) - at(rr.p25)).toFixed(1)}%"></div>`
        + (rr.ask ? `<div class="rr-you" style="left:${at(rr.ask).toFixed(1)}%"><span class="rr-num">${t('ask.you', { ask: usd(rr.ask) })}</span></div>` : '')
        + `${mark(rr.p25)}${mark(rr.p50, 1)}${mark(rr.p75)}${mark(rr.p90, 1)}</div>`
        + (pe ? `<span class="rr-label">${t('ask.peers_h', { ask: usd(rr.ask) })}</span><ul class="rr-peers">`
          + [t('ask.peers_uni', { n: pe.uni }), t('ask.peers_co', { n: pe.co }), t('ask.peers_built', { n: pe.built })].map((v) => `<li class="rr-quiet"><p class="rr-body rr-b5">${v}</p></li>`).join('') + '</ul>'
          + (pe.line ? `<p class="rr-body"><span class="rr-label rr-ink">${t('ask.todo')}</span> ${esc(pe.line)}</p>` : '') : '');
    })() : '';
    // Skip these firms: the research's list plus any firm shown earlier that turned out to hold a competitor (tier "held").
    const skipBy = new Map();
    const addSkip = (slug, name, backed) => { const k = slug || name; const e = skipBy.get(k) || { slug, name, backed: [] }; for (const c of backed || []) if (c && !e.backed.includes(c)) e.backed.push(c); skipBy.set(k, e); };
    ((x && x.skip) || []).forEach((f) => addSkip(f.slug, f.name, f.backed));
    shown.filter((f) => f.tier === 'held').forEach((f) => addSkip(f.slug, f.name, f.holds || []));
    const skip = Array.from(skipBy.values());
    // Firms that hold a competitor: the red group, a heading and a plain three-column list (round 4, answer 2). Not numbered.
    const skipCard = skip.length ? `<div class="rr-group rr-gr rr-holds"><div class="rr-gh"><span class="rr-ibox">${ico('ban', 16)}</span><h3 class="rr-h3">${t('firms.skip_h')}</h3></div>`
      + `<ul class="rr-skipl">${skip.map((f) => `<li>${f.slug ? `<a class="rr-link" target="_blank" rel="noopener" href="/vc/${encodeURIComponent(f.slug)}/">${esc(f.name)}</a>` : esc(f.name)}${f.backed.length ? `<span class="rr-small">${t('firms.backed', { names: f.backed.join(', ') })}</span>` : ''}</li>`).join('')}</ul></div>` : '';
    const ou = r.outstanding;
    const ouLink = ou ? safeUrl(ou.link) : '';
    const outst = ou ? `<div class="rr-outst"><div class="rr-sh"><span class="rr-ibox rr-ibg">${ico('star', 16, '#FFFFFF')}</span><h3 class="rr-h2">${t('firms.outstanding')}</h3></div>`
      + (ouLink ? `<span><a class="rr-btn" href="${esc(ouLink)}" target="_blank" rel="noopener">${t('firms.outstanding_link')}${ico('arrow', 16)}</a></span>` : `<p class="rr-body">${t('firms.outstanding_link')}</p>`)
      + ((ou.latest || []).length ? `<div class="rr-card"><span class="rr-label">${t('firms.outstanding_latest')}</span><ul>${ou.latest.map((l) => `<li class="rr-line rr-lrow"><span class="rr-av rr-av32">${initials(l.name)}</span><p class="rr-h3 rr-lname">${esc(l.name)}</p>`
        + `<p class="rr-small rr-lfact">${l.date ? t('firms.invested', { date: day(l.date) }) : ''}</p>${l.slug ? `<a class="rr-link" target="_blank" rel="noopener" href="/vc/${encodeURIComponent(l.slug)}/" aria-label="${t('firms.view_aria', { name: l.name })}">${t('firms.view')}</a>` : ''}</li>`).join('')}</ul></div>` : '') + '</div>' : '';
    const then = r.then || [];
    const thenCard = then.length ? `<div class="rr-card"><p class="rr-label">${t('firms.then')}</p><ul>${then.map((l) => `<li class="rr-line">${firmLink(l)}<span class="rr-small">after ${esc(l.after)}${l.n > 1 ? ', ' + l.n + ' startups' : ''}</span></li>`).join('')}</ul></div>` : '';
    const lockCard = (title, id) => `<div class="rr-card rr-lockc"${id ? ` id="${id}"` : ''}><p class="rr-h3">${title}</p><div aria-hidden="true" class="rr-shims"><span class="rr-shim" style="width:72%"></span><span class="rr-shim" style="width:55%"></span><span class="rr-shim" style="width:64%"></span></div><a href="#offer" class="rr-link">${t('locked.link')}</a></div>`;
    const firmsLocked = !x && more ? lockCard(t('locked.firms', { n: more })) : '';
    const nReal = shown.filter((f) => f.tier !== 'held').length;
    const few = x && nReal < 3 ? `<div class="rr-notice rr-nn">${ico('warn', 18)}<p class="rr-body rr-ntxt">${nReal ? t('firms.few', { n: nReal }) : t('firms.none')}</p><a class="rr-link" href="/investors/" target="_blank" rel="noopener">${t('firms.browse')}</a></div>` : '';
    const firmTodo = !ready && shown.length && x ? (almost(r) ? t('firms.polish_first') : t('firms.fix_first')) : nowLine('firms');
    // No heading line here: the frame opens Part 3 straight with the firm groups (round 4, 29 Nov 14:30). The section keeps its
    // name for the menu and for screen readers.
    const firmsSec = `<section id="firms" aria-label="${t('firms.h')}" class="rr-sec">${o.where || ''}`
      + (shown.length ? groupHtml : x ? '' : `<p class="rr-small">${t('firms.none')}</p>`) + few
      + outst + firmsLocked + thenCard + skipCard + '</section>';
    sections.push(['firms', t('menu.firms'), '', !x]);
    const askSec = x ? (rr ? `<section id="ask" aria-label="${t('ask.title')}" class="rr-card rr-ask">${askBody}</section>` : '')
      : `<section id="ask" aria-label="${t('ask.h')}" class="rr-sec">${head('ruler', t('ask.h'), { locked: true })}${lockCard(t('locked.ask'))}</section>`;
    if (askSec) sections.push(['ask', t('menu.ask'), '', !x]);

    // Competitors, who tried this before: with the full research; before it, a locked card with no names and no count.
    const comp = (x && x.competitors) || [];
    const fresh = (g) => { const ys = (String(g.what || '').match(/\b(19|20)\d{2}\b/g) || []).map(Number); return !ys.length || Math.max(...ys) >= new Date().getFullYear() - 10; };
    const compRow = (cpt) => {
      const has = [cpt.raised ? `<li>${esc(cpt.raised.text)} <span class="rr-num">${t('comp.raised')}${cpt.raised.date ? ' · ' + esc(day(cpt.raised.date)) : ''}</span></li>` : '',
        ...(cpt.facts || []).map((f) => `<li>${esc(f.v)}${f.n ? ` <span class="rr-num">${esc(f.n)}</span>` : ''}</li>`),
        ...(cpt.strong || []).map((g) => `<li>${g.src ? ext(g.src, g.what) : esc(g.what)}</li>`)].join('');
      const news = (cpt.news || []).filter(fresh).map((g) => `<li>${g.src ? ext(g.src, g.what) : esc(g.what)}</li>`).join('');
      const backers = cpt.backers && cpt.backers.list && cpt.backers.list.length ? cpt.backers.list.map((b) => (b.slug ? firmLink(b) : esc(b.name))).join(', ') : '';
      return `<tr class="rr-tr"><th scope="row"><div class="rr-cmp"><span class="rr-av rr-av32">${initials(cpt.name)}</span><div class="rr-cmpt">${cpt.site ? ext('https://' + cpt.site, cpt.name, 'rr-h3 rr-nm') : `<span class="rr-h3">${esc(cpt.name)}</span>`}`
        + `${cpt.what ? `<p class="rr-small">${esc(cpt.what)}</p>` : ''}${cpt.src ? (safeUrl(cpt.src) ? `<a class="rr-link" target="_blank" rel="noopener nofollow" href="${esc(safeUrl(cpt.src))}">${t('comp.source')}</a>` : t('comp.source')) : ''}</div></div></th>`
        + `<td data-label="${t('comp.have')}" class="rr-small">${has ? `<ul>${has}</ul>` : t('comp.nothing')}</td><td data-label="${t('comp.news')}" class="rr-small">${news ? `<ul>${news}</ul>` : ''}</td>`
        + `<td data-label="${t('comp.backed')}" class="rr-small">${backers}</td><td data-label="${t('comp.answer')}" class="rr-body rr-b5 rr-ans">${esc(cpt.move || cpt.you || '')}</td></tr>`;
    };
    const compSec = x ? `<section id="comp" aria-label="${t('comp.h')}" class="rr-sec">${head('people', t('comp.h'))}`
      + (comp.length ? `<div class="rr-card rr-tablec"><table class="rr-sheet"><thead><tr><th scope="col" class="rr-label" style="width:22%">${t('comp.company')}</th><th scope="col" class="rr-label" style="width:25%">${t('comp.have')}</th>`
        + `<th scope="col" class="rr-label" style="width:17%">${t('comp.news')}</th><th scope="col" class="rr-label" style="width:16%">${t('comp.backed')}</th><th scope="col" class="rr-label" style="width:20%">${t('comp.answer')}</th></tr></thead><tbody>${comp.map(compRow).join('')}</tbody></table></div>`
        : `<div class="rr-card rr-empty">${ico('people', 20)}<p class="rr-h3">${t('comp.none')}</p><p class="rr-small">${t('comp.none_line')}</p></div>`) + doThis(nowLine('competitors') || (comp.length ? '' : t('comp.none_todo'))) + '</section>'
      : `<section id="comp" aria-label="${t('comp.h')}" class="rr-sec">${head('people', t('comp.h'), { locked: true })}${lockCard(t('locked.comp'))}</section>`;
    sections.splice(sections.findIndex((s) => s[0] === 'firms'), 0, ['comp', t('menu.comp'), '', !x]);

    const tried = (x && x.tried) || [];
    const OUT = { Acquired: ['acq', ''], 'Changed direction': ['turn', ' rr-tamb'], 'Shut down': ['shut', ' rr-tred'] };
    const triedSec = x ? `<section id="tried" aria-label="${t('tried.h')}" class="rr-sec">${head('flag', t('tried.h'))}`
      + (tried.length ? `<div class="rr-tried">${tried.map((tt) => { const oc = OUT[tt.outcome] || ['turn', ''];
        return `<article class="rr-card rr-tcard"><div class="rr-row1"><h3 class="rr-h3">${esc(tt.name)}</h3>${tt.outcome ? `<span class="rr-tag${oc[1]}">${ico(oc[0], 13)}${esc(tt.outcome)}</span>` : ''}</div>`
          + `${tt.years ? `<span class="rr-num">${esc(tt.years)}</span>` : ''}${tt.happened ? `<p class="rr-small">${esc(tt.happened)}</p>` : ''}<div class="rr-tags rr-links">${tt.src ? ext(tt.src, t('tried.read')) : ''}`
          + (tt.founders || []).map((f) => ext('https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(f + ' ' + tt.name), fill(T.tried && T.tried.linkedin || '{name} on LinkedIn', { name: f }))).join('') + '</div></article>'; }).join('')}</div>`
        + `<div class="rr-card"><h3 class="rr-h3">${t('tried.ask_h')}</h3><ol>${((T.tried && T.tried.q) || []).map((q, i) => `<li class="rr-line"><span class="rr-num rr-ink">${i + 1}</span><span class="rr-body">${esc(q)}</span></li>`).join('')}</ol></div>`
        : `<div class="rr-card rr-empty">${ico('flag', 20)}<p class="rr-h3">${t('tried.none')}</p><p class="rr-small">${t('tried.none_line')}</p></div>`) + doThis(nowLine('tried')) + '</section>'
      : `<section id="tried" aria-label="${t('tried.h')}" class="rr-sec">${head('flag', t('tried.h'), { locked: true })}${lockCard(t('locked.tried'))}</section>`;
    sections.push(['tried', t('menu.tried'), '', !x]);

    // The one offer for the full research, until it is bought. Counts only where the report already knows them.
    const paid = !!r.research_paid;
    const offerRow = (icon, label, count) => `<li class="rr-ofr">${ico(icon, 16)}<span class="rr-body">${label}</span>${count ? `<span class="rr-num">${count}</span>` : ''}</li>`;
    // Problem states (Round 3, 5a-5c): a notice bar. Paid but unfinished and failed take the offer block's place; out of
    // credits sits above it (the founder tops up, then unlocks).
    const N = o.notice || (paid ? { kind: 'paid' } : null);
    const notice = !N || x ? '' : N.kind === 'credits'
      ? `<div class="rr-notice rr-na" role="status">${ico('coin', 18)}<div class="rr-ntxt"><p class="rr-h3">${t('notice.credits_h', { left: N.left != null ? N.left : '?', need: N.need || COST.research })}</p><p class="rr-small">${t('notice.credits_line')}</p></div><a class="rr-link" href="/plans/" data-open="paywall">${t('notice.prices')}</a><button type="button" class="rr-btn" id="rd-topup">${t('notice.topup')}</button></div>`
      : N.kind === 'paid'
      ? `<section id="offer" aria-label="${t('offer.label')}" class="rr-notice rr-nb">${ico('warn', 18)}<div class="rr-ntxt"><p class="rr-h3">${t('notice.paid_h')}</p><p class="rr-small" id="rd-rmsg" aria-live="polite">${N.text ? esc(N.text) : t('notice.paid_line')}</p></div><button type="button" class="rr-btn" id="rd-buy"${o.canResearch === false ? ' disabled' : ''}>${t('offer.finish')}</button></section>`
      : `<section id="offer" aria-label="${t('offer.label')}" class="rr-notice rr-nr" role="alert">${ico('shut', 18)}<div class="rr-ntxt"><p class="rr-h3">${t('notice.failed_h')}</p><p class="rr-small" id="rd-rmsg">${N.text ? esc(N.text) : t('notice.failed_line', { n: COST.research })}</p></div><button type="button" class="rr-btn" id="rd-buy"${o.canResearch === false ? ' disabled' : ''}>${t('notice.retry')}</button></section>`;
    const offer = x ? '' : o.running ? stepsCard(T.running, 'offer') : N && N.kind !== 'credits' ? notice : notice + `<section id="offer" aria-label="${t('offer.label')}" class="rr-offer"><div class="rr-offl"><span class="rr-label rr-amb">${paid ? t('offer.paid') : t('offer.label')}</span><h2 class="rr-h2">${t('offer.h')}</h2>`
      + (paid ? '' : `<div class="rr-scn"><span class="rr-display">${COST.research}</span><span class="rr-num">${t('offer.credits')}</span></div>`)
      + `<button type="button" class="rr-btn rr-btnw" id="rd-buy"${o.canResearch === false ? ' disabled' : ''}>${paid ? t('offer.finish') : t('offer.btn', { n: COST.research })}</button><p class="rr-small rr-omsg" id="rd-rmsg" aria-live="polite">${o.paidMsg && paid ? esc(o.paidMsg) : ''}</p></div>`
      + `<ul class="rr-offr">${offerRow('people', t('offer.comp'))}${offerRow('target', t('offer.firms'), more ? t('offer.more', { n: more }) : '')}${offerRow('flag', t('offer.tried'))}${offerRow('ruler', t('offer.ask'), c.ask && c.ask.n ? t('offer.rounds', { n: c.ask.n }) : '')}</ul></section>`;

    // The closing note and the feedback box (ready_feedback, as before).
    const cl = T.closing || {};
    const closing = `<section id="feedback" aria-label="${t('menu.feedback')}" class="rr-card rr-close"><div class="rr-note">`
      + (cl.photo ? `<img src="${esc(cl.photo)}" width="72" height="72" alt="${esc(o.photoAlt || '')}" class="rr-photo">` : '')   // the founder's photo, the same file as on the pricing block
      + `<div class="rr-notet"><p class="rr-body">${t('closing.note')}</p><p class="rr-small">${t('closing.sign')}</p></div></div>`
      + `<div class="rr-fb" id="rd-fb"><label for="rd-fbt" class="rr-h3">${t('closing.label')}</label><textarea id="rd-fbt" rows="4" maxlength="4000"></textarea><button type="button" class="rr-btn" id="rd-fbgo">${t('closing.send')}</button><p class="rr-small" id="rd-fbmsg" aria-live="polite"></p></div></section>`;
    sections.push(['feedback', t('menu.feedback'), '']);

    // The menu: a sticky list on the left on a wide screen; on a phone (and up to 1000 px) a "Sections" button that opens it
    // as a bottom sheet (Round 3, 6e). The same entries in both.
    // Round 4 (answer 1): a flat list in the page's order, with the drawn names. No part headings, no counts, no locks. While the
    // research runs, the entries being worked on pulse.
    const ORDER = ['read', 'next', 'exceptional', 'deck', 'comp', 'tried', 'firms', 'ask', 'feedback'];
    const menuList = ORDER.map((id) => sections.find((s) => s[0] === id)).filter(Boolean);
    const first = menuList[0] && menuList[0][0];
    const entries = (cls) => menuList.map(([id, label, , locked]) => `<li><a href="#${id}" class="${cls}"${cls === 'rr-mi' && id === first ? ' aria-current="true"' : ''}><span>${label}</span>${locked && o.running ? `<span class="rr-mn"><span class="rr-pulse rr-mdot" role="img" aria-label="${t('running.menu')}"></span></span>` : ''}</a></li>`).join('');
    const unlock = (cls) => (x || o.running ? '' : `<li class="${cls}"><a href="#offer" class="rr-btn">${paid ? t('offer.finish') : t('menu.unlock', { n: COST.research })}</a></li>`);
    const menu = `<aside class="rr-aside" aria-label="${t('menu.label')}"><nav><ol class="rr-menu">${entries('rr-mi')}${unlock('rr-mu')}</ol></nav></aside>`;
    const mbar = `<div class="rr-mbar"><button type="button" class="rr-btn rr-btn2" id="rd-sections" aria-haspopup="dialog" aria-controls="rd-bsheet" aria-expanded="false">${ico('list', 16)}${t('menu.sections')}</button></div>`;
    const bsheet = `<div class="rr-bsheetbg" id="rd-bsheet" hidden><div class="rr-bsheet" role="dialog" aria-modal="true" aria-labelledby="rd-bsheeth"><div class="rr-handle" aria-hidden="true"></div>`
      + `<div class="rr-row1"><h2 class="rr-h3" id="rd-bsheeth">${t('menu.sections')}</h2><button type="button" class="rr-btn rr-btn2 rr-btni" id="rd-bsheetx" aria-label="${t('menu.close')}">${ico('shut', 16)}</button></div>`
      + `<nav aria-label="${t('menu.label')}"><ol class="rr-bmenu">${entries('rr-bmi')}${unlock('rr-bmu')}</ol></nav></div></div>`;

    // Round 4: the page in four numbered parts, each opened by its dark band, white cards on the part's colour.
    // 1 Your deck · 2 Your landscape · 3 Your raise · 4 Your feedback. A part with nothing in it is left out.
    const part = (n, key, items) => { const inner = items.filter(Boolean).join(''); return inner ? `<div class="rr-part rr-part${n}" id="part${n}" data-part="${n}"><div class="rr-bandp"><span class="rr-display rr-amb" aria-hidden="true">${n}</span><h2 class="rr-display">${t('parts.' + key)}</h2></div><div class="rr-pbody">${inner}</div></div>` : ''; };
    const body = [part(1, 'deck', [read, next, exc, deckSec]), part(2, 'landscape', [offer, compSec, triedSec]),
      part(3, 'raise', [firmsSec, askSec, x ? doThis(firmTodo) : '']), part(4, 'feedback', [closing])].join('');
    return `<div class="rr-page">${header}${o.same ? `<p class="rr-small rr-same">${esc(o.same)}</p>` : ''}${mbar}${bsheet}<div class="rr-main">${menu}<div class="rr-content">${body}</div></div></div>`;
  }

  // ---- The PDF: "PDF 2 · By priority". Round 4: the sections in the page's order (deck; competitors, who tried this before;
  // firms, the skip list, your ask), no bands or colours. Text only, one column, US Letter, full content. A document of its own, not the page
  // printed: the deck feedback as a to-do (1 Fix first, 2 Then polish, 3 Keep), each item with its slide; then the research
  // parts if bought, or one closing line about them if not (Round 3, 7). Nothing locked is in it: the research parts come only
  // from r.research, which the report holds only once it is bought.
  // pdfBlocks() is the content, once. Two outputs read it: pdfDoc() is the definition pdfmake turns into the .pdf file (Download
  // PDF), renderPdf() is the same content as an HTML page (the &pdf=show view on previews).
  // A block: { k: 'label' | 'h1' | 'meta' | 'h2' | 'h3' | 'p' | 's' | 'todo' | 'list', tone, runs | items }. A run: a string,
  // or { text, b (bold), m (mono, grey), k (mono label), g (grey small), link, tone }. A list item is an array of blocks kept on
  // one page (an item never splits from its fix).
  function pdfBlocks(r, o) {
    o = o || {}; r = pageCopy(r);
    const T = o.copy || {}, t = (path, v) => { let x = T; for (const k of path.split('.')) x = x && x[k]; if (Array.isArray(x) && v && 'n' in v) x = x[Number(v.n) === 1 ? 0 : 1]; return fill(x == null ? '' : x, v); };
    const co = r.company || {}, rd = r.read || null, x = r.research || null, P = 'pdfdoc.';
    const deck = r.scores && r.scores.deck != null ? Number(r.scores.deck) : null, ready = deck == null || deck >= READY;
    const stageW = String((rd && rd.stage_read !== 'Idea' && rd.stage_read) || co.stage || '').toLowerCase();
    const where = (w) => { const p = placeOf(w); return p.key === 'missing' ? t(P + 'missing') : p.n ? t(P + 'slide', { n: p.n }) : w ? String(w).toLowerCase() : t(P + 'whole'); };
    const meta = (parts) => ({ text: parts.filter(Boolean).join(' · '), m: 1 });
    const link = (u, label) => { const h = safeUrl(u); return h ? { text: label, link: h } : label; };
    const B = [], p = (k, runs, tone) => B.push({ k, runs: [].concat(runs).filter((x2) => x2 !== '' && x2 != null), tone });
    const list = (ordered, items, tone) => { if (items.length) B.push({ k: 'list', ordered, items, tone }); };
    const todo = (txt) => { if (txt) p('todo', [{ text: t('dothis'), k: 1 }, ' ' + txt]); };
    const cname = (() => { const c = String((rd && rd.country) || co.country || '').toUpperCase(); try { return c ? new Intl.DisplayNames(['en'], { type: 'region' }).of(c) : ''; } catch (e) { return c; } })();
    p('label', t(P + 'label', { date: day(o.date || new Date().toISOString()) }));
    p('h1', co.name || t('title'));
    p('meta', [co.stage, co.sector && co.sector !== 'Other' ? co.sector : '', co.based_in].filter(Boolean).join(' · '));
    // How we read your deck
    const story = blurbText(r), ask = rd ? rd.ask_usd : co.ask_usd, stage = rd ? rd.stage_read || co.stage : co.stage;
    const sectors = rd && rd.sectors && rd.sectors.length ? rd.sectors.join(', ') : co.sector && co.sector !== 'Other' ? co.sector : '';
    if (story || stage) {
      p('h2', t('read.label'));
      if (story) p('p', story);
      p('s', [stage ? t(P + 'kv', { k: T.read && T.read.stage, v: stage }) : '', rd || cname ? t(P + 'kv', { k: T.read && T.read.country, v: cname || (T.read && T.read.not_in) }) : '',
        sectors ? t(P + 'kv', { k: T.read && T.read.sectors, v: sectors }) : '', t(P + 'kv', { k: T.read && T.read.ask, v: ask ? usd(ask) : T.read && T.read.not_in })].filter(Boolean).join(' · '));
      if (rd) p('s', t('read.note'));
    }
    // The verdict and the score
    const reds = r.reds || [], yel = r.yellows || [], good = r.good || [], kind = r.next && r.next.kind;
    p('h2', kind === 'pitch' ? t('next.pitch') : kind === 'not_vc' ? t('next.not_vc') : verdictOf(r, T));
    p('p', [deck != null ? t(P + 'score', { n: scoreText(r) }) + ' ' : '', [reds.length ? t('next.reds', { n: reds.length }) : '', yel.length ? t('next.polish', { n: yel.length }) : '', good.length ? t('next.strengths', { n: good.length }) : ''].filter(Boolean).join(', ') + '.']);
    if (kind === 'not_vc') p('p', t('next.not_vc_line'));
    // What's exceptional
    const special = r.special || [], lead = r.lead;
    if (special.length || lead) {
      p('h2', t('exceptional.h'), 'g');
      list(false, special.map((sp) => [{ k: 'p', runs: [{ text: sp.what, b: 1 }, ' ', meta(['12/10', sp.kind, sp.where ? where(sp.where) : ''])] }, sp.why ? { k: 's', runs: [sp.why] } : null].filter(Boolean)));
      if (lead) { p('p', [{ text: t(P + 'lead'), k: 1, tone: 'g' }, ' ', meta(['10/10', lead.where ? where(lead.where) : ''])]); p('p', lead.text + (placeOf(lead.where).n && placeOf(lead.where).n !== 1 ? ' ' + t('exceptional.move') : '')); }
    }
    // The deck feedback as a to-do
    const item = (it) => [{ k: 'p', runs: [{ text: it.what, b: 1 }, ' ', meta([it.score != null ? it.score + '/10' : '', it.by ? (it.by === 'proof' ? t('deck.earn') : t('deck.rewrite')) : '', where(it.where)])] },
      it.fix ? { k: 'p', runs: [t(P + 'fix') + ' ' + it.fix] } : null, it.why ? { k: 's', runs: [t(P + 'why') + ' ' + it.why] } : null].filter(Boolean);
    if (reds.length) { p('h2', t(P + 'fix_h'), 'r'); list(true, reds.map(item)); }
    if (yel.length) { p('h2', t(P + 'polish_h'), 'a'); list(true, yel.map(item)); }
    if (good.length) { p('h2', t(P + 'keep_h'), 'g'); list(false, good.map((g) => [{ k: 'p', runs: [{ text: g.what, b: 1 }, ' ', meta([g.score != null ? g.score + '/10' : '', where(g.where)])] }, g.why ? { k: 's', runs: [g.why] } : null].filter(Boolean))); }
    // Competitors
    if (x) {
      const comp = x.competitors || [];
      p('h2', t('comp.h'));
      if (comp.length) comp.forEach((c) => {
        const has = [c.raised ? `${c.raised.text} (${t('comp.raised')}${c.raised.date ? ' · ' + day(c.raised.date) : ''})` : '', ...(c.facts || []).map((f) => f.v + (f.n ? ` (${f.n})` : '')), ...(c.strong || []).map((g) => g.what)].filter(Boolean);
        const news = (c.news || []).map((g) => g.what), backers = c.backers && c.backers.list ? c.backers.list.map((b) => b.name) : [];
        B.push({ k: 'keep', blocks: [{ k: 'h3', runs: [c.name] }, c.what ? { k: 'p', runs: [c.what] } : null,
          has.length ? { k: 's', runs: [t(P + 'has') + ' ' + has.join('; ')] } : null, news.length ? { k: 's', runs: [t(P + 'news') + ' ' + news.join('; ')] } : null,
          backers.length ? { k: 's', runs: [t(P + 'backed') + ' ' + backers.join(', ')] } : null,
          c.move || c.you ? { k: 'p', runs: [t(P + 'answer') + ' ', { text: c.move || c.you, b: 1 }] } : null].filter(Boolean) });
      });
      else p('p', t('comp.none') + ' ' + t('comp.none_line'));
      todo((x.todo && x.todo.competitors) || (comp.length ? '' : T.comp && T.comp.none_todo));
    }
    // Who tried this before (round 4: right after competitors, as on the page)
    if (x) {
      const tried = x.tried || [];
      p('h2', t('tried.h'));
      if (tried.length) {
        tried.forEach((tt) => B.push({ k: 'keep', blocks: [{ k: 'h3', runs: [tt.name, ' ', meta([tt.outcome, tt.years])] }, tt.happened ? { k: 'p', runs: [tt.happened] } : null,
          { k: 's', runs: [tt.src ? link(tt.src, (T.tried && T.tried.read) || '') : '', ...(tt.founders || []).map((f) => link('https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(f + ' ' + tt.name), fill((T.tried && T.tried.linkedin) || '{name}', { name: f })))]
            .filter(Boolean).reduce((acc, run, i) => (i ? acc.concat([' · ', run]) : [run]), []) }].filter(Boolean) }));
        p('h3', t('tried.ask_h'));
        list(true, ((T.tried && T.tried.q) || []).map((q) => [{ k: 'p', runs: [q] }]));
      } else p('p', t('tried.none') + ' ' + t('tried.none_line'));
      todo(x.todo && x.todo.tried);
    }
    // Firms that fit: every firm the page shows, with the reasoning, then the skip list
    const groupsOn = deck == null || deck >= GROUPS_AT;
    const firms = (x || r.v === 3 ? r.firms || [] : (r.firms || []).slice(0, 2)).map((f) => f).filter((f) => f.tier !== 'held');
    if (groupsOn) firms.splice(0, firms.length, ...withGroups(firms));
    const tipOf = new Map(((x && x.investors) || []).map((f) => [f.slug, f]));
    if (firms.length) {
      let n = 0;
      p('h2', t('firms.h'));
      firms.forEach((f) => {
        const tip = tipOf.get(f.slug) || {}, two = f.n24_stage != null && f.n24 != null, light = { feedback: 1, long: 1 }[f.tier], full = groupsOn && !light;
        const label = f.tier && f.tier !== 'aim' && T.firms && T.firms.groups && T.firms.groups[f.tier] ? String(T.firms.groups[f.tier]).toLowerCase() : '';
        const facts = [Number(two ? f.n24_fit : f.fit) ? t('firms.fit_n', { n: two ? f.n24_fit : f.fit, stage: stageW }) + ' (' + (two ? t('firms.in2y') : t('firms.in12m')) + ')' : '',
          two ? t('firms.deals', { n: f.n24 }) + (f.last_deal ? ' (' + t('firms.last', { date: day(f.last_deal) }) + ')' : '') : f.n12 != null ? t('firms.deals12', { n: f.n12 }) : '',
          two && Number(f.n24) ? t('firms.of_stage', { a: f.n24_stage, n: f.n24, stage: stageW }) : f.stage_pct != null ? t('firms.stage_pct', { n: f.stage_pct }) : '',
          ...(f.reasons || []).filter((q) => ['model', 'region', 'feedback'].includes(q.k)).map((q) => q.text)].filter(Boolean);
        const way = [...(tip.badges || []).map((b) => b.v + (b.n ? ` (${b.n})` : '')), f.rounds && f.rounds.n >= 5 ? t('firms.rounds', { lo: usd(f.rounds.lo), hi: usd(f.rounds.hi) }) : ''].filter(Boolean);
        const apply = ready && !light ? safeUrl(f.apply) || safeUrl(tip.apply) : '';   // Pitch: from 8, as on the page
        B.push({ k: 'keep', blocks: [{ k: 'h3', runs: [(light ? '' : ++n + '. ') + f.name + (label ? ' · ' + label : ''), ' ', meta([[f.city, f.country].filter(Boolean).join(', ')])] },
          (f.marks || []).length ? { k: 's', runs: [f.marks.join(', ')] } : null,
          ...(tip.wants && tip.wants.length ? tip.wants : f.wants && f.wants.length ? f.wants : f.summary && f.summary.text ? [{ text: f.summary.text, who: f.summary.who, year: f.summary.year }] : []).flatMap((w) => [
            { k: 's', runs: [t(P + 'want') + ' ' + wantText(w), whoOf(w, f) || w.year ? ' ' : '', whoOf(w, f) || w.year ? meta([whoOf(w, f), w.year]) : ''] },
            w.have ? { k: 's', runs: [t(P + 'have') + ' ', { text: w.have, b: 1 }] } : null]).filter(Boolean),
          facts.length ? { k: 's', runs: [t(P + 'suggest') + ' ' + facts.join('; ')] } : null, way.length ? { k: 's', runs: [t(P + 'way') + ' ' + way.join('; ')] } : null,
          apply ? { k: 's', runs: [t(P + 'apply') + ' ', { text: apply, link: apply }] } : null,
          full && f.say && f.tier !== 'long' ? { k: 'p', runs: [t(P + 'say') + ' ', { text: f.say, b: 1 }] } : null].filter(Boolean) });
      });
      const skip = new Map();
      ((x && x.skip) || []).forEach((f) => skip.set(f.slug || f.name, { name: f.name, backed: [...(f.backed || [])] }));
      (r.firms || []).filter((f) => f.tier === 'held').forEach((f) => { const e = skip.get(f.slug) || { name: f.name, backed: [] }; (f.holds || []).forEach((c) => { if (!e.backed.includes(c)) e.backed.push(c); }); skip.set(f.slug, e); });
      if (skip.size) B.push({ k: 'keep', blocks: [{ k: 'h3', runs: [t('firms.skip_h')], tone: 'r' }, { k: 's', runs: [Array.from(skip.values()).map((f) => f.name + (f.backed.length ? ' (' + f.backed.join(', ') + ')' : '')).join('; ') + '.'] }] });
    }
    // Your ask
    const rr = x && x.rounds;
    if (rr) {
      const what = [sectorWord(rr.sector), String(rr.stage || '').toLowerCase()].filter(Boolean).join(' ');
      p('h2', t('ask.title'));
      if (rr.ask) { if (rr.line) p('p', { text: rr.line, b: 1 }); } else p('p', { text: t('ask.none'), b: 1 });
      p('p', (rr.n ? t('ask.count', { n: Number(rr.n).toLocaleString('en-US'), what, when: t(Number(rr.months) === 60 ? 'ask.when_60' : 'ask.when_24') }) + ' ' : '') + t('ask.aria', { p25: usd(rr.p25), p50: usd(rr.p50), p75: usd(rr.p75), p90: usd(rr.p90) }));
      if (rr.peers && rr.ask) {
        p('s', t('ask.peers_h', { ask: usd(rr.ask) }) + ': ' + [t('ask.peers_uni', { n: rr.peers.uni }), t('ask.peers_co', { n: rr.peers.co }), t('ask.peers_built', { n: rr.peers.built })].join('; ') + '.');
        if (rr.peers.line) p('p', [{ text: t('ask.todo'), k: 1 }, ' ' + rr.peers.line]);
      }
    }
    // The firms' Do this next ends Part 3, after the ask (round 4)
    if (x && firms.length) todo(!ready ? T.firms && (almost(r) ? T.firms.polish_first : T.firms.fix_first) : x.todo && x.todo.firms);
    // Report only: one closing line about the full research. No blurred blocks.
    if (!x) {
      p('h2', t(P + 'research_h'));
      p('p', t(P + 'research_line'));
    }
    // The note
    const cl = T.closing || {};
    p('h2', t(P + 'note_h'));
    p('p', cl.note || ''); p('s', cl.sign || ''); p('p', t(P + 'feedback'));
    return { title: t(P + 'file', { name: co.name || '' }), blocks: B };
  }

  // The file name: regretamin-<company>-<date>.pdf, lower case, letters, digits and hyphens only (PM, 29 Nov).
  function pdfName(r, date) {
    const slug = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    const d = new Date(date || Date.now()); const iso = isNaN(d) ? '' : d.toISOString().slice(0, 10);
    return ['regretamin', slug((r.company || {}).name) || 'report', iso].filter(Boolean).join('-') + '.pdf';
  }

  // The HTML view of the PDF (previews: &pdf=show).
  function renderPdf(r, o) {
    const { title, blocks } = pdfBlocks(r, o);
    const run = (x2) => { if (typeof x2 === 'string') return esc(x2); const tx = x2.k ? esc(x2.text).toUpperCase() : esc(x2.text);
      const cls = [x2.m ? 'm' : '', x2.k ? 'k' : '', x2.g ? 's' : '', x2.tone ? x2.tone : ''].filter(Boolean).join(' ');
      const inner = x2.b ? `<strong>${tx}</strong>` : tx; const span = cls ? `<span class="${cls}">${inner}</span>` : inner;
      return x2.link ? `<a href="${esc(x2.link)}">${span}</a>` : span; };
    const runs = (rs) => (rs || []).map(run).join('');
    const one = (b) => {
      if (b.k === 'list') return `<${b.ordered ? 'ol' : 'ul'}>${b.items.map((it) => `<li>${it.map(one).join('')}</li>`).join('')}</${b.ordered ? 'ol' : 'ul'}>`;
      if (b.k === 'keep') return `<div class="keep">${b.blocks.map(one).join('')}</div>`;
      const tag = { label: 'p class="m k"', h1: 'h1', meta: 'p class="m"', h2: 'h2', h3: 'h3', p: 'p', s: 'p class="s"', todo: 'p class="todo"' }[b.k] || 'p';
      const name = tag.split(' ')[0], cls = b.tone ? (tag.includes('class') ? tag.replace('class="', `class="${b.tone} `) : `${tag} class="${b.tone}"`) : tag;
      return `<${cls}>${runs(b.runs)}</${name}>`;
    };
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap"><style>${PDF_CSS}</style></head><body><main>${blocks.map(one).join('')}</main></body></html>`;
  }
  const PDF_CSS = '@page{size:letter;margin:0.75in}html,body{margin:0;background:#fff}body{color:#10201C;font-family:Geist,Inter,system-ui,sans-serif;font-size:11pt;line-height:1.5}'
    + 'main{max-width:7in;margin:0 auto}h1,h2,h3,p,ul,ol{margin:0}h1{font-size:24pt;line-height:1.1;font-weight:600;letter-spacing:-.02em;margin-top:6px}'
    + 'h2{font-size:15pt;line-height:1.25;font-weight:600;padding-top:18px;margin:22px 0 8px;border-top:1px solid #10201C;break-after:avoid}h2.g{border-top-color:#0A6B43}h2.r{border-top-color:#B42318}h2.a{border-top-color:#8A4B00}'
    + 'h3{font-size:11pt;line-height:1.4;font-weight:600;margin-top:12px;break-after:avoid}h3.r{color:#B42318}p{margin-top:4px}.keep{break-inside:avoid}'
    + '.m{font-family:"Geist Mono",ui-monospace,Menlo,monospace;font-size:9pt;letter-spacing:.04em;color:#5F6F6A;font-weight:400}.k{font-family:"Geist Mono",ui-monospace,Menlo,monospace;font-size:9pt;letter-spacing:.06em;text-transform:uppercase}'
    + '.g{color:#0A6B43}.s{font-size:10pt;line-height:1.5;color:#44544F}ol,ul{padding-left:20px;margin-top:6px}li{margin:6px 0;break-inside:avoid}.todo{margin-top:10px}a{color:#10201C}'
    + '@media screen{body{background:#EDF1EF}main{background:#fff;padding:0.75in;margin:24px auto;box-shadow:0 1px 4px rgba(0,0,0,.1)}}';

  // The .pdf file (Download PDF): a pdfmake document definition from the same blocks. US Letter, one column, real text,
  // Geist and Geist Mono embedded (subset by pdfmake); an item, a firm or a competitor is kept on one page, and a heading is
  // never left alone at the foot of a page. Links stay links.
  const INK = '#10201C', TONE = { g: '#0A6B43', r: '#B42318', a: '#8A4B00' };
  function pdfDoc(r, o) {
    o = o || {};
    const { title, blocks } = pdfBlocks(r, o);
    const font = o.font || 'Geist', mono = o.mono || 'GeistMono';
    const run = (x2) => {
      if (typeof x2 === 'string') return { text: x2 };
      const n = { text: x2.k ? String(x2.text).toUpperCase() : String(x2.text) };
      if (x2.b) n.bold = true;
      if (x2.m || x2.k) { n.font = mono; n.fontSize = 8.5; n.color = x2.tone ? TONE[x2.tone] : '#5F6F6A'; n.characterSpacing = x2.k ? 0.6 : 0.3; }
      if (x2.tone && !x2.m && !x2.k) n.color = TONE[x2.tone];
      if (x2.link) { n.link = x2.link; n.decoration = 'underline'; n.decorationColor = '#B9C6C1'; }
      return n;
    };
    const runs = (rs) => (rs || []).map(run);
    const rule = (tone) => ({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 468, y2: 0, lineWidth: 1, lineColor: TONE[tone] || INK }], margin: [0, 18, 0, 12] });
    const one = (b) => {
      switch (b.k) {
        case 'label': return { text: runs(b.runs).map((n) => ({ ...n, text: n.text.toUpperCase() })), font: mono, fontSize: 8.5, color: '#5F6F6A', characterSpacing: 0.6 };
        case 'h1': return { text: runs(b.runs), fontSize: 24, bold: true, margin: [0, 4, 0, 2] };
        case 'meta': return { text: runs(b.runs), font: mono, fontSize: 8.5, color: '#5F6F6A', characterSpacing: 0.3 };
        case 'h2': return { stack: [rule(b.tone), { text: runs(b.runs), fontSize: 15, bold: true, margin: [0, 0, 0, 6] }], headlineLevel: 1 };
        case 'h3': return { text: runs(b.runs), bold: true, color: b.tone ? TONE[b.tone] : INK, margin: [0, 10, 0, 2], headlineLevel: 2 };
        case 's': return { text: runs(b.runs), fontSize: 9.5, color: '#44544F', margin: [0, 2, 0, 0] };
        case 'todo': return { text: runs(b.runs), margin: [0, 10, 0, 0] };
        case 'keep': return { stack: b.blocks.map(one), unbreakable: true };
        case 'list': { const items = b.items.map((it) => ({ stack: it.map(one), unbreakable: true, margin: [0, 3, 0, 3] }));
          return b.ordered ? { ol: items, margin: [0, 4, 0, 0] } : { ul: items, margin: [0, 4, 0, 0] }; }
        default: return { text: runs(b.runs), margin: [0, 3, 0, 0] };
      }
    };
    return {
      pageSize: 'LETTER', pageMargins: [72, 72, 72, 72],
      info: { title, author: 'Regretamin', creator: 'regretamin.com' },
      defaultStyle: { font, fontSize: 10.5, lineHeight: 1.25, color: INK },
      content: blocks.map(one),
      // a heading never ends a page: if nothing of its section follows it on the page, it moves to the next one
      pageBreakBefore: (node, following) => (node.headlineLevel === 1 || node.headlineLevel === 2) && following.length === 0,
    };
  }

  const API = { render, blurbText, scoreText, askCountText, verdictOf, nextTextOf, renderPdf, pdfBlocks, pdfDoc, pdfName, stepsCard, slideMap, placeOf, groupsOf, GROUPS, READY, COST };
  root.RegretReport = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
