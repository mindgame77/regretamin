import { NARROW_NAMES } from './sectors.js';
import { advisorItem } from './special.js';
// Firm suggestions and next-step advice, step 1 (claude/plans/firm-suggestions.md, founder 28 Nov 2026).
// No AI at pick time. The database (v2_ready_firms_v3) applies the hard filters and gives every candidate its points; this file
// does the rest with fixed rules: rotation, the slots, the plain-word reasons, the ask check, the stage check and the next step.
// Every number that decides something is in PICK or STAGE_RULES below, so it can be changed in one place.

export const PICK = {
  MIN_SHOWN: 5,        // every report shows at least 5 firms (fewer only when fewer exist after the wider match)
  MAX_SHOWN: 8,        // deck 8 and above: 1 best match, 3 strong targets, then up to 4 more
  AIM_SHOWN: 5,        // deck under 8: 5 firms "to aim at once this is fixed"
  TOP: 4,              // the top slots: best + strong
  MARGIN: 0.10,        // scores within 10% of each other are "close": only then may rotation change their order
  RARE_BOOST: 3,       // points for a candidate never suggested before, so it gets seen
  CAP_DECKS: 100,      // above this many decks in 30 days the cap becomes a share
  CAP_SHARE: 0.03,     // ...at most 3% of decks in 30 days in the top slots
  FEEDBACK_MAX: 2,     // firms that know the field but stopped: shown for feedback, never in the best or strong slots
  ASK_MIN_ROUNDS: 8,   // the ask check needs 8 rounds of at least 3 fitting firms (the database enforces both)
  OUTSTANDING: 9,      // deck score for "Outstanding" (with real traction or a well-known employer or university)
};
export const READY_AT = 8;   // = READY_SCORE in rules.js; kept here so this file has no import cycle
// The ready bar of a report: 7 and no red flags left under the five-part rules of 4 Dec 2026 (the report saves both), 8 before.
export const barOf = (scores) => (scores && scores.rules === 5 ? 7 : READY_AT);
export const readyOf = (scores) => { const s = scores || {}; return s.rules === 5 && typeof s.ready === 'boolean' ? s.ready : s.deck == null || Number(s.deck) >= READY_AT; };
// From this deck score the firms come in their groups (best match, strong targets, also a fit) with "What to say"; under it, one
// plain list "to aim at once this is fixed" (founder, 29 Nov 15:04: was 8). "Ready to pitch" and the Pitch button stay at READY_AT.
export const GROUPS_AT = 7;

// The stage check: what the deck claims against what it shows. Short on purpose; the founder can change it here.
// "reads" is the stage investors will read the deck as; the firms are then picked for that stage.
// "Idea" means no product, no users, no revenue and no full-time founder: then a VC is not the next step yet.
export const STAGE_RULES = [
  { claims: 'any', when: (t) => !t.product_live && !(t.users > 0) && !(t.mrr_usd > 0) && !(t.paying_customers > 0) && t.full_time_team === 0,
    reads: 'Idea', why: 'No product, no users, no revenue and no one working on it full time yet.' },
  { claims: 'Seed', when: (t) => !(t.mrr_usd > 0) && !(t.paying_customers > 0) && !(t.users > 0),
    reads: 'Pre-seed', why: 'Seed investors expect a live product with users or revenue. The deck shows neither.' },
  { claims: 'Pre-seed', when: (t) => t.mrr_usd >= 40000 || t.paying_customers >= 50,
    reads: 'Seed', why: 'Revenue or customers at this level is what seed investors look for.' },
];

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
export function tractionOf(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  const b = (v) => (v === true || v === false ? v : null);
  return { mrr_usd: num(t.mrr_usd), paying_customers: num(t.paying_customers), users: num(t.users), product_live: b(t.product_live), full_time_team: num(t.full_time_team) };
}

// Which stage investors will read. Unknown facts (null) never trigger a rule, except as "not shown" where the rule says so.
export function stageCheck(claimed, traction) {
  const t = tractionOf(traction);
  const stage = /pre/i.test(String(claimed || '')) ? 'Pre-seed' : 'Seed';
  for (const r of STAGE_RULES) {
    if (r.claims !== 'any' && r.claims !== stage) continue;
    if (r.when(t)) return { claimed: stage, reads: r.reads, why: r.why, differs: r.reads !== stage };
  }
  return { claimed: stage, reads: stage, why: null, differs: false };
}
// The stage used to pick firms: the one investors will read ("Idea" decks are matched with pre-seed firms).
export const pickStage = (sc) => (sc.reads === 'Idea' ? 'Pre-seed' : sc.reads);

export const money = (n) => (n >= 1e9 ? '$' + (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : '$' + Math.round(n / 1e3) + 'k');

// The ask check: the deck's ask against the usual round (25th to 75th percentile, last 3 years) of the firms that fit.
// Silent when the deck names no amount or the database holds too few amounts (it then sends no ask_rounds).
export function askCheck(ask, rounds) {
  const a = Number(ask);
  if (!(a > 0) || !rounds || !(Number(rounds.n) >= PICK.ASK_MIN_ROUNDS) || !(rounds.lo > 0) || !(rounds.hi > 0)) return null;
  const range = `${money(rounds.lo)} to ${money(rounds.hi)}`, base = `You're asking ${money(a)}. Firms that invest in companies like yours usually do rounds of ${range}.`;
  if (a < rounds.lo) return { verdict: 'low', text: `${base} Your ask is too low for them.`, lo: rounds.lo, hi: rounds.hi, n: rounds.n, ask: a };
  if (a > rounds.hi) return { verdict: 'high', text: `${base} Your ask is too high for them.`, lo: rounds.lo, hi: rounds.hi, n: rounds.n, ask: a };
  return { verdict: 'ok', text: null, lo: rounds.lo, hi: rounds.hi, n: rounds.n, ask: a };
}

// Outstanding: the deck scores at the top of the scale and shows real traction; a well-known employer or university stated in the
// deck counts too (taken as written).
export function isOutstanding(deck, traction, special) {
  if (!(Number(deck) >= PICK.OUTSTANDING)) return false;
  const t = tractionOf(traction);
  const real = t.mrr_usd > 0 || t.paying_customers > 0 || t.users >= 1000;
  const known = (Array.isArray(special) ? special : []).some((x) => /^(university|past employer)$/i.test(String(x && x.kind || '')) && !advisorItem(x));
  return real || known;
}

// One line, before anything else. Exactly one of three.
export const NEXT = {
  pitch: 'Next step: pitch now. Start with the first firm below.',
  fix: 'Next step: fix these first. Then pitch the firms below.',
  // no red flags and under 8 (founder, 29 Nov 15:24)
  polish: 'Polish the yellow items to reach 8. Then pitch.',
  not_vc: 'Next step: a VC is not your next step yet. Build the product or win first users, then come back.',
};
// bar: 8 as before; 7 under the five-part rules, where a deck is also not ready while a red flag still counts, and "polish" is for
// 5.0 to 6.9 with no red flags left (docs/deck-research/04_feedback.md).
export function nextStep(deck, sc, ask, nReds, bar = READY_AT) {
  if (sc && sc.reads === 'Idea') return { kind: 'not_vc', text: NEXT.not_vc };
  const five = bar !== READY_AT;
  const ready = deck == null || (Number(deck) >= bar && !(five && nReds > 0));
  if (!ready && nReds === 0 && !(five && Number(deck) < 5)) return { kind: 'fix', text: five ? NEXT.polish.replace('reach 8', 'reach ' + bar) : NEXT.polish };
  if (!ready || (ask && ask.verdict !== 'ok') || (sc && sc.differs)) return { kind: 'fix', text: NEXT.fix };
  return { kind: 'pitch', text: NEXT.pitch };
}

// Rotation, never hiding: walk the list by points; firms whose points are within MARGIN of the first of their group are "close"
// and may swap. Inside a close group a firm that may not take a top slot (it was in the top slots of the last deck, or above the
// 3% cap) goes after the others, then the firm shown less often in 30 days goes first. A firm alone in its group (clearly
// ahead of the next) keeps its place whatever the counts say.
export function rotate(list, decks30) {
  const capped = (f) => !!f.last_top || (Number(decks30) > PICK.CAP_DECKS && Number(f.top_30d) >= PICK.CAP_SHARE * Number(decks30));
  const sorted = [...list].sort((a, b) => b.pts - a.pts || (b.n12 || 0) - (a.n12 || 0) || String(a.slug).localeCompare(String(b.slug)));
  const out = [];
  for (let i = 0; i < sorted.length;) {
    const lead = sorted[i].pts, band = [sorted[i]];
    let j = i + 1;
    while (j < sorted.length && sorted[j].pts >= lead * (1 - PICK.MARGIN)) band.push(sorted[j++]);
    if (band.length > 1) band.sort((a, b) => capped(a) - capped(b) || (a.shown_30d || 0) - (b.shown_30d || 0) || b.pts - a.pts || String(a.slug).localeCompare(String(b.slug)));
    out.push(...band); i = j;
  }
  return out;
}

const SIGNAL_WORDS = { top: 'On our Top 100 list', lead: 'Often leads rounds', up: 'Investing faster this year', chain: 'Top firms follow it into deals', spec: 'Focused on one sector', fund: 'Raised a new fund in the last 12 months' };
const plural = (n, w) => `${n} ${w}${Number(n) === 1 ? '' : 's'}`;
const list = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
let NAMES = null;
const countryName = (c) => { try { NAMES = NAMES || new Intl.DisplayNames(['en'], { type: 'region' }); return NAMES.of(c) || c; } catch (e) { return c; } };

// "N of its M deals in the last 2 years were <stage>": the one stage figure the report gives for a firm (PM, 29 Nov: one firm,
// one set of numbers; counts with their total, from the same 2-year window as the sector line). Older answers: the percentage.
export function stageLine(f, stage) {
  const st = String(stage || 'Seed').toLowerCase();
  if (f.n24_stage != null && Number(f.n24)) return `${f.n24_stage} of its ${plural(f.n24, 'deal')} in the last 2 years ${Number(f.n24_stage) === 1 ? 'was' : 'were'} ${st}.`;
  return f.stage_pct != null && Number(f.n24) ? `${f.stage_pct}% of its recent deals are at ${st}.` : '';
}
// "Invested in your country" says nothing to a US founder about a US firm: the US is the default market (PM, 29 Nov). The
// points stay in the ranking; only the line is left out. Every other country, and a US founder with a firm based elsewhere,
// keep it.
export const sayCountry = (f, country) => !(String(country || '').toUpperCase() === 'US' && String(f.country || '').toUpperCase() === 'US');

// Why a firm is on the list, in plain words, from its own numbers.
export function reasonsOf(f, stage, ask, country) {
  const out = [];
  const secs = Array.isArray(f.sectors) ? f.sectors : [];
  if (f.match === 'wider') out.push({ k: 'wider', text: 'Wider match: it invests in your broad field, not in your exact sectors.' });
  else if (secs.length) out.push({ k: 'sector', text: `Invests in ${list(secs)}${Number(f.n24) ? `: ${f.n24_sector} of its ${plural(f.n24, 'deal')} in the last 2 years` : ''}.` });
  const sl = stageLine(f, stage);
  if (sl) out.push({ k: f.long_shot ? 'long' : 'stage', text: f.long_shot ? `Not what it usually does: ${sl.charAt(0).toLowerCase()}${sl.slice(1)}` : sl });
  if (f.geo === 'country' && sayCountry(f, country)) {
    const n = f.n24_country != null ? Number(f.n24_country) : Number(f.n_country);   // the 2-year count when the answer has it
    const when = f.n24_country != null ? ' in the last 2 years' : '';
    out.push({ k: 'country', text: n ? `Invested in your country: ${plural(n, 'startup')}${when}${f.hq_same ? ', and it is based there' : ''}.`
      : f.hq_same ? 'Based in your country.' : 'Has backed startups in your country before.' });
  } else if (f.geo === 'region') out.push({ k: 'region', text: 'Based in your region.' });
  for (const e of (Array.isArray(f.elsewhere) ? f.elsewhere : []).slice(0, 2)) out.push({ k: 'model', text: `Same model elsewhere: it backed ${e.name}${e.country ? ' in ' + countryName(e.country) : ''}.` });
  const r = f.rounds, a = Number(ask);
  if (a > 0 && r && r.n >= 5 && a >= r.lo && a <= r.hi) out.push({ k: 'round', text: `Your ask fits the rounds it usually joins (${money(r.lo)} to ${money(r.hi)}).` });
  for (const s of (Array.isArray(f.signals) ? f.signals : [])) if (SIGNAL_WORDS[s]) out.push({ k: 'signal', s, text: SIGNAL_WORDS[s] + '.' });
  if (Array.isArray(f.slowed) && f.slowed.length) out.push({ k: 'slowed', text: `Knows your sector, slowed: fewer ${list(f.slowed)} deals in the last 12 months.` });
  if (f.feedback_only) out.push({ k: 'stopped', text: `Knows your sector, stopped: no ${list(f.stopped || [])} deals in the last 12 months. Ask for feedback, not money.` });
  return out;
}

// From the database answer to the firms the report shows, in order, each with its slot and reasons.
//   ready: deck 8 and above; groups: deck 7 and above (the firm groups). Returns { firms, wider, decks30 }.
export function arrange(answer, { ready, stage, ask, groups = ready } = {}) {
  const a = answer && typeof answer === 'object' ? answer : {};
  const all = (Array.isArray(a.firms) ? a.firms : []).filter((f) => f && f.slug).map((f) => ({ ...f, pts: Number(f.score) + (f.ever ? 0 : PICK.RARE_BOOST) }));
  // Long shots (under the stage minimum, marked by the picker) never take a best, strong or rest place, never count toward the
  // five, and come last in a group of their own, without a Pitch button (founder, 29 Nov).
  const long = all.filter((f) => f.long_shot).sort((x, y) => y.pts - x.pts);
  const usual = all.filter((f) => !f.long_shot);
  const feedback = usual.filter((f) => f.match === 'narrow' && f.feedback_only).sort((x, y) => y.pts - x.pts).slice(0, PICK.FEEDBACK_MAX);
  const narrow = usual.filter((f) => f.match === 'narrow' && !f.feedback_only);
  const want = ready ? PICK.MAX_SHOWN : PICK.AIM_SHOWN;
  let pool = rotate(narrow, a.decks_30d);
  let wider = false;
  if (pool.length < PICK.MIN_SHOWN) {   // best match first, then expand: fill the missing places from the broad sector
    const w = rotate(usual.filter((f) => f.match === 'wider'), a.decks_30d).slice(0, PICK.MIN_SHOWN - pool.length);
    wider = w.length > 0; pool = pool.concat(w);
  }
  const shown = pool.slice(0, want).map((f, i) => ({ ...f, tier: !groups ? 'aim' : i === 0 ? 'best' : i < PICK.TOP ? 'strong' : 'rest' }));
  const firms = shown.concat(ready ? feedback.map((f) => ({ ...f, tier: 'feedback' })) : [], long.map((f) => ({ ...f, tier: 'long' })))
    .map((f, i) => ({ ...strip(f), position: i + 1, reasons: reasonsOf(f, stage || a.stage || 'Seed', ask, a.country) }));
  return { firms, wider, decks30: Number(a.decks_30d) || 0 };
}
const strip = ({ pts, ever, shown_30d, top_30d, last_top, firm_id, ...f }) => ({ ...f, pts: Math.round(pts * 100) / 100 });

// Rows for the suggestion log (ready_suggestions_log).
export const logRows = (firms) => firms.map((f) => ({ slug: f.slug, position: f.position, tier: f.tier, match: f.match, score: f.score }));

// The 45 narrow sectors (v2_startup_sectors.industry_name), kept with their descriptions in sectors.js.
export const NARROW = NARROW_NAMES;
export function narrowOf(raw) {
  const by = new Map(NARROW.map((s) => [s.toLowerCase(), s]));
  const out = [];
  for (const x of Array.isArray(raw) ? raw : []) { const s = by.get(String(x || '').trim().toLowerCase()); if (s && !out.includes(s)) out.push(s); }
  return out.filter((s) => s !== 'Other' || out.length === 1).slice(0, 5);
}

// The paid split (founder, 28 Nov 18:42): the 10-credit report shows the first FREE_FIRMS firms; the rest, the "knows your
// sector" firms and the open list for outstanding decks come with the paid full research (15 credits). The report row (which the founder can
// read) keeps only what it shows, plus how many more are waiting; the rest goes to ready_report_picks through ready_picks_save().
export const FREE_FIRMS = 2;
export function splitPicks(full) {
  const r = full && typeof full === 'object' ? full : {};
  const firms = Array.isArray(r.firms) ? r.firms : [];
  const { outstanding, ...rest } = r;
  return {
    // firms_more: the firms the research adds that the page can show (29 Nov 15:24): not the hidden groups, not competitor holders
    report: { ...rest, firms: firms.slice(0, FREE_FIRMS), firms_more: firms.slice(FREE_FIRMS).filter((f) => f && !HIDDEN_TIERS.includes(f.tier) && f.tier !== 'held').length, wider: !!r.wider && firms.slice(0, FREE_FIRMS).some((f) => f.match === 'wider') },
    picks: { firms, outstanding: outstanding || null, wider: !!r.wider },
  };
}
// The research opened the picks: the report gets them all.
export function openPicks(report, picks) {
  if (!picks || !Array.isArray(picks.firms)) return report;
  const { firms_more, ...r } = report || {};
  return { ...r, firms: picks.firms, wider: !!picks.wider, ...(picks.outstanding ? { outstanding: picks.outstanding } : {}) };
}

// What the report page is sent (founder, 29 Nov 15:04): the "knows your sector, not buying now" and "long shots" groups are not
// shown and not sent to the page. Display only: the picking, the stored report and the logs keep them as they are.
// more: the right "N more firms that fit" for a saved report, when the database has answered it (ready_picks_more); reports
// saved before 29 Nov 15:24 counted the hidden groups in firms_more. No firms left to add: the count goes, and with it the line.
export const HIDDEN_TIERS = ['feedback', 'long'];
export function forPage(report, more) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.firms)) return report;
  if (Number.isInteger(more) && more >= 0 && report.firms_more != null && !report.research) report = { ...report, firms_more: more };
  const hide = (f) => f && HIDDEN_TIERS.includes(f.tier);
  if (!report.firms.some(hide)) return report;
  const gone = new Set(report.firms.filter(hide).map((f) => f.slug));
  const out = { ...report, firms: report.firms.filter((f) => !hide(f)) };
  if (out.research && Array.isArray(out.research.investors)) out.research = { ...out.research, investors: out.research.investors.filter((i) => !gone.has(i && i.slug)) };
  return out;
}
