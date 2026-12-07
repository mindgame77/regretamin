// The deck score from five parts (founder, 4 Dec 2026). The rules are written in docs/deck-research/03_scoring.md ("Approved") and
// 04_feedback.md (the summary); this file is their arithmetic and nothing else. The model only reads the deck: it raises flags and
// strengths and reports signals with their evidence. Everything here is plain arithmetic, so the same reading gives the same score.
//
//   final = max(floor, min(base, cap))
//   base  = sum(part x weight) / sum(weights), over the parts that have a number
//   cap   = from the red flags left after the super-green flags cancelled some
//   floor = from exceptional signals (8.5 and 9.0 lift the score even when red flags remain; 9.5 needs no red flags, see floorFor)
//
// Where the rulebook leaves a number open, the choice made here is marked ASSUMED and listed in the pull request.
import { weightsFor, TOP_UNIVERSITIES } from '../_report/view_rules.js';
import { advisorWords } from './special.js';

const one = (v) => Math.round(v * 10) / 10;
const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

// The five parts. Each is scored 1 to 10 AS A WHOLE by the reading, from the deck plus the research ("a merged part is scored 1 to 10
// as one part"; founder, 4 Dec 12:47: "don't average the comments"). Missing things are yellows with tips: they do not pull a part down
// one by one. Idea covers the problem, the idea and the market; Traction covers traction and how they will grow; Moat is the two
// checks below, not a number from the reading. Flags about the deck itself, the round or the cap table are feedback only.
export const PARTS = ['team', 'idea', 'moat', 'competition', 'traction'];
export const READ_PARTS = ['team', 'idea', 'competition', 'traction'];
export function readParts(raw) {
  const p = raw && typeof raw === 'object' ? raw : {}, out = {};
  for (const k of READ_PARTS) { const n = p[k] == null || p[k] === '' ? NaN : Number(p[k]); out[k] = n >= 1 && n <= 10 ? one(n) : null; }
  return out;
}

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
    if (!FOUNDER_KINDS.includes(kind) || !evidence || seen.has(kind) || advisorWords(evidence)) return null;   // an advisor's achievement never counts as a founder's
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

// ---- what the research adds (founder, 4 Dec 12:47: "research is part of the score") -------------------------------------------------
// The founder lookup and the traction check, each row with a page the search really returned (job.js checks the pages):
//   founders_before: a company a founder built that was acquired or went public is an exit; one that raised money is a repeat raise;
//   founder_facts:   a top university (must be on the list), a top company, a senior role on a known product, deep niche experience;
//   traction_found:  registered users a page reports;
//   industry_booming: this exact field is booming right now, with the page that shows it (cancels one red flag; the summary's niche line).
// Research only adds: it never removes what the deck showed.
export function mergeSignals(sig, research) {
  const base = sig || signalsOf({}), rs = research && typeof research === 'object' ? research : {};
  const founder = base.founder.map((f) => ({ ...f }));
  // A row with a page the search returned: it adds the signal when the deck did not show it, and marks it "checked" either way
  // (the 9.5 floor needs a checked founder signal; a deck's own claim alone is not enough for it).
  const add = (kind, evidence, where) => {
    if (!FOUNDER_KINDS.includes(kind) || !evidence || advisorWords(evidence) || (kind === 'top_university' && !onUniversityList(evidence))) return;
    const have = founder.find((f) => f.kind === kind);
    if (have) have.checked = true; else founder.push({ kind, evidence: clip(evidence, 160), where: where || 'Research', checked: true });
  };
  for (const f of Array.isArray(rs.founders_before) ? rs.founders_before : []) {
    if (!f || !f.src) continue;
    if (/^(acquired|went public)$/i.test(f.outcome)) add('exit', `${f.founder}: ${f.company}. ${f.what}`);
    else if (/^raised money$/i.test(f.outcome)) add('repeat_raise', `${f.founder}: ${f.company}. ${f.what}`);
  }
  for (const f of Array.isArray(rs.founder_facts) ? rs.founder_facts : []) if (f && f.src) add(String(f.kind || '').toLowerCase(), `${f.founder}: ${f.what}`);
  const tf = rs.traction_found && rs.traction_found.src ? rs.traction_found : null, users = tf && Number(tf.registered_users) > 0 ? Math.round(Number(tf.registered_users)) : null;
  // traction is "checked" when a page the search returned reports it (today the research checks registered users only)
  const traction = { ...base.traction, users: Math.max(base.traction.users || 0, users || 0) || null, checked: !!base.traction.checked || !!users };
  const boom = rs.industry_booming && rs.industry_booming.src && rs.industry_booming.what ? clip(rs.industry_booming.what, 160) : '';   // granted by the research only, with its page
  return { ...base, founder, traction, booming: base.booming || boom };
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
// Floors: massive traction 9.0 (users only, registered); one super-impressive signal 8.5. Both as they were.
// The stacked 9.5 floor (founder, 7 Dec 2026: "everything has 9.5 score, which is not fair") needs ALL of these:
//   1. strong founders and strong traction together (as before);
//   2. the team part and the traction part each read at STACK_BAR (7.5) or more;
//   3. no red flags on the deck at all (a red that a super-green flag cancelled still blocks it);
//   4. both signals checked: a strong-founder signal and the traction each confirmed by a page the research returned.
// When any of the four is missing the 9.0 and 8.5 floors still apply, so nothing else moves.
export const MASSIVE_USERS = 100000;   // "hundreds of thousands of users or more" starts at 100,000 registered users (founder, 4 Dec 12:47)
export const STACK_BAR = 7.5;
const STRONG_FOUNDER_KINDS = ['exit', 'top_university', 'top_company', 'known_product'];
export const founderChecked = (sig) => !!sig && sig.founder.some((f) => STRONG_FOUNDER_KINDS.includes(f.kind) && f.checked === true);
export const tractionChecked = (sig) => !!sig && sig.traction.level !== 'none' && sig.traction.checked === true;
export function stackedOk(sig, parts, reds) {
  const p = parts && typeof parts === 'object' ? parts : {}, at = (v) => v != null && Number(v) >= STACK_BAR;
  return strongFounder(sig) && strongTraction(sig) && at(p.team) && at(p.traction) && Number(reds) === 0 && founderChecked(sig) && tractionChecked(sig);
}
// ctx: { parts: the five part scores, reds: the red flags shown }. Without it the 9.5 floor is never given.
export function floorFor(sig, ctx) {
  if (!sig) return 0;
  const c = ctx && typeof ctx === 'object' ? ctx : null;
  if (c && stackedOk(sig, c.parts, c.reds)) return 9.5;
  if (sig.traction.users != null && sig.traction.users >= MASSIVE_USERS) return 9;
  if (strongFounder(sig) || sig.traction.level === 'super' || sig.moat.super) return 8.5;
  return 0;
}

// ---- the parts ----------------------------------------------------------------------------------------------------------------
// Team: a regular team stops at 9; 10 needs an edge (a founder signal, or strong traction). Moat: both checks met 9, one met 6,
// neither 5 (founder, 4 Dec 12:47: neither is a yellow with a tip, so it never gets a red-level score). A part the deck says nothing
// about has no number and drops out of the average. It is never a zero.
export const MOAT_SCORE = { both: 9, one: 6, none: 5 };
export function partsOf(read, sig) {
  const r = readParts(read);
  const edge = !!sig && (sig.founder.length > 0 || strongTraction(sig));
  const team = r.team != null && !edge ? Math.min(9, r.team) : r.team;
  const moat = sig ? MOAT_SCORE[sig.moat.usp && sig.moat.kinds.length ? 'both' : sig.moat.usp || sig.moat.kinds.length ? 'one' : 'none'] : null;
  return { team, idea: r.idea, moat, competition: r.competition, traction: r.traction };
}

// ---- the score ----------------------------------------------------------------------------------------------------------------
// read: the four part scores the reading gave; nReds: the red flags shown; stage: 'Pre-seed' or 'Seed'; sig: the signals, the
// reading's and the research's together (mergeSignals).
export function score5(read, nReds, stage, sig) {
  const areas = partsOf(read, sig), weights = weightsFor(stage);
  let sum = 0, wsum = 0;
  for (const k of PARTS) if (areas[k] != null) { sum += areas[k] * weights[k]; wsum += weights[k]; }
  const base = wsum ? sum / wsum : null;
  const greens = greensOf(sig), cancelled = Math.min(nReds, greens.reduce((n, g) => n + g.cancels, 0)), left = nReds - cancelled;
  const cap = capFor(left), floor = floorFor(sig, { parts: areas, reds: nReds });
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
