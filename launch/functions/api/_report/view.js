// What the new report page is given (POST /api/report-view): exactly the blocks of the page, in the page's own shape.
// A pure function of the saved report and the numbers the database added. It copies out only what a block shows, so anything a
// block does not show (the deck record, the firm groups the page hides, a draft, a heartbeat) cannot reach the page.
import { RAISE_FIRMS, EXCEPTIONAL, TOP_UNIVERSITIES, TRUST_READING, INVESTORS_PATH } from './view_rules.js';

const num = (x) => (x != null && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);
const text = (x, n) => String(x == null ? '' : x).trim().slice(0, n || 400);
const list = (x) => (Array.isArray(x) ? x : []);
const https = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : null);

// ---- What's exceptional ------------------------------------------------------------------------------------------------------
// A card the reading marked as a top university, or that names a university from the list.
export function isTopUniversity(it, listOfNames = TOP_UNIVERSITIES, trust = TRUST_READING) {
  const t = `${it && it.what || ''} ${it && it.why || ''}`.toLowerCase();
  if (listOfNames.some((n) => n && t.includes(String(n).toLowerCase()))) return true;
  return !!trust && /universit/i.test(String(it && it.kind || ''));
}
// Two or four cards, never three, never more than four. With three found, the strongest two. A top university is always shown:
// it goes first and is never the one dropped. One found shows one. None found: `short`, and the founder's words for it (not here).
// Reports hold no score per card today (every card reads 12/10 on the old page), so "strongest" is the order the reading gave.
export function exceptionalOf(report, opt = {}) {
  const all = list(report && report.special).filter((s) => s && text(s.what));
  const pinned = all.filter((s) => isTopUniversity(s, opt.names, opt.trust)), rest = all.filter((s) => !pinned.includes(s));
  const ordered = pinned.concat(rest);
  const found = ordered.length;
  const show = found >= 4 ? 4 : found === 3 ? 2 : found;
  const cards = ordered.slice(0, Math.min(show, EXCEPTIONAL.max)).map((s) => ({
    kind: text(s.kind, 60), what: text(s.what, 240), why: text(s.why, 300), where: text(s.where, 60) || null, top_university: pinned.includes(s) }));
  return { found, cards, short: cards.length === 0 };   // one found shows one; none found: the founder's words (waiting)
}

// ---- Your raise: five firms --------------------------------------------------------------------------------------------------
export function raiseFirms(report, research, fitN) {
  const tip = new Map(list(research && research.investors).map((t) => [t && t.slug, t]));
  const firms = list(report && report.firms).filter((f) => f && f.slug && f.tier !== 'held' && f.tier !== 'feedback' && f.tier !== 'long');
  const rows = firms.slice(0, RAISE_FIRMS).map((f) => {
    const t = tip.get(f.slug) || {}, wants = list(t.wants);
    return { slug: f.slug, name: text(f.name, 80), city: text(f.city, 60) || null, country: text(f.country, 3) || null, tier: text(f.tier, 20) || null,
      want: wants[0] ? { text: text(wants[0].text, 200), have: text(wants[0].have, 200) || null, src: https(wants[0].src) } : null,
      more_wants: Math.max(0, wants.length - 1),
      badges: list(t.badges).slice(0, 2).map((b) => ({ k: text(b.k, 12), v: text(b.v, 40) })),
      apply: https(t.apply) };
  });
  const rest = firms.slice(RAISE_FIRMS, RAISE_FIRMS + 4).map((f) => text(f.name, 80));
  return { rows, avatars: rest, fit: num(fitN) };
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
  if (tiles.has('whole')) out.push(tiles.get('whole'));
  for (let i = 1; i <= top; i++) out.push(tile('s' + i));
  if (tiles.has('missing')) out.push(tiles.get('missing'));
  return { slides: num(report.company && report.company.slides) || null, tiles: out };
}

// ---- Competitors, who tried, the rest ----------------------------------------------------------------------------------------
function competitorsOf(research) {
  const str = (x) => (typeof x === 'string' ? x : x && (x.text || x.v || x.t) || '');
  return list(research && research.competitors).slice(0, 5).map((c) => ({
    name: text(c.name, 80), line: text(c.what, 240) || null, site: https(c.site), move: text(c.move, 200) || null,
    has: [c.raised && c.raised.text ? c.raised.text : '', ...list(c.strong).map(str), ...list(c.facts).map((f) => f && f.v)].map((x) => text(x, 200)).filter(Boolean).slice(0, 4),
    news: list(c.news).slice(0, 2).map((n) => ({ text: text(str(n), 220), src: https(n && n.src) })).filter((n) => n.text),
    backers: { ours: !!(c.backers && c.backers.ours), list: list(c.backers && c.backers.list).slice(0, 6).map((b) => ({ name: text(b && b.name, 80), slug: text(b && b.slug, 80) || null })).filter((b) => b.name) } }));
}
// A company is drawn only when we know what happened to it (one of the three statuses) AND hold a source link. Never one without both.
const STATUSES = ['Acquired', 'Changed direction', 'Shut down'];
function triedOf(research) {
  return list(research && research.tried).filter((t) => t && STATUSES.includes(t.status) && https(t.src) && text(t.name)).slice(0, 3).map((t) => ({
    name: text(t.name, 80), years: text(t.years, 30) || null, status: t.status,
    happened: text(t.happened, 300), src: https(t.src), founders: list(t.founders).slice(0, 3).map((f) => ({ name: text(f && f.name, 80), url: https(f && f.url) })) }));
}

// ---- The page --------------------------------------------------------------------------------------------------------------
export function buildView(id, report, numbers, phrase) {
  const r = report || {}, co = r.company || {}, rs = r.research || {}, nb = numbers || {};
  const score = num(r.scores && r.scores.deck);
  const peers = nb.peers && num(nb.peers.known) >= 5 ? {
    rounds: num(nb.peers.rounds), months: num(nb.peers.months), known: num(nb.peers.known),
    uni: Math.round(100 * (num(nb.peers.uni) || 0) / nb.peers.known), co: Math.round(100 * (num(nb.peers.co) || 0) / nb.peers.known), built: Math.round(100 * (num(nb.peers.built) || 0) / nb.peers.known),
    unis: list(nb.peers.unis).slice(0, 3).map((x) => text(x, 80)), cos: list(nb.peers.cos).slice(0, 3).map((x) => text(x, 80)) } : null;
  // The ask chart's rounds come from the database for the deck's real stage, the same rounds as the founders block (report_view_numbers).
  const nr = nb.rounds, rounds = nr ? { n: num(nr.n), p25: num(nr.p25), p50: num(nr.p50), p75: num(nr.p75), p90: num(nr.p90),
    amounts: list(nr.amounts).map(num).filter((x) => x != null).slice(0, 400), months: num(nr.months) || 24,
    ask: num(co.ask_usd), stage: text(nb.stage, 20), sector: text(nb.sector || co.sector, 60) || null } : null;
  const ask = num(co.ask_usd);
  return {
    v: 1, id,
    result: { score, phrase: phrase ? { text: text(phrase.text, 120), pic: phrase.pic || null } : null, topline: num(nb.topline), fit: num(nb.fit), red: list(r.reds).length, stage: text(nb.stage, 20) || null, sector: text(nb.sector || co.sector, 60) || null },
    exceptional: exceptionalOf(r),
    facts: { stage: text(rs.stage || co.stage, 30) || null, country: text((r.read && r.read.country) || co.country, 60) || null,
      sectors: (list(co.sectors).length ? list(co.sectors) : [co.sector]).filter(Boolean).slice(0, 3).map((x) => text(x, 40)), ask, ask_in_deck: ask != null },
    raise: { firms: raiseFirms(r, rs, nb.fit), investors_path: INVESTORS_PATH, rounds, peers },
    deck: deckOf(r),
    competitors: competitorsOf(rs),
    tried: triedOf(rs),
    company: text(co.name, 80) || null,
  };
}
