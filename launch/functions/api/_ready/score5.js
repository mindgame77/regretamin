// The deck score from five parts (founder, 4 Dec 2026). The rules are written in docs/deck-research/03_scoring.md ("Approved") and
// 04_feedback.md (the summary); this file is their arithmetic and nothing else. The model only reads the deck: it raises flags and
// strengths and reports signals with their evidence. Everything here is plain arithmetic, so the same reading gives the same score.
//
//   final = max(floor, min(base, cap))
//   base  = sum(part x weight) / sum(weights), over the parts that have a number
//   cap   = from the red flags left after the super-green flags cancelled some
//   floor = from exceptional signals (they lift the score even when red flags remain; the red flags are still shown)
//
// Where the rulebook leaves a number open, the choice made here is marked ASSUMED and listed in the pull request.
import { weightsFor, TOP_UNIVERSITIES } from '../_report/view_rules.js';

const one = (v) => Math.round(v * 10) / 10;
const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

// Which checklist area feeds which part. A merged part is the average of its two halves (03_scoring.md, "Parts scored"):
// Idea = Problem and idea + Market; Traction = Traction + How you will grow. Moat has no checklist area: it is the two checks below.
// Not scored as parts (their flags still show as feedback): Deck itself, Company basics, The round, Cap table and investors,
// Technology (it informs Moat through the checks), Investor fit.
export const PART_OF = {
  'Founders and team': ['team', 0], 'Location and US presence': ['team', 0],
  'Problem': ['idea', 0], 'Solution and product': ['idea', 0], 'Why now': ['idea', 0], 'Business model': ['idea', 0], 'Market': ['idea', 1],
  'Competition': ['competition', 0], 'Risks and honesty': ['competition', 0],
  'Traction': ['traction', 0], 'Virality and audience': ['traction', 0], 'Go-to-market': ['traction', 1],
};
export const PARTS = ['team', 'idea', 'moat', 'competition', 'traction'];

// ---- what the reading reports (the "signals" object), checked before any of it counts -----------------------------------------
// A signal counts only with its evidence in words. A top university must be on the one list (view_rules.js).
const says = (t, name) => { const n = String(name || '').trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return !!n && new RegExp(`(^|[^a-z0-9])${n}([^a-z0-9]|$)`).test(t); };
export const onUniversityList = (text) => { const t = String(text || '').toLowerCase(); return TOP_UNIVERSITIES.some((e) => [...(e.full || []), ...(e.short || [])].some((n) => says(t, n))); };
const FOUNDER_KINDS = ['exit', 'top_university', 'top_company', 'known_product', 'repeat_raise', 'niche'];
const MOAT_KINDS = ['technology', 'network effects', 'own data', 'switching costs', 'exclusive contracts', 'brand or community', 'regulation'];
export function signalsOf(raw) {
  const s = raw && typeof raw === 'object' ? raw : null;
  if (!s) return null;
  const seen = new Set();
  const founder = (Array.isArray(s.founder) ? s.founder : []).map((x) => {
    const kind = String(x && x.kind || '').toLowerCase().trim(), evidence = clip(x && x.evidence, 160);
    if (!FOUNDER_KINDS.includes(kind) || !evidence || seen.has(kind)) return null;
    if (kind === 'top_university' && !onUniversityList(evidence)) return null;   // the list decides, not the reading's opinion
    seen.add(kind);
    return { kind, evidence, where: clip(x && x.where, 24) };
  }).filter(Boolean);
  const t = s.traction && typeof s.traction === 'object' ? s.traction : {};
  const level = ['strong', 'super'].includes(String(t.level || '').toLowerCase()) && clip(t.evidence, 160) ? String(t.level).toLowerCase() : 'none';
  const users = Number(t.registered_users) > 0 ? Math.round(Number(t.registered_users)) : null;
  const m = s.moat && typeof s.moat === 'object' ? s.moat : {};
  const kinds = [...new Set((Array.isArray(m.kinds) ? m.kinds : []).map((k) => String(k || '').toLowerCase().trim()).filter((k) => MOAT_KINDS.includes(k)))];
  return {
    founder,
    traction: { level, evidence: level === 'none' ? '' : clip(t.evidence, 160), users },
    moat: { usp: clip(m.usp, 160), kinds: clip(m.evidence, 160) ? kinds : [], evidence: clip(m.evidence, 160), super: m.super === true && kinds.length > 0 && !!clip(m.evidence, 160) },
    angels: clip(s.angels, 160),            // related angel investors already in the round, named
    booming: clip(s.booming, 160),          // filled by the research only, with a sourced page; the reading leaves it empty
    later_stage: s.later_stage === true,    // Series A or later, or not a raise deck: scored, and marked "later-stage rules to come"
    biggest_fix: clip(s.biggest_fix, 70).replace(/…$/, ''),
  };
}

// ---- super-green flags and how many red flags each cancels (03_scoring.md, the table) -----------------------------------------
export function greensOf(sig) {
  if (!sig) return [];
  const has = (k) => sig.founder.some((f) => f.kind === k), out = [];
  if (has('exit')) out.push({ flag: 'Founder exit', cancels: 2 });
  if (sig.traction.level !== 'none') out.push({ flag: 'Strong traction now', cancels: 2 });
  if (has('top_university') || has('top_company')) out.push({ flag: 'Top university / top company', cancels: 1 });
  if (has('repeat_raise')) out.push({ flag: 'Repeat founder with a past raise', cancels: 1 });
  if (has('niche')) out.push({ flag: 'Deep niche experience', cancels: 1 });
  if (sig.angels) out.push({ flag: 'Related angel investors in the round', cancels: 1 });
  if (sig.booming) out.push({ flag: 'Booming industry right now', cancels: 1 });
  return out;
}
// "Strong founders": the written super-impressive-founder list (an exit, a top university, a top company, a senior role building a known product).
export const strongFounder = (sig) => !!sig && sig.founder.some((f) => ['exit', 'top_university', 'top_company', 'known_product'].includes(f.kind));
export const strongTraction = (sig) => !!sig && sig.traction.level !== 'none';

// The cap from the red flags that are left: 1 -> 7.5, 2 -> 6.5, 3 or 4 -> 5.5, 5 or more -> 4.5. A ceiling only, never a squeeze.
export const capFor = (left) => (left >= 5 ? 4.5 : left >= 3 ? 5.5 : left === 2 ? 6.5 : left === 1 ? 7.5 : 10);
// Floors: strong founders and strong traction together 9.5; massive traction 9.0 (users only, registered); one super-impressive signal 8.5.
export const MASSIVE_USERS = 100000;   // ASSUMED: "hundreds of thousands of users or more"; the rulebook counts 175,000 registered users
export function floorFor(sig) {
  if (!sig) return 0;
  if (strongFounder(sig) && strongTraction(sig)) return 9.5;
  if (sig.traction.users != null && sig.traction.users >= MASSIVE_USERS) return 9;
  if (strongFounder(sig) || sig.traction.level === 'super' || sig.moat.super) return 8.5;
  return 0;
}

// ---- the parts ----------------------------------------------------------------------------------------------------------------
// A part is the plain average of the point scores in its areas (a red flag 1 to 4, an improvement 4 to 7, a strength 8 or 9, the
// one exceptional thing 10). No point in a part: no number, and the part drops out of the average. It is never a zero.
// Moat: both checks met 9, one met 6, neither 3. ASSUMED (the rulebook says high, middle, and a yellow with a suggestion).
// Team: a regular team stops at 9; 10 needs an edge (a founder signal, or strong traction).
export const MOAT_SCORE = { both: 9, one: 6, none: 3 };
export function partsOf(points, sig) {
  const halves = { team: [[], []], idea: [[], []], competition: [[], []], traction: [[], []] };
  for (const p of points || []) { const at = PART_OF[p.area]; if (at && Number.isFinite(Number(p.score))) halves[at[0]][at[1]].push(Math.max(1, Math.min(10, Number(p.score)))); }
  const part = (id) => { const hs = halves[id].map(mean).filter((x) => x != null); return hs.length ? mean(hs) : null; };
  let team = part('team');
  const edge = !!sig && (sig.founder.length > 0 || strongTraction(sig));
  if (team != null && !edge) team = Math.min(9, team);
  const moat = sig ? MOAT_SCORE[sig.moat.usp && sig.moat.kinds.length ? 'both' : sig.moat.usp || sig.moat.kinds.length ? 'one' : 'none'] : null;
  const out = { team, idea: part('idea'), moat, competition: part('competition'), traction: part('traction') };
  for (const k of PARTS) out[k] = out[k] == null ? null : one(out[k]);
  return out;
}

// ---- the score ----------------------------------------------------------------------------------------------------------------
// points: every judged point { area, score }; nReds: the red flags shown; stage: 'Pre-seed' or 'Seed'; sig: signalsOf(...).
export function score5(points, nReds, stage, sig) {
  const areas = partsOf(points, sig), weights = weightsFor(stage);
  let sum = 0, wsum = 0;
  for (const k of PARTS) if (areas[k] != null) { sum += areas[k] * weights[k]; wsum += weights[k]; }
  const base = wsum ? sum / wsum : null;
  const greens = greensOf(sig), cancelled = Math.min(nReds, greens.reduce((n, g) => n + g.cancels, 0)), left = nReds - cancelled;
  const cap = capFor(left), floor = floorFor(sig);
  const deck = base == null ? (floor ? floor : null) : one(Math.max(floor, Math.min(base, cap)));
  const verdict = left > 0 ? `Fix ${left} thing${left === 1 ? '' : 's'} first.` : deck == null || deck >= READY_BAR ? 'Ready to send.' : deck >= 5 ? 'Almost ready.' : 'Not ready yet.';
  return { rules: 5, deck, dp: 1, areas, weights, base: base == null ? null : one(base), cap: cap === 10 ? null : cap, floor: floor || null,
    reds: nReds, reds_cancelled: cancelled, reds_left: left, greens: greens.map((g) => g.flag), ready: left === 0 && (deck == null || deck >= READY_BAR),
    bar: READY_BAR, later_stage: !!(sig && sig.later_stage), verdict };
}
export const READY_BAR = 7;   // Ready to send: 7.0 or more and no red flags left (was 8.0)

// ---- the reading under the new rules: what may be red ---------------------------------------------------------------------------
// "Not in the deck" is yellow unless it is a must-have (the must-have list is not written yet, so every missing thing is yellow);
// too many slides is never red (rows 1 and 2). Conflicting numbers stay red (the reading decides that; nothing here lowers it).
export const LENGTH_ROWS = new Set([1, 2]);
export const softer = (flag) => flag.level === 'red' && (LENGTH_ROWS.has(flag.n) || /^not in the deck/i.test(String(flag.where || '')));

// ---- the summary: one short paragraph, at most 160 characters (04_feedback.md) --------------------------------------------------
// In this order: exactly one founder-and-traction sentence; the raise, only when the ask is well off the usual round for the same
// niche and stage in our own deals (at least 8 rounds; twice the median or more, or half or less); then the single biggest fix.
// When it does not fit, the raise is dropped first. Never over 160. Never a made-up number: the median comes from the database.
export const SUMMARY_CASE = {
  neither: 'Investors at this stage bet on the team or the numbers, so get real users or sales first.',
  founder: 'Your background is what carries this raise, and early users would make it much easier.',
  traction: 'Your numbers carry this raise.',
  both: 'You have what investors look for, so fix the reds and send it.',
};
export const caseOf = (sig) => (strongFounder(sig) ? (strongTraction(sig) ? 'both' : 'founder') : strongTraction(sig) ? 'traction' : 'neither');
const money = (n) => (n >= 1e9 ? `$${one(n / 1e9)}B` : n >= 1e6 ? `$${one(n / 1e6)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
export const RAISE_MIN_ROUNDS = 8;
export function raiseLine(ask, rounds) {
  const a = Number(ask), n = Number(rounds && rounds.n), mid = Number(rounds && rounds.p50);
  if (!(a > 0) || !(n >= RAISE_MIN_ROUNDS) || !(mid > 0)) return '';
  if (a >= 2 * mid) return `Your ${money(a)} ask is far above the usual ${money(mid)}.`;
  if (a <= mid / 2) return `Your ${money(a)} ask is far below the usual ${money(mid)}.`;
  return '';
}
export function summaryOf(parts, ask, rounds, max = 160) {
  const p = parts && typeof parts === 'object' ? parts : null;
  if (!p || !SUMMARY_CASE[p.case]) return null;
  const first = SUMMARY_CASE[p.case], raise = raiseLine(ask, rounds) || (p.niche ? 'Your space is growing fast right now and investors are actively looking here.' : '');
  let fix = String(p.fix || '').trim(); if (fix && !/[.!?]$/.test(fix)) fix += '.';
  for (const bits of [[first, raise, fix], [first, fix], [first]]) { const t = bits.filter(Boolean).join(' '); if (t.length <= max) return t; }
  return first.slice(0, max);
}
