// The full research behind step 3 of "Am I ready to pitch?" (founder, 26 Nov 2026: "What's next? Full research.").
// Two sources, kept apart and labelled in the report:
//   - looked up: the model searches the web for competitors and for companies that tried the idea before;
//   - our data: who funded those competitors, what we know about their founders, which listed firms hold one, and the
//     range of rounds like the founder's (v2_ready_research).
// Rules that hold whatever the model says:
//   - a looked-up row is shown only with a source address that the search really returned (no invented sources);
//   - nothing here says the founder will or will not raise, and nothing tells them to drop the idea;
//   - every part ends with one thing to do next (founder, 26 Nov: "We're not providing information. We are empowering
//     people with the actionable map. So they know, okay, this is what's going on, this is what I should do next.").

const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

// Limits of one research (founder, 28 Nov 19:34: "lift the limits that hold the full research back"; quality before cost).
export const SEARCHES = 25;        // NOT sent to the bot any more (6 Dec 2026: no search cap). Only the closed legacy handler (api/research.js, answers 410) still reads it.
export const COMPETITORS = 10;     // the most competitors kept (was 5); only real ones, no padding. All of them exclude firms.
export const SHOWN = { min: 5, max: 7 };   // competitors listed on the page (founder, 28 Nov 21:36): the strongest 5 to 7, never padded
export const NAMED = 20;           // competitors the deck names, passed to the research (was 10)
export const MAX_TOKENS = 16000;   // the longest answer (was 8000)
export const TURNS = 10;           // NOT a limit on the bot (6 Dec 2026). Only the closed legacy handler (api/research.js) still reads it.

// What the model is told.
export function researchPrompt() {
  return `You research the market for an early-stage startup founder, using web search. You are careful and literal: you report only what a page from your search results states.

You get a complete written record of the startup's pitch deck (every slide, claim and number as the deck states them), what the report found, and sometimes a note from the founder. Read the record, search the web, then answer.

1. COMPETITORS: the top competitors, ${COMPETITORS} at most and only real ones (fewer is a correct answer; never pad): the companies a buyer would compare this startup with (same buyer, same problem). Prefer funded startups. Include a large incumbent only when it is what buyers use today. Check the competitors the deck names and include the real ones.
   Only companies that still operate: a company that has shut down is not a competitor. If a source says it shut down, put it under 2 (TRIED BEFORE) with that source, not here. A company that was bought and still operates under its own name or as a product (for example HomeAway, bought by Expedia) stays a competitor. When you cannot tell whether a company still operates, check its own site or a recent page before keeping it.
   For each: "name"; "website" (its domain, for example acme.com); "direct" (how directly it competes: 2 = the same buyer AND the same problem; 1 = the same buyer or the same problem, not both; 0 = adjacent, or an incumbent buyers use today); "what" (what it does, 16 words or fewer, neutral); "raised" (its latest round or total as the source reports it, for example "$12M Series A, 2025"; "" when no source reports it); "backers" (investor names exactly as the source lists them, 5 at most; [] when none are reported); "source" (the address of a page from your search results that states the funding or describes the company).
   Also "strengths": up to 3 things that make this competitor strong, as a page reports them: who its founders are and where they worked or studied, its customers or revenue, its technology, the weight of its backers. For each: "what" (16 words or fewer, only what the page reports) and "source" (the address of that page, from your search results). [] when you found none.
   Also "news": search the news of every competitor you keep. Give up to 2 things from the last 10 years (nothing older) that a founder should know about this competitor, each with its own page: it was acquired or bought a company, it shut down or cut staff, it raised a large round, it changed direction, it entered this market. For each: "what" (14 words or fewer, with the year, only what the page reports) and "source" (the address of that page, from your search results); an item without a source is dropped. [] when you found none. Never write a line about what the founder should do.
2. TRIED BEFORE: up to 4 companies that tried substantially the same idea earlier and then shut down, were sold, or moved away from it. Only when a source says so. Every company that shut down and that you found as a possible competitor goes here, with its source.
   For each: "name"; "years" (for example "2016 to 2020"); "outcome" (exactly one of: Shut down, Acquired, Changed direction); "what_happened" (one sentence, only what the source reports, no judgement; when it was acquired, say by whom); "founders" (names as the source gives them, 3 at most; [] when it names none); "source" (the address of the page that reports it).

Rules:
- Every row needs a "source" copied exactly from your search results. A row without one is thrown away.
- Never invent a company, a number, a person or an address. When you are not sure, leave the row out. Empty lists are a correct answer.
- Report facts about companies only. No opinions about people. No quotes.
- Never say the startup will or will not raise money. Never advise dropping the idea.
- There is no limit on searches, turns or time. You are not finished until you have searched for every competitor you keep (its funding, its strengths, its news), every founder and hired leader named on the team slide (their education, past employers and companies built), and who tried this idea before. A search that finds nothing is a finished search: leave the row empty, never pad a row to look covered.

When you have finished searching, answer with ONE JSON object and nothing else, in exactly this shape:
{"competitors":[{"name":"","website":"","direct":2,"what":"","raised":"","backers":[""],"strengths":[{"what":"","source":""}],"news":[{"what":"","source":""}],"source":""}],
"tried_before":[{"name":"","years":"","outcome":"","what_happened":"","founders":[""],"source":""}]}`;
}

// The question for one report: the deck's full record (written once by the main reading; 28 Nov 20:50), what the report found
// and the founder's note. Nothing is cut short. Reports made before the record existed send every fact the report holds instead.
export function researchAsk(report, note) {
  const r = report && typeof report === 'object' ? report : {};
  const co = r.company || {};
  const facts = (Array.isArray(r.facts) ? r.facts : []).map((f) => `- ${String((f && f.claim) || '').trim()}${f && f.where ? ' (' + f.where + ')' : ''}`).filter((t) => t.length > 3);
  const named = (Array.isArray(r.competitors_named) ? r.competitors_named : []).filter(Boolean).slice(0, NAMED);
  const special = (Array.isArray(r.special) ? r.special : []).map((x) => `- ${String(x.what || '').trim()}`);
  const record = typeof r.record === 'string' ? r.record.trim() : '';
  return [
    `Startup: ${clip(co.name, 60) || 'not named'}`,
    `What it does: ${co.story || co.one_line || 'not stated'}`,
    `Stage: ${co.stage || 'unknown'}. Field: ${(co.sectors && co.sectors.length ? co.sectors.join(', ') : co.sector) || 'unknown'}.${co.based_in ? ' Based in: ' + clip(co.based_in, 60) + '.' : ''}`,
    named.length ? `Competitors the deck names: ${named.join(', ')}` : 'The deck names no competitors.',
    record ? `The deck, as recorded slide by slide:\n${record}` : (facts.length || special.length ? `The founder's own facts (from the deck):\n${[...special, ...facts].join('\n')}` : ''),
    note ? `The founder's note:\n${String(note).slice(0, 8000)}` : '',
    'Search the web, then answer with the JSON object only.',
  ].filter(Boolean).join('\n\n');
}

// An address reduced to what identifies the page: host without www, path without a trailing slash, no query, no fragment.
export function normUrl(u) {
  try {
    const x = new URL(String(u).trim());
    if (!/^https?:$/.test(x.protocol)) return '';
    return x.hostname.toLowerCase().replace(/^www\./, '') + x.pathname.replace(/\/+$/, '');
  } catch (e) { return ''; }
}
export const hostOf = (u) => normUrl(u).split('/')[0];

// A website as the model wrote it ("https://www.acme.com/about", "acme.com") -> "acme.com".
export function domainOf(site) {
  const t = String(site || '').trim().toLowerCase();
  if (!t) return '';
  const h = hostOf(/^https?:\/\//.test(t) ? t : 'https://' + t);
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : '';
}

// Every page the search really returned, from the model's answer blocks: [{ url, title }].
export function pagesSeen(content) {
  const out = new Map();
  const add = (url, title) => { const k = normUrl(url); if (k && !out.has(k)) out.set(k, { url: String(url), title: String(title || '') }); };
  for (const b of Array.isArray(content) ? content : []) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r && r.type === 'web_search_result') add(r.url, r.title);
    if (b.type === 'text' && Array.isArray(b.citations)) for (const c of b.citations) if (c && c.url) add(c.url, c.title);
  }
  return out;
}

// The source a row may show: the address itself when the search returned that page; otherwise a returned page on the same
// site whose title names the company; otherwise nothing, and the row is dropped.
export function checkSource(src, name, seen) {
  const k = normUrl(src);
  if (!k) return '';
  if (seen.has(k)) return seen.get(k).url;
  const host = k.split('/')[0], nm = String(name || '').toLowerCase().trim();
  if (!nm) return '';
  for (const [key, page] of seen) if (key.split('/')[0] === host && page.title.toLowerCase().includes(nm)) return page.url;
  return '';
}

// The model's last words after its searches: the JSON object.
export function answerText(content) {
  const blocks = Array.isArray(content) ? content : [];
  let last = -1;
  blocks.forEach((b, i) => { if (b && b.type === 'web_search_tool_result') last = i; });
  return blocks.slice(last + 1).filter((b) => b && b.type === 'text').map((b) => b.text).join('');
}

const OUTCOMES = ['Shut down', 'Acquired', 'Changed direction'];

// News older than ten years is not shown (founder, 26 Nov: "no news from more than ... 10 years ... it just doesn't make sense").
// The year is read from the line itself; a line that names no year is kept.
export function tooOld(text, now = new Date()) {
  const years = (String(text || '').match(/\b(19|20)\d{2}\b/g) || []).map(Number);
  return years.length > 0 && Math.max(...years) < now.getUTCFullYear() - 10;
}

// A list of one-line facts, each with its own page: kept only when the search really returned that page.
function linked(list, name, seen, max) {
  return (Array.isArray(list) ? list : []).map((n) => { const u = n && n.what ? checkSource(n.source, name, seen) : ''; return u ? { what: clip(n.what, 120), src: u } : null; }).filter(Boolean).slice(0, max);
}

// The looked-up rows that survive the source check.
export function vetted(model, seen) {
  const m = model && typeof model === 'object' ? model : {};
  const names = new Set();
  const competitors = (Array.isArray(m.competitors) ? m.competitors : []).map((c) => {
    const name = clip(c && c.name, 60), src = name ? checkSource(c.source, name, seen) : '';
    if (!name || !src || names.has(name.toLowerCase())) return null;
    names.add(name.toLowerCase());
    const direct = [0, 1, 2].includes(Number(c.direct)) ? Number(c.direct) : 1;   // not given: counted as partly direct
    return { name, site: domainOf(c.website), direct, what: clip(c.what, 130), raised: clip(c.raised, 60),
      backers: (Array.isArray(c.backers) ? c.backers : []).map((b) => clip(b, 50)).filter(Boolean).slice(0, 5), src,
      strong: linked(c.strengths, name, seen, 3),
      // What a founder should know about this competitor (an acquisition, a shutdown, a large round), each with its own page.
      news: linked((Array.isArray(c.news) ? c.news : []).filter((n) => !tooOld(n && n.what)), name, seen, 2) };
  }).filter(Boolean).slice(0, COMPETITORS);   // founder, 26 Nov: 5 at most; 28 Nov 19:34: 10 at most
  const tried = (Array.isArray(m.tried_before) ? m.tried_before : []).map((t) => {
    const name = clip(t && t.name, 60), src = name ? checkSource(t.source, name, seen) : '';
    if (!name || !src || !t.what_happened) return null;
    return { name, years: clip(t.years, 24), outcome: OUTCOMES.find((o) => o.toLowerCase() === String(t.outcome || '').toLowerCase().trim()) || '', happened: clip(t.what_happened, 180),
      founders: (Array.isArray(t.founders) ? t.founders : []).map((f) => clip(f, 50)).filter(Boolean).slice(0, 3),
      backers: (Array.isArray(t.backers) ? t.backers : []).map((b) => clip(b, 50)).filter(Boolean).slice(0, 5), src };   // its investors, when a page names them (founder, 3 Dec)
  }).filter(Boolean).slice(0, 4);
  return { competitors, tried };
}

const usd = (n) => (n >= 1e9 ? '$' + (n / 1e9).toFixed(n % 1e9 ? 1 : 0) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(n % 1e6 ? 1 : 0).replace(/\.0$/, '') + 'M' : '$' + Math.round(n / 1e3) + 'K');

// Where the ask sits among rounds like it, in plain words. Facts only; never a forecast.
export function askLine(ask, r) {
  if (!r || !(r.n >= 5)) return '';
  if (!(ask > 0)) return 'Your deck names no ask, so we cannot place it.';
  const where = ask < r.p25 ? 'below most rounds like yours' : ask <= r.p50 ? 'at the low end of the usual range' : ask <= r.p75 ? 'at the high end of the usual range' : 'above most rounds like yours';
  return `Your ask is ${where}. Announced rounds lean large, so the true middle is lower than ${usd(r.p50)}.`;
}

// Tips about the firms the report tells the founder to pitch (founder, 26 Nov: "extra insights about some investors ... if we
// have a button to pitch, it's even better"). Our data only (v2_ready_firm_tips); a firm shows only what we hold about it.
// The firm badges the site already awards, by signal: [name, what it is for].
const SIGNAL = { top: ['The Magnificent 100', 'Top 100 firms'], lead: ['Shot Caller', 'Leads rounds'], up: ['Fast & Curious', 'Investing faster'],
  chain: ['Pathfinder', 'Top firms follow it'], spec: ['Laser Focus', 'One sector focus'], fund: ['Hot & Fresh', 'New fund raised'] };

// Each firm comes back as { slug, name, apply, badges: [{ k, v, n, url }] }: k names the icon, v is the big line, n the small one.
// signals: { slug: ['top', 'spec', ...] } as v2_firm_signals_for answers.
export function investorTips(firms, tips, sector, signals) {
  const by = new Map((Array.isArray(tips) ? tips : []).map((t) => [t && t.slug, t]));
  return (Array.isArray(firms) ? firms : []).map((f) => {
    const t = by.get(f.slug) || {}, badges = [];   // follower counts are not shown (founder, 26 Nov: "no one cares how many LinkedIn followers they have")
    const sig = (signals && Array.isArray(signals[f.slug]) ? signals[f.slug] : []).filter((x) => SIGNAL[x]);
    const deals = Number(t.deals) || 0, led = Number(t.led) || 0, share = deals ? led / deals : 0;
    const ledLine = deals >= 5 && led >= 1 ? `Led ${led} of its ${deals} deals in the last year` : '';   // only what we know: no recorded lead, no line
    for (const x of sig) badges.push({ k: x, v: SIGNAL[x][0], n: x === 'lead' && ledLine ? ledLine + '. Ask it to lead.' : SIGNAL[x][1] });
    if (ledLine && !sig.includes('lead')) badges.push({ k: 'lead', v: share >= 0.4 ? 'Often leads' : 'Sometimes leads', n: ledLine + (share >= 0.4 ? '. Ask it to lead.' : '') });
    if (t.cheque) badges.push({ k: 'chq', v: clip(t.cheque, 40), n: 'Cheque size' });
    const apply = /^https?:\/\//i.test(t.apply || '') ? t.apply : '';
    const wants = wantsOf(t.wants);
    return apply || badges.length || wants.length ? { slug: f.slug, name: f.name, apply, badges: badges.slice(0, 5), ...(wants.length ? { wants } : {}) } : null;
  }).filter(Boolean).slice(0, 6);
}

// What a firm looks for (round 4, claude/plans/firm-card-what-they-look-for.md): up to 4 statements we hold about it
// (v2_ready_firm_tips.wants), strongest first, each with who said it, the year and a source address (http(s) only).
export const WANTS_MAX = 4;
export function wantsOf(list) {
  return (Array.isArray(list) ? list : []).filter((w) => w && String(w.text || '').trim()).slice(0, WANTS_MAX).map((w) => ({
    id: w.id != null ? String(w.id) : null, text: clip(w.text, 200), quoted: !!w.quoted, who: clip(w.who || '', 60), title: clip(w.title || '', 60),
    year: Number(w.year) || null, src: /^https?:\/\//i.test(String(w.src || '')) ? String(w.src) : null }));
}

// "You have": one short line saying what in this founder's deck answers a firm's statement, or nothing (round 4). Written by
// the model from the deck's record. Never invented: the model must quote the words of the record it relies on, and a line
// whose quote is not in the record is dropped. No flattery, no "could be".
export function matchPrompt() {
  return [
    'You compare what venture firms say they look for with what one startup\'s pitch deck actually shows.',
    'You get the deck\'s record (what the deck says) and a list of statements, each with an id.',
    'For each statement, decide if the deck shows something that answers it. Only facts the deck states count: no guesses,',
    'no "could", no praise, nothing the deck does not say.',
    'If it does, write "have": one plain sentence of at most 14 words, addressed to the founder ("You ran ...", "Your product ..."),',
    'and "quote": the exact words from the record that show it (at most 25 words, copied character for character).',
    'If it does not, leave the statement out. Most statements will have no match; that is fine.',
    'Answer with JSON only: {"matches":[{"id":"...","have":"...","quote":"..."}]}',
  ].join('\n');
}
export function matchAsk(record, investors) {
  const items = [];
  for (const f of investors || []) for (const w of f.wants || []) if (w.id) items.push({ id: `${f.slug}:${w.id}`, firm: f.name, statement: w.text });
  return items.length ? `DECK RECORD:\n${String(record || '').slice(0, 60000)}\n\nSTATEMENTS:\n${JSON.stringify(items)}` : '';
}
const squash = (x) => String(x || '').toLowerCase().replace(/[\u2018\u2019\u201c\u201d"'`]/g, '').replace(/[^a-z0-9$%.]+/g, ' ').trim();
// Puts the model's lines on the statements; a line counts only when its quote is really in the record.
export function applyMatches(investors, answer, record) {
  const rec = squash(record), got = new Map();
  for (const m of (answer && Array.isArray(answer.matches) ? answer.matches : [])) {
    const have = clip(m && m.have, 120), q = squash(m && m.quote);
    if (!have || q.length < 8 || !rec.includes(q)) continue;
    got.set(String(m.id), have);
  }
  let n = 0;
  const out = (investors || []).map((f) => (f.wants ? { ...f, wants: f.wants.map((w) => { const h = got.get(`${f.slug}:${w.id}`); if (h) n++; return h ? { ...w, have: h } : w; }) } : f));
  return { investors: out, matched: n };
}

// What the founders who raised at least this much had (founder, 26 Nov: "someone raised the same, but they studied at Stanford,
// did this and that. So we should show that they had advantages over you ... if you are pricing yourself [high] you should prove
// it"). Facts from our founder data; shown only when we know the founders of five such rounds or more.
export function peersOf(p, ask, r) {
  const known = Number(p && p.known) || 0;
  if (!p || known < 5) return null;
  const pct = (n) => Math.round((100 * (Number(n) || 0)) / known);
  return { known, uni: pct(p.uni), co: pct(p.co), built: pct(p.built), unis: (Array.isArray(p.unis) ? p.unis : []).slice(0, 3), cos: (Array.isArray(p.cos) ? p.cos : []).slice(0, 3),
    line: ask > r.p50 ? 'An ask this high needs proof like theirs, or proof that replaces it: customers, revenue, a signed pilot.' : '' };
}

// The number the page puts on the red flags: 2 when the report opens with "What's good" (number 1; founder, 26 Nov: "one should be at
// what's good"), 1 when a report has nothing good to show.
export const redStep = (report) => (report && ((report.good || []).length || report.lead || (report.special || []).length) ? 2 : 1);

// A round as the source writes it ("$12M Series A, 2025", "raised $850K") -> dollars; 0 when no dollar amount is written.
export function moneyOf(text) {
  const m = String(text || '').match(/\$\s?(\d+(?:[.,]\d+)?)\s?(k|m|mm|b|bn|thousand|million|billion)?\b/i);
  if (!m) return 0;
  const n = parseFloat(m[1].replace(',', '.')), u = (m[2] || '').toLowerCase();
  return Math.round(n * (/^b/.test(u) ? 1e9 : /^m/.test(u) ? 1e6 : /^(k|t)/.test(u) ? 1e3 : 1));
}

// The competitors the page lists (founder, 28 Nov 21:36): the strongest, ordered by how directly they compete (same buyer and
// same problem first), then by funding. Every direct one is listed up to SHOWN.max; the others only fill up to SHOWN.min.
// Fewer real ones means fewer listed: no padding. The ones not listed still exclude firms and still name the competitor a
// firm holds ("Holds a competitor: ...").
export function strongest(list) {
  const all = (Array.isArray(list) ? list : []).map((c, i) => ({ c, i }))
    .sort((a, b) => (b.c.direct - a.c.direct) || ((b.c.funding || 0) - (a.c.funding || 0)) || (a.i - b.i)).map((x) => x.c);
  const direct = all.filter((c) => c.direct === 2).length;
  const n = Math.min(all.length, SHOWN.max, Math.max(SHOWN.min, direct));
  return { shown: all.slice(0, n), more: all.length - n };
}

// Looked-up rows + our data -> what step 3 of the report draws.
//   ours: the answer of v2_ready_research; tips: the answer of v2_ready_firm_tips for the report's firms.
export function buildResearch(rows, ours, report, meta, tips, signals, peers) {
  const o = ours && typeof ours === 'object' ? ours : {};
  const co = (report && report.company) || {};
  const held = new Map((Array.isArray(o.competitors) ? o.competitors : []).map((c) => [String(c.asked || '').toLowerCase(), c]));
  const all = rows.competitors.map((c) => {
    const h = held.get(c.name.toLowerCase());
    const mine = h && h.amount > 0 && h.currency === 'USD';
    const backers = h && Array.isArray(h.backers) && h.backers.length ? { ours: true, list: h.backers.slice(0, 6).map((b) => ({ name: b.name, slug: b.slug })) } : { ours: false, list: c.backers.map((b) => ({ name: b })) };
    // What we hold about the founders (our data), as badges: where they worked and studied, and what they built before.
    const facts = [];
    if (h && Array.isArray(h.worked_at) && h.worked_at.length) facts.push({ k: 'work', v: h.worked_at.slice(0, 3).join(', '), n: 'Founders worked at' });
    if (h && Array.isArray(h.studied_at) && h.studied_at.length) facts.push({ k: 'study', v: h.studied_at.slice(0, 3).join(', '), n: 'Founders studied at' });
    for (const e of (h && Array.isArray(h.built_before) ? h.built_before : []).slice(0, 2)) {
      const end = e.outcome === 'acquired' ? (e.acquirer ? `acquired by ${e.acquirer}` : 'acquired') : e.outcome === 'ipo' ? 'went public' : e.outcome === 'shut_down' ? 'shut down' : '';
      if (e.name) facts.push({ k: 'built', v: e.name, n: `A founder built it before${end ? ', ' + end : ''}` });
    }
    return { name: c.name, site: c.site, what: c.what, src: c.src, facts, strong: c.strong || [], news: c.news || [],
      raised: mine ? { ours: true, text: `${usd(Number(h.amount))} ${h.round && h.round !== 'Other' ? h.round : 'round'}`, date: h.date || null } : c.raised ? { ours: false, text: c.raised } : null,
      backers, direct: c.direct == null ? 1 : c.direct, funding: mine ? Number(h.amount) : moneyOf(c.raised) };
  });
  const { shown: competitors, more: competitorsMore } = strongest(all);
  const skip = (Array.isArray(o.skip) ? o.skip : []).map((s) => ({ slug: s.slug, name: s.name, backed: (Array.isArray(s.backed) ? s.backed : []).slice(0, 3) })).slice(0, 8);
  const stage = o.stage || co.stage || 'Seed';
  const r = o.rounds && Number(o.rounds.n) >= 5 ? { n: Number(o.rounds.n), p25: Number(o.rounds.p25), p50: Number(o.rounds.p50), p75: Number(o.rounds.p75), p90: Number(o.rounds.p90) } : null;
  // round 4: each round's amount, for the dot chart on "Your ask" (kept on the report; a report without them shows the scale)
  const amts = r && o.rounds && Array.isArray(o.rounds.amounts) ? o.rounds.amounts.map(Number).filter((v) => v > 0).sort((a, b) => a - b).slice(0, 400) : [];
  if (r && amts.length >= 5) r.amounts = amts;
  // the window the rounds come from (29 Nov 15:43): 24 months, or 60 when the last 24 hold fewer than 10; none said: 24
  if (r && Number(o.rounds.months) === 60) r.months = 60;
  const ask = Number(co.ask_usd) > 0 ? Number(co.ask_usd) : null;
  const investors = investorTips(report && report.firms, tips, co.sector, signals);
  const nf = Array.isArray(report && report.firms) ? report.firms.length : 0;
  const deck = report && report.scores ? report.scores.deck : null;
  const sc5 = report && report.scores && report.scores.rules === 5 ? report.scores : null, bar = sc5 ? 7 : 8;   // the five-part rules: ready at 7 with no red flag left
  const ready = sc5 && typeof sc5.ready === 'boolean' ? sc5.ready : deck == null || deck >= 8;   // the same line as READY_SCORE in rules.js: no "go now" while the deck is not ready
  // One thing to do per part (founder, 26 Nov: "make it useful for someone who's reading and actionable"). Fixed wording, by rule.
  const todo = {
    competitors: competitors.length ? 'Put these on your competition slide. Have your answer ready for each one.' : '',
    firms: !ready && nf ? ((report.reds || []).length ? `Fix the red flags in step ${redStep(report)} first. Then press Pitch.` : `Polish the yellow items to reach ${bar}. Then pitch.`) : investors.some((f) => f.apply) ? `Press Pitch on the first one today.${skip.length ? ' Leave out the firms that hold a competitor.' : ''}` : nf ? 'Write to the first one today, with the line under its name.' : skip.length ? 'Take the firms that hold a competitor off your target list.' : '',
    tried: rows.tried.length ? 'Message one of these founders this week. Ask the three questions.' : '',
    ask: r ? (ask ? 'Be ready to defend your number against these rounds.' : 'Add your ask to the deck: the amount and what it pays for.') : '',
  };
  // What is going on, one line per part.
  const n = competitors.length, k = skip.length, t = rows.tried.length;
  const now = {
    competitors: n ? `${n} compan${n === 1 ? 'y' : 'ies'} an investor will compare you with.` : '',
    firms: nf ? `${nf} firm${nf === 1 ? '' : 's'} that fit you: why we suggest each one, what to say, and how to get in.` : k ? `${k} firm${k === 1 ? '' : 's'} we list already hold${k === 1 ? 's' : ''} one of your competitors.` : '',
    tried: t ? `${t} compan${t === 1 ? 'y' : 'ies'} tried this before you.` : '',
  };
  return { v: 2, at: (meta && meta.at) || null, competitors, competitors_more: competitorsMore, investors, skip, tried: rows.tried, now, todo,
    rounds: r ? { ...r, ask, stage, sector: o.sector_known ? co.sector || null : null, line: askLine(ask, r), peers: r && ask ? peersOf(peers, ask, r) : null } : null,
    stage, sector: co.sector || null,
    searches: (meta && meta.searches) || 0, model: (meta && meta.model) || null, tokens_in: (meta && meta.tokens_in) || null, tokens_out: (meta && meta.tokens_out) || null,
    // prompt caching (28 Nov 20:50): tokens read from the cache and written to it, besides the uncached tokens_in
    tokens_cache_read: (meta && meta.tokens_cache_read) || 0, tokens_cache_write: (meta && meta.tokens_cache_write) || 0 };
}

// The research's turns so far, with a cache mark on the last plain text block (a copy: what is kept stays unmarked). Only text
// blocks are marked. The mark changes nothing the model sees; carried-on turns are billed at the cached rate (28 Nov 20:50).
export function markLastText(content, mark) {
  const out = (content || []).map((b) => ({ ...b }));
  for (let i = out.length - 1; i >= 0; i--) if (out[i].type === 'text') { out[i] = { ...out[i], cache_control: mark }; break; }
  return out;
}
