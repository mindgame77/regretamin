// What the new report page is given (POST /api/report-view): exactly the blocks of the page, in the page's own shape.
// A pure function of the saved report and the numbers the database added. It copies out only what a block shows, so anything a
// block does not show (the deck record, the firm groups the page hides, a draft, a heartbeat) cannot reach the page.
import { summaryOf } from '../_ready/score5.js';
import { advisorItem, advisorLabel } from '../_ready/special.js';
import { RAISE_FIRMS, EXCEPTIONAL, TOP_UNIVERSITIES, TRUST_READING, INVESTORS_PATH, LEAD_KIND, SCORE_AREAS, weightsFor, SUMMARY_MAX } from './view_rules.js';

const num = (x) => (x != null && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);
const text = (x, n) => String(x == null ? '' : x).trim().slice(0, n || 400);
const list = (x) => (Array.isArray(x) ? x : []);
// A web address for the page. The research stores a site as a bare domain ("vrbo.com"): that becomes https://vrbo.com instead of being
// dropped (founder, 4 Dec: no competitor showed its website). Anything that is neither an http(s) address nor a plain domain is left out.
export const https = (u) => {
  const s = String(u || '').trim();
  if (/^https?:\/\//i.test(s)) return s;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(\/[^\s<>"']*)?$/i.test(s) && !/^\d+(\.\d+)+$/.test(s) ? 'https://' + s : null;
};

// ---- What's exceptional ------------------------------------------------------------------------------------------------------
// A card the reading marked as a top university, or that names a university from the list.
// A list entry is a plain name, or { full: [...], short: [...] } (view_rules.js says when a short name counts). Names match as whole words.
const STUDY = /universit|college|degree|studied|graduat|alumn|ph\.?d|mba|b\.?sc|m\.?sc|dropout|dropped out|research(ed|er)? at|professor|lab\b/i;
const says = (t, name) => { const n = String(name || '').trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return !!n && new RegExp(`(^|[^a-z0-9])${n}([^a-z0-9]|$)`).test(t); };
export function isTopUniversity(it, listOfNames = TOP_UNIVERSITIES, trust = TRUST_READING) {
  const raw = `${it && it.what || ''} ${it && it.why || ''}`, t = raw.toLowerCase();
  const uni = /universit/i.test(String(it && it.kind || ''));
  const study = uni || STUDY.test(raw);
  for (const e of listOfNames || []) {
    if (!e) continue;
    if (typeof e === 'string') { if (says(t, e)) return true; continue; }
    if ((e.full || []).some((n) => says(t, n))) return true;
    if (study && (e.short || []).some((n) => says(t, n))) return true;
  }
  return !!trust && uni;
}
// What the reading found, in two places: `lead` (the ONE strongest thing, "lead with this": for example a founder who built and sold a
// company) and `special` (up to three more, each of a kind from the Secret sauce list). The reading never repeats the lead among the special
// ones, so the page must show both. Until 3 Dec the page showed only `special`, and the strongest thing of all was missing: on the first real
// report a founder's sold company was in `lead` and the page showed one card about a patent.
// Shown: 1, 2 or 4 cards, never 3, never more than 4. With three found, the first two. Always shown and never the one dropped (they go
// first): the lead, a company a founder built before, and a top university.
function asCard(s, extra) {
  const adv = advisorItem(s);
  return { ...s, ...(extra || {}), kind: adv ? 'Advisor' : s.kind, what: adv ? advisorLabel(s.what || s.text || '') : (s.what || s.text || ''), advisor: adv, top_university: adv ? false : s.top_university };
}
export function exceptionalOf(report, opt = {}) {
  const lead = report && report.lead && text(report.lead.text) ? [asCard({ kind: text(report.lead.kind, 60) || LEAD_KIND, what: report.lead.text, why: '', where: report.lead.where, lead: true })] : [];
  const all = lead.concat(list(report && report.special).filter((s) => s && text(s.what)).map((s) => asCard(s)));
  // What the research found on the web about the founders' earlier companies (research.founders_before, each with its source page).
  // A company a card already names: the finding is added under that card ("We found", with the amount when a page states one).
  // A company the deck did not mention: it gets a card of its own, kind "Earlier company".
  for (const f of list(report && report.research && report.research.founders_before)) {
    if (!f || !text(f.company) || !text(f.what) || !https(f.src)) continue;
    const more = { text: text(f.what, 220), amount: text(f.amount, 24) || null, src: https(f.src) };
    const on = all.find((c) => `${c.what || ''} ${c.text || ''}`.toLowerCase().includes(text(f.company).toLowerCase()));
    if (on) { if (!on.more) on.more = more; } else all.push({ kind: 'Earlier company', what: `${text(f.founder, 60)} built ${text(f.company, 60)}`, why: '', where: null, more, found: true });
  }
  const keep = (s) => !!s.lead || !!s.advisor || /^advisor$/i.test(String(s.kind || '')) || /^earlier company$/i.test(String(s.kind || '')) || isTopUniversity(s, opt.names, opt.trust);
  const pinned = all.filter(keep), rest = all.filter((s) => !pinned.includes(s));
  const ordered = pinned.concat(rest);
  const found = ordered.length;
  const show = found >= 4 ? 4 : found === 3 ? 2 : found;
  const cards = ordered.slice(0, Math.min(show, EXCEPTIONAL.max)).map((s) => ({
    kind: text(s.kind, 60), what: text(s.what, 240), why: text(s.why, 300), where: text(s.where, 60) || null, top_university: !s.advisor && isTopUniversity(s, opt.names, opt.trust), lead: !!s.lead, advisor: !!s.advisor, more: s.more || null }));
  return { found, cards, short: cards.length === 0 };   // one found shows one; none found: the founder's words (waiting)
}

// ---- Your raise: five firms --------------------------------------------------------------------------------------------------
// The rows are the My investors list itself (mi_list, best first, the same lights, signals and activity) and its "They want / You have"
// lines (mi_lines), so the page draws the same row as the live table. Only the five shown rows carry lines; only gold and green fit.
const FIT_LIGHTS = ['gold', 'green'];
// The five firms and the count are saved in the report the first time it opens (founder, 22 Dec 2026: a report shows the same firms every
// time), in result.job.firms = { rows: [{ slug, name }] (5 at most), avatars: [name] (4 at most), fit }. Null when missing or malformed.
export function savedFirms(job) {
  const f = job && typeof job === 'object' ? job.firms : null;
  if (!f || typeof f !== 'object' || !Array.isArray(f.rows) || !Number.isInteger(f.fit) || f.fit < 0) return null;
  const rows = f.rows.filter((x) => x && typeof x.slug === 'string' && x.slug).slice(0, RAISE_FIRMS).map((x) => ({ slug: text(x.slug, 120), name: text(x.name, 80) || x.slug }));
  return { rows, avatars: list(f.avatars).filter((x) => typeof x === 'string').slice(0, 4).map((x) => text(x, 80)), fit: f.fit };
}
// What to save for a report that has nothing saved yet: the first five gold and green firms of the list, the next four names and the count.
export function firmsToSave(miList) {
  if (!miList || !Array.isArray(miList.firms)) return null;
  const all = miList.firms.filter((f) => f && f.slug && FIT_LIGHTS.includes(f.light));
  return { rows: all.slice(0, RAISE_FIRMS).map((f) => ({ slug: text(f.slug, 120), name: text(f.name, 80) })), avatars: all.slice(RAISE_FIRMS, RAISE_FIRMS + 4).map((f) => text(f.name, 80)), fit: all.length };
}
export function raiseFirms(miList, miLines, fitN, saved) {
  if (saved) {
    // the saved firms in their saved order, whatever their light is now; a firm no longer listed keeps its saved name
    const by = new Map(list(miList && miList.firms).filter((f) => f && f.slug).map((f) => [f.slug, f]));
    miList = { firms: saved.rows.map((r) => by.get(r.slug) || { slug: r.slug, name: r.name, light: null }) };
  }
  const all = saved ? miList.firms : list(miList && miList.firms).filter((f) => f && f.slug && FIT_LIGHTS.includes(f.light));
  const byslug = new Map(list(miLines && miLines.firms).map((g) => [g && g.slug, list(g && g.lines)]));
  const rows = all.slice(0, RAISE_FIRMS).map((f) => {
    const lines = byslug.get(f.slug) || [];
    const hit = lines.filter((l) => l && Array.isArray(l.have) && l.have.length), top = (hit.length ? hit : lines).slice(0, 1).concat(hit.slice(1, 4));
    return { slug: text(f.slug, 120), name: text(f.name, 80), city: text(f.city, 60) || null, state: text(f.state, 20) || null, country: text(f.country, 3) || null, light: f.light,
      activity: text(f.activity, 40) || null, signals: list(f.signals).map((x) => text(x, 12)).slice(0, 8),
      deals_now: num(f.deals_now), deals_prev: num(f.deals_prev), led_now: num(f.led_now),
      lines: top.filter(Boolean).map((l) => ({ quote: text(l.quote, 240) || null, summary: text(l.summary, 240), type: text(l.type, 40) || null, src: https(l.src),
        have: list(l.have).map((h) => text(h, 200)).filter(Boolean).slice(0, 3) })) };
  });
  if (saved) return { rows, avatars: saved.avatars, fit: saved.fit };
  const rest = all.slice(RAISE_FIRMS, RAISE_FIRMS + 4).map((f) => text(f.name, 80));
  return { rows, avatars: rest, fit: miList ? all.length : num(fitN) };
}

// ---- The deck window: one long line of feedback, every slide in order --------------------------------------------------------
export function deckOf(report) {
  const place = (w) => { const s = String(w || '').trim(); if (/^(not in the deck|missing)$/i.test(s)) return 'missing';
    const n = (s.match(/\d+/g) || []).map(Number).filter((x) => x > 0 && x < 500); return n.length === 1 && !/…|\.\.\./.test(s) ? 's' + n[0] : 'whole'; };
  const tiles = new Map(); const tile = (key) => { if (!tiles.has(key)) tiles.set(key, { key, n: /^s\d+$/.test(key) ? Number(key.slice(1)) : null, red: [], amber: [], good: [] }); return tiles.get(key); };
  const put = (items, kind) => list(items).forEach((it) => { if (!it) return; tile(place(it.where))[kind].push({ what: text(it.what, 240), fix: text(it.fix, 300) || null, why: text(it.why, 300) || null, score: num(it.score), where: text(it.where, 60) || null }); });
  put(report.reds, 'red'); put(report.yellows, 'amber'); put(report.good, 'good');
  const top = Math.max(num(report.company && report.company.slides) || 0, ...Array.from(tiles.values()).map((t) => t.n || 0));
  const out = [];
  out.push(tile('whole'));                                   // "Whole deck" is always the first tile
  for (let i = 1; i <= top; i++) out.push(tile('s' + i));
  if (tiles.has('missing')) out.push(tiles.get('missing'));
  return { slides: num(report.company && report.company.slides) || null, tiles: out };
}

// Investors named for a competitor or for a company that tried before: at most 5 (founder, 3 Dec). A name is given as text or as
// { name, slug }. An investor we hold opens its page: the slug comes with the row (our own data) or from the names the database matched
// (report_firm_slugs: lower-case name -> slug, listed firms only, one firm per name). A name we do not hold stays plain text.
export const BACKERS_MAX = 5;
const nameOf = (b) => text(typeof b === 'string' ? b : b && b.name, 80);
function backersOf(items, slugs) {
  const seen = new Set(), out = [];
  for (const b of list(items)) {
    const name = nameOf(b), key = (name || '').toLowerCase(); if (!name || seen.has(key)) continue; seen.add(key);
    const slug = text(b && typeof b === 'object' ? b.slug : null, 80) || text(slugs && slugs[key], 80) || null;
    out.push({ name, slug: slug && /^[a-z0-9][a-z0-9-]*$/.test(slug) ? slug : null });
    if (out.length === BACKERS_MAX) break;
  }
  return out;
}
// The investor names of a report that have no page yet, for the lookup (report-view.js asks the database once).
export function backerNames(report) {
  const rs = (report && report.research) || {}, out = new Set();
  for (const c of list(rs.competitors)) for (const b of list(c && c.backers && c.backers.list).slice(0, BACKERS_MAX)) if (!(b && b.slug)) { const n = nameOf(b); if (n) out.add(n); }
  for (const t of list(rs.tried)) for (const b of list(t && t.backers).slice(0, BACKERS_MAX)) { const n = nameOf(b); if (n) out.add(n); }
  return [...out].slice(0, 60);
}
// What this deck's own founders have, of the three things the "founders who raised" cards count (founder, 3 Dec: a green check when they
// have it). Only from what the reading or the founder lookup found: a special thing or the strongest thing of that kind, a top university,
// a company the lookup found. True or null (not known); never a guess, never "they lack it".
export function founderHas(report) {
  const r = report || {};
  const cards = list(r.special).concat(r.lead && r.lead.kind ? [r.lead] : []).filter((x) => !advisorItem(x));
  const kinds = new Set(cards.map((x) => String(x && x.kind || '').toLowerCase()));
  const before = list(r.research && r.research.founders_before).length > 0;
  return { uni: kinds.has('university') || null, co: kinds.has('past employer') || null, built: kinds.has('earlier company') || before || null };
}
// Schooling and past jobs under each founder's name (education and past_employer facts, each with its source). 6 Dec 2026.
export function foundersOf(report) {
  const rows = list(report && report.research && report.research.founder_facts)
    .filter((f) => f && (f.kind === 'education' || f.kind === 'past_employer') && text(f.founder) && text(f.name || f.what) && https(f.src));
  const order = [], by = new Map();
  for (const f of rows) {
    const name = text(f.founder, 60);
    if (!by.has(name)) { by.set(name, []); order.push(name); }
    const raw = text(f.name || f.what, 40);
    const label = f.kind === 'past_employer' ? (/^ex[-\s]/i.test(raw) ? raw.replace(/^ex\s+/i, 'ex-') : 'ex-' + raw) : raw;
    const line = by.get(name);
    if (line.some((x) => x.text.toLowerCase() === label.toLowerCase())) continue;
    line.push({ text: label, src: https(f.src), kind: f.kind });
  }
  for (const line of by.values()) line.sort((a, b) => (a.kind === 'education' && b.kind !== 'education' ? -1 : a.kind !== 'education' && b.kind === 'education' ? 1 : 0));
  return order.map((name) => ({ name, line: by.get(name) })).filter((x) => x.line.length);
}
// ---- Competitors, who tried, the rest ----------------------------------------------------------------------------------------
export function competitorsOf(research, slugs) {
  // The research writes news and strong points as { what, src } (seen on the first real report, 3 Dec); older shapes stay readable.
  const str = (x) => (typeof x === 'string' ? x : x && (x.what || x.text || x.v || x.t) || '');
  // "They have" lines come with the page each was read from (the competitor's own source for its round, each strength's source): a link on the page
  // (founder's design of 26 Nov: every looked-up line is a link). `has` stays the plain text list; `hasSrc` is the same list, an https address or null.
  const hasOf = (c) => [[c.raised && c.raised.text ? c.raised.text : '', c.src], ...list(c.strong).map((s) => [str(s), s && s.src]), ...list(c.facts).map((f) => [f && f.v, f && f.src])]
    .map(([t, u]) => [text(t, 200), u ? https(u) : null]).filter(([t]) => t).slice(0, 4);
  return list(research && research.competitors).slice(0, 5).map((c) => ({
    name: text(c.name, 80), line: text(c.what, 240) || null, site: https(c.site), move: text(c.move, 200) || null,
    has: hasOf(c).map((x) => x[0]), hasSrc: hasOf(c).map((x) => x[1]),
    news: list(c.news).slice(0, 2).map((n) => ({ text: text(str(n), 220), src: https(n && n.src) })).filter((n) => n.text),
    backers: { ours: !!(c.backers && c.backers.ours), list: backersOf(c.backers && c.backers.list, slugs) } }));
}
// A company is drawn only when we know what happened to it (one of the three statuses) AND hold a source link. Never one without both.
const STATUSES = ['Acquired', 'Changed direction', 'Shut down'];
// A founder of a company that tried this before. The research gives names (plain strings); when it gives no address of its own, the link
// opens a LinkedIn search for that name and company, so the reader can find and ask them. It is a search, never a guessed profile address.
function founderOf(f, company) {
  const name = text(typeof f === 'string' ? f : f && f.name, 80);
  if (!name) return { name: '', url: null };
  const own = https(f && typeof f === 'object' ? f.url : null);
  return { name, url: own || 'https://www.linkedin.com/search/results/all/?keywords=' + encodeURIComponent((name + ' ' + (text(company, 80) || '')).trim()) };
}
function triedOf(research, slugs) {
  return list(research && research.tried).filter((t) => t && STATUSES.includes(t.status) && https(t.src) && text(t.name)).slice(0, 3).map((t) => ({
    name: text(t.name, 80), years: text(t.years, 30) || null, status: t.status,
    happened: text(t.happened, 300), src: https(t.src), founders: list(t.founders).slice(0, 3).map((f) => founderOf(f, t.name)).filter((f) => f.name),
    backers: backersOf(t.backers, slugs) }));   // blank when the research found none
}

// ---- The page --------------------------------------------------------------------------------------------------------------
export function buildView(id, report, numbers, phrase, firms, slugs) {
  const r = report || {}, co = r.company || {}, rs = r.research || {}, nb = numbers || {};
  const score = num(r.scores && r.scores.deck);
  const peers = nb.peers && num(nb.peers.known) >= 5 ? {
    rounds: num(nb.peers.rounds), months: num(nb.peers.months), known: num(nb.peers.known),
    uni: Math.round(100 * (num(nb.peers.uni) || 0) / nb.peers.known), co: Math.round(100 * (num(nb.peers.co) || 0) / nb.peers.known), built: Math.round(100 * (num(nb.peers.built) || 0) / nb.peers.known),
    unis: list(nb.peers.unis).slice(0, 3).map((x) => text(x, 80)), cos: list(nb.peers.cos).slice(0, 3).map((x) => text(x, 80)), mine: founderHas(r) } : null;
  // The ask chart's rounds come from the database for the deck's real stage, the same rounds as the founders block (report_view_numbers).
  const nr = nb.rounds, rounds = nr ? { n: num(nr.n), p25: num(nr.p25), p50: num(nr.p50), p75: num(nr.p75), p90: num(nr.p90),
    amounts: list(nr.amounts).map(num).filter((x) => x != null).slice(0, 400),
    points: list(nr.points).filter((p) => Array.isArray(p) && /^\d{4}-\d{2}-\d{2}/.test(String(p[0])) && num(p[1]) != null).map((p) => [String(p[0]).slice(0, 10), num(p[1])]).slice(0, 1000), months: num(nr.months) || 24,
    // quarterly averages for the ask chart's line: [first day of the quarter, rounds in it, average amount]
    quarters: list(nr.quarters).filter((q) => Array.isArray(q) && /^\d{4}-\d{2}-\d{2}/.test(String(q[0])) && num(q[1]) != null && num(q[2]) != null).map((q) => [String(q[0]).slice(0, 10), num(q[1]), num(q[2])]).slice(0, 24),
    ask: num(co.ask_usd), stage: text(nb.stage, 20), sector: text(nb.sector || co.sector, 60) || null } : null;
  const ask = num(co.ask_usd);
  // The five area scores (saved as scores.areas: { team, idea, moat, competition, traction }, each 0 to 10 with one decimal, like the total; founder, 4 Dec), the weights used for this
  // deck's stage (saved as scores.weights; the "How we score" card shows the ones really used) and the summary (saved as summary: one
  // short paragraph; a list of sentences is joined). A report made before these existed has none: no strip, and the old line stays.
  // An area the deck says nothing about has no number and shows a dash; it is never a zero.
  const ar = r.scores && r.scores.areas && typeof r.scores.areas === 'object' ? r.scores.areas : null;
  const wt = r.scores && r.scores.weights && typeof r.scores.weights === 'object' ? r.scores.weights : {};
  const wDef = weightsFor(co.stage);
  const areas0 = ar ? SCORE_AREAS.map((a) => { const n = ar[a.id] == null || ar[a.id] === '' ? NaN : Number(ar[a.id]), w = Number(wt[a.id]);
    return { id: a.id, weight: w > 0 && w <= 10 ? w : wDef[a.id], score: n >= 0 && n <= 10 ? Math.round(n * 10) / 10 : null }; }) : null;
  const areas = areas0 && areas0.some((a) => a.score != null) ? areas0 : null;
  // The summary: a saved one wins; otherwise it is put together here from the report's two saved pieces (which founder-and-traction
  // case, and the biggest fix) and the usual round for this niche and stage from the database, so the raise line is never a made-up number.
  const summary = text(Array.isArray(r.summary) ? r.summary.filter((x) => typeof x === 'string').join(' ') : r.summary, SUMMARY_MAX)
    || summaryOf(r.summary_parts, co.ask_usd, nb.rounds, SUMMARY_MAX) || null;
  return {
    v: 1, id,
    result: { areas, summary, score, phrase: phrase ? { text: text(phrase.text, 120), pic: phrase.pic || null } : null, topline: num(nb.topline), fit: firms && firms.saved ? firms.saved.fit : num(nb.fit), red: list(r.reds).length, stage: text(nb.stage, 20) || null, sector: text(nb.sector || co.sector, 60) || null },
    exceptional: exceptionalOf(r),
    founders: foundersOf(r),
    facts: { stage: text(rs.stage || co.stage, 30) || null, stage_note: text(co.stage_note, 60) || null, country: text((r.read && r.read.country) || co.country, 60) || null,
      sectors: (list(co.sectors).length ? list(co.sectors) : [co.sector]).filter(Boolean).slice(0, 3).map((x) => text(x, 40)), ask, ask_in_deck: ask != null },
    raise: { firms: raiseFirms(firms && firms.list, firms && firms.lines, nb.fit, firms && firms.saved), investors_path: INVESTORS_PATH, rounds, peers },
    deck: deckOf(r),
    competitors: competitorsOf(rs, slugs),
    tried: triedOf(rs, slugs),
    company: text(co.name, 80) || null,
  };
}
