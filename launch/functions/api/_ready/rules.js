// "Am I ready to pitch?": the fixed rules. The model only answers the checklist; everything here is plain arithmetic,
// so the same answers always give the same verdict and the same importance numbers (founder, 26 Nov 2026).
import { CHECKLIST } from './checklist.js';
import { SPECIAL, SPECIAL_BY, advisorItem, advisorLabel } from './special.js';
import { signalsOf, mergeSignals, score5, softer, caseOf, readParts } from './score5.js';
import { NARROW, narrowOf, tractionOf, stageCheck, pickStage, askCheck, nextStep, arrange, isOutstanding, GROUPS_AT, readyOf, barOf } from './pick.js';

import { qOk, isWhole } from './reading_check.js';
export const BY_N = new Map(CHECKLIST.map((r) => [r[0], { n: r[0], area: r[1], q: r[2], stage: r[3], red: r[4], yellow: r[5], fix: r[6] }]));

// How much each area counts, 1 to 10, by stage. Team counts most at pre-seed; traction counts as much at seed.
export const AREA_WEIGHT = {
  'Founders and team': [10, 8], 'Problem': [8, 7], 'Market': [8, 8], 'Solution and product': [7, 7], 'Traction': [6, 10],
  'Deck itself': [7, 7], 'The round': [8, 8], 'Competition': [7, 7], 'Go-to-market': [5, 7], 'Business model': [4, 7],
  'Why now': [6, 6], 'Technology': [5, 5], 'Company basics': [5, 6], 'Cap table and investors': [5, 6],
  'Location and US presence': [5, 5], 'Risks and honesty': [6, 6], 'Virality and audience': [4, 4],
};
// Questions that sink a deck on their own: no ask, "no competitors", "1% of a huge market", claims without proof.
const CRITICAL = new Set([14, 15, 89, 107, 170, 171]);
const NO_ASK = 4;  // "Is there one clear ask?": nothing else matters until it is there
// Answered from our own data, not from the deck: never sent to the model.
export const FROM_OUR_DATA = new Set(CHECKLIST.filter((r) => r[1] === 'Investor fit').map((r) => r[0]));

export const SECTORS = ['Enterprise software', 'Fintech', 'Consumer', 'Biotech', 'Climate & Energy', 'Health', 'Commerce', 'AI agents', 'Food',
  'Digital health', 'Cybersecurity', 'Crypto', 'AI models', 'Media', 'Medtech', 'Hardware', 'Education', 'Cloud & Data', 'AI infrastructure',
  'Marketing', 'Manufacturing', 'Mobility', 'Logistics', 'Other'];

// The stage is the round the deck asks for (founder, 6 and 7 Dec 2026), never the company's age. Pre-seed and Seed are the two stages
// the rules are written for. A later round keeps its real name ("Series A", "Series B", "Later stage") and is marked LATER_NOTE: it is
// still scored, with the seed rules (scoreStage), until the later-stage rules are written. Unknown or empty reads as Seed, as before.
export const LATER_NOTE = 'later-stage rules to come';
export function normStage(s) {
  const t = String(s || '').toLowerCase().replace(/[\s_‐-―-]+/g, ' ').trim();
  const series = t.match(/\bseries ([a-k])\b/);
  if (series) return /\bpre series a\b/.test(t) ? 'Seed' : 'Series ' + series[1].toUpperCase();   // "pre-Series A" is a seed extension
  if (/\b(growth|late stage|later stage|pre ipo|ipo|mezzanine)\b/.test(t)) return 'Later stage';
  return /pre/.test(t) ? 'Pre-seed' : 'Seed';
}
export const isLater = (stage) => !/^(pre-seed|seed)$/i.test(normStage(stage));
// The stage the arithmetic uses (weights, checklist rows, importance): Pre-seed, or Seed for everything else.
export const scoreStage = (stage) => (normStage(stage) === 'Pre-seed' ? 'Pre-seed' : 'Seed');

// Importance of one raised flag, 1 to 10. Red: 7 to 10. Yellow: 3 to 6.
export function importance(n, level, stage) {
  const it = BY_N.get(n);
  const w = (it && AREA_WEIGHT[it.area] ? AREA_WEIGHT[it.area] : [5, 5])[normStage(stage) === 'Pre-seed' ? 0 : 1];
  const base = level === 'red' ? 4 + w / 2 : 1 + w / 2;
  const v = Math.round(base) + (n === NO_ASK ? 2 : CRITICAL.has(n) ? 1 : 0);
  return level === 'red' ? Math.max(7, Math.min(10, v)) : Math.max(3, Math.min(6, v));
}

// The score shown beside each point, 1 to 10, where 10 is as good as it gets (founder, 26 Nov: "when people see 1 of 10,
// they understand they have to level it up"). A red flag scores 1 to 4, an improvement 4 to 7, a strength 8 or 9, and
// the one exceptional thing 10. It is the importance turned round, so the most important red flag has the lowest score.
export function score(n, level, stage) {
  if (level === 'lead') return 10;
  if (level === 'good') { const it = BY_N.get(n); const w = (it && AREA_WEIGHT[it.area] ? AREA_WEIGHT[it.area] : [5, 5])[normStage(stage) === 'Pre-seed' ? 0 : 1]; return w >= 8 ? 9 : 8; }
  return level === 'red' ? 11 - importance(n, 'red', stage) : 10 - importance(n, 'yellow', stage);
}
const TEAM_AREAS = new Set(['Founders and team', 'Virality and audience']);
// The red flags put a ceiling on the deck score (founder, 28 Nov 2026: seven things to fix first and "6 out of 10" do not go
// together; strengths must not cancel out deal-breakers). The average is kept and then capped. No red flags: no ceiling.
// Any red flag keeps the deck below READY_SCORE, which matches the verdict "Fix N things first".
export const RED_CEILING = [[7, 3], [5, 4], [3, 5], [1, 7]];   // [red flags at least, highest deck score]
export function redCeiling(n) { for (const [min, top] of RED_CEILING) if (n >= min) return top; return 10; }
// One number for the deck and one for the founders: the average of every point judged, each counted by how much its
// area matters at this stage. No points about the founders means no founders score (the deck says too little).
function overall(items, stage, teamOnly) {
  let sum = 0, wsum = 0;
  for (const x of items) {
    if (teamOnly && !TEAM_AREAS.has(x.area)) continue;
    const w = (AREA_WEIGHT[x.area] || [5, 5])[stage === 'Pre-seed' ? 0 : 1];
    sum += x.score * w; wsum += w;
  }
  return wsum ? Math.max(1, Math.min(10, sum / wsum)) : null;   // not rounded: deckScore() and the founders score round to one decimal
}
// The deck score to one decimal, so a founder who fixes things sees it move (founder, 29 Nov 2026; claude/plans/score-one-decimal.md).
// No red flags: the average. With red flags: inside a one-point band under the ceiling, (C - 1) + average / 10, so removing red
// flags lifts it a band and improving anything else moves it inside the band. With any red flag it stays at 7.0 or less.
const oneDecimal = (v) => Math.round(v * 10) / 10;
export function deckScore(avg, nReds) {
  if (avg == null) return null;
  const a = Math.max(0, Math.min(10, Number(avg)));
  return oneDecimal(nReds > 0 ? redCeiling(nReds) - 1 + a / 10 : a);
}

const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
// Our own one-sentence blurb for "How we read your deck" (founder, 29 Nov): kept whole, never cut mid-sentence. A blurb longer than
// 300 characters is dropped (the page then shows the story, ended at its last full sentence).
const blurbOf = (b) => { const t = String(b == null ? '' : b).replace(/\s+/g, ' ').trim(); return t && t.length <= 300 ? t : ''; };

// The model's text is JSON, sometimes wrapped in a code fence or a sentence.
export function parseModelJson(text) {
  const t = String(text || '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
}

// Only people the deck calls founders get founder signals (founder, 7 Dec 2026): not a hired CEO or other hired leader, not an
// advisor. The reading gives each founder signal the person's "role" as the deck writes it; a signal whose role does not say founder is
// left out. A signal with no role at all (a reading asked before this rule) is kept: the advisor check in score5.js still applies.
export const calledFounder = (role) => /\b(?:co-?\s?)?founder|\bfounding\b/i.test(String(role || ''));   // founder, co-founder, cofounder, co founder
export function foundersOnly(signals) {
  const s = signals && typeof signals === 'object' ? signals : null;
  if (!s || !Array.isArray(s.founder)) return signals;
  return { ...s, founder: s.founder.filter((x) => !x || x.role == null || String(x.role).trim() === '' || calledFounder(x.role)) };
}

// Model answers + matched firms -> the report the page draws.
// o.rules === 5: the five-part scoring of 4 Dec 2026 (score5.js; docs/deck-research/03_scoring.md). Without it: the scoring as it was.
export function assemble(model, firms, o) {
  const five = !!(o && Number(o.rules) === 5);
  const m = model && typeof model === 'object' ? model : {};
  const co = m.company && typeof m.company === 'object' ? m.company : {};
  const stage = normStage(co.stage), later = isLater(stage);
  const seen = new Set();
  // The five-part reading gives "q" (the checklist question) with every flag and strength; one whose q is not the question of its row
  // is left out. A reading that gives no q at all (asked with the prompt of before this rule) is not thrown away for it: it is marked.
  const qOf = (n) => (BY_N.get(n) || {}).q || ''; let wrongRow = 0;
  const allItems = [...(Array.isArray(m.flags) ? m.flags : []), ...(Array.isArray(m.strengths) ? m.strengths : [])];
  const checkQ = five && allItems.some((x) => x && typeof x.q === 'string' && x.q.trim());
  const flags = (Array.isArray(m.flags) ? m.flags : []).map((f) => {
    const n = Number(f && f.n), it = BY_N.get(n), level = f && f.level === 'red' ? 'red' : f && f.level === 'yellow' ? 'yellow' : null;
    if (!it || !level || FROM_OUR_DATA.has(n) || seen.has(n)) return null;
    if (checkQ && !qOk(f, qOf)) { wrongRow += 1; return null; }   // the comment must sit on its own checklist row (founder, 4 Dec; reading_check.js)
    if (it.stage !== 'Both' && it.stage !== scoreStage(stage)) return null;
    seen.add(n);
    // the five-part rules: a missing thing and a long deck are improvements, never red flags
    if (five && softer({ n, level, where: f.where })) return { n, level: 'yellow', area: it.area, what: clip(f.what || it.yellow || it.red, 110), where: clip(f.where || '', 24),
      why: clip(f.why || '', 150), fix: clip(f.fix || it.fix, 170), matters: importance(n, 'yellow', stage), score: score(n, 'yellow', stage),
      by: /^(proof|achieve)/i.test(String(f.fix_by || '')) ? 'proof' : /^word/i.test(String(f.fix_by || '')) ? 'words' : null };
    return { n, level, area: it.area, what: clip(f.what || (level === 'red' ? it.red : it.yellow), 110), where: clip(f.where || '', 24),
      why: clip(f.why || '', 150), fix: clip(f.fix || it.fix, 170), matters: importance(n, level, stage), score: score(n, level, stage),
      // Can better wording fix it, or does the founder need something real first? (founder, 26 Nov: "sometimes pitch deck is not to change words, it also achievements")
      by: /^(proof|achieve)/i.test(String(f.fix_by || '')) ? 'proof' : /^word/i.test(String(f.fix_by || '')) ? 'words' : null };
  }).filter(Boolean).sort((x, y) => y.matters - x.matters || x.n - y.n);
  const reds = flags.filter((f) => f.level === 'red').slice(0, LIMIT), yellows = flags.filter((f) => f.level === 'yellow').slice(0, LIMIT);
  const leadAdv = !!(m.lead_with && m.lead_with.text && advisorItem({ kind: m.lead_with.kind, what: m.lead_with.text }));
  const leadKind = m.lead_with && (leadAdv ? SPECIAL_BY.get('advisor') : SPECIAL_BY.get(String(m.lead_with.kind || '').toLowerCase().trim()));
  const lead = m.lead_with && m.lead_with.text ? { text: clip(leadAdv ? advisorLabel(m.lead_with.text) : m.lead_with.text, 220), where: clip(m.lead_with.where || '', 24), kind: leadKind ? leadKind[0] : (leadAdv ? 'Advisor' : null), advisor: leadAdv } : null;
  const good = (Array.isArray(m.strengths) ? m.strengths : []).map((g) => {
    const n = Number(g && g.n), it = BY_N.get(n);
    if (!it || FROM_OUR_DATA.has(n) || seen.has(n) || !g.what) return null;
    if (checkQ && !qOk(g, qOf)) { wrongRow += 1; return null; }
    seen.add(n);
    return { n, level: 'good', area: it.area, what: clip(g.what, 110), where: clip(g.where || '', 24), why: clip(g.why || '', 150), score: score(n, 'good', stage) };
  }).filter(Boolean).sort((x, y) => y.score - x.score || x.n - y.n).slice(0, LIMIT);
  // What is special in this field (the fire): rare, at most three, each of a kind from the Secret sauce list.
  const kinds = new Set();
  const special = (Array.isArray(m.special) ? m.special : []).map((x) => {
    const adv = advisorItem(x);
    const row = SPECIAL_BY.get(adv ? 'advisor' : String(x && x.kind || '').toLowerCase());
    if (!row || kinds.has(row[0]) || !x.what) return null;
    kinds.add(row[0]);
    return { kind: row[0], founders: adv ? false : row[4], advisor: adv, what: clip(adv ? advisorLabel(x.what) : x.what, 120), where: clip(x.where || '', 24), why: clip(x.why || '', 150), score: 12 };   // founder, 26 Nov: the fire is 12 out of 10
  }).filter(Boolean).slice(0, 3);
  const judged = [...reds, ...yellows, ...good, ...(lead && !lead.advisor ? [{ area: 'Founders and team', score: 10 }] : []),
    ...special.filter((x) => !x.advisor).map((x) => ({ area: x.founders ? 'Founders and team' : 'Solution and product', score: x.score }))];   // advisor cards are shown, never scored as a founder win; the two overall scores still stop at 10
  const f = firms && typeof firms === 'object' ? firms : {};
  const avg = overall(judged, stage, false);
  const fAvg = overall(judged, stage, true);
  // dp: 1 marks a score kept to one decimal ("7.0" is stored as 7); reports from before keep their whole number, shown as it is.
  const sig0 = five ? signalsOf(foundersOnly(m.signals)) : null;
  const sig = sig0 && later ? { ...sig0, later_stage: true } : sig0;   // a later round is marked even when the reading did not tick the box
  // Five parts, each scored as a whole by the reading (not an average of the comments). This first score is from the deck alone;
  // rescore() finishes it once the research is in (the founder lookup and the traction check feed the super-green flags and the floors).
  const read = five ? readParts(m.signals && m.signals.parts) : null;
  const s5 = five ? score5(read, reds.length, stage, sig) : null;
  const scores = s5 ? { ...s5, read, researched: false, founders: fAvg == null ? null : oneDecimal(fAvg), verdict: undefined }
    : { deck: deckScore(avg, reds.length), founders: fAvg == null ? null : oneDecimal(fAvg), dp: 1 };
  if (s5) delete scores.verdict;
  const ready = readyOf(scores);
  // the summary's two saved pieces; the page adds the raise line from the database (never a made-up number)
  const summaryParts = s5 ? { case: caseOf(sig), niche: !!(sig && sig.booming), fix: (sig && sig.biggest_fix) || (reds[0] || yellows[0] || {}).what || '' } : null;
  return {
    v: 2,
    company: { name: clip(co.name, 60), one_line: clip(co.one_line, 140), stage, ...(later ? { stage_note: LATER_NOTE } : {}), stage_stated: !!co.stage && !/unknown/i.test(String(co.stage)),
      sector: SECTORS.includes(co.sector) ? co.sector : 'Other', ask_usd: Number(co.ask_usd) > 0 ? Math.round(Number(co.ask_usd)) : null,
      story: clip(co.story, 260), blurb: blurbOf(co.blurb), sectors: narrowOf(co.sectors), traction: tractionOf(co.traction),
      based_in: clip(co.based_in, 60), country: /^[A-Za-z]{2}$/.test(String(co.country || '').trim()) ? String(co.country).trim().toUpperCase() : null, slides: Number(co.slides) > 0 ? Math.round(Number(co.slides)) : null },
    // no red flags but under 8 (founder, 29 Nov 15:24): "Almost ready." The page sets it by the same rule for older reports.
    verdict: s5 ? s5.verdict : reds.length ? `Fix ${reds.length} thing${reds.length === 1 ? '' : 's'} first.` : scores.deck != null && scores.deck < READY_SCORE ? 'Almost ready.' : 'Ready to send.',
    reds, yellows, lead, good, special,
    scores,
    ...(s5 ? { signals: sig, summary_parts: summaryParts } : {}),
    // what the reading left undone (founder, 4 Dec): nothing said about the deck as a whole; comments left out for sitting on the wrong row; no "q" given at all
    ...(five ? (() => { const inc = [...(allItems.some(isWhole) ? [] : ['whole_deck']), ...(wrongRow ? ['wrong_row'] : []), ...(allItems.length && !checkQ ? ['no_q'] : [])];
      return inc.length ? { incomplete: inc, ...(wrongRow ? { wrong_row: wrongRow } : {}) } : {}; })() : {}),
    facts: (Array.isArray(m.facts) ? m.facts : []).slice(0, 20).map((x) => ({ claim: clip(x && x.claim, 140), proof: ['proven', 'shown', 'claimed', 'assumed'].includes(x && x.proof) ? x.proof : 'claimed', where: clip(x && x.where, 24) })),
    // the deck's full record (28 Nov 20:50): deck content, kept on the report for the research; never shown, never on the admin page
    record: typeof m.record === 'string' ? m.record.trim().slice(0, 200000) : (m.record && typeof m.record === 'object' ? JSON.stringify(m.record).slice(0, 200000) : ''),
    competitors_named: (Array.isArray(m.competitors_named) ? m.competitors_named : []).slice(0, 20).map((x) => clip(x, 60)),   // 20 kept; the picker checks the first 10
    competitor_sites: (Array.isArray(m.competitors_named) ? m.competitors_named : []).slice(0, 20).map((x, i) => {
      const d = String((Array.isArray(m.competitor_sites) ? m.competitor_sites[i] : '') || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
      return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null; }),
    firms: firmsOf(f, stage, co.sector, ready),
    then: Array.isArray(f.then) ? f.then : [],
  };
}

// The score finished with the research (founder, 4 Dec 12:47: "Research is part of the score. A score without research is not a real
// result"). The founder lookup and the traction check are merged into the signals; the score, the verdict, the next step and the
// pieces of the summary are worked out again. The firms keep the order they were picked in. Reports on the old scoring: untouched.
export function rescore(report) {
  const r = report && typeof report === 'object' ? report : {};
  if (!r.scores || r.scores.rules !== 5) return r;
  const co = r.company || {}, sig = mergeSignals(r.signals, r.research), nReds = (r.reds || []).length;
  const s5 = score5(r.scores.read, nReds, co.stage || 'Seed', sig);
  const { verdict, ...rest } = s5;
  const scores = { ...rest, read: r.scores.read, researched: true, founders: r.scores.founders == null ? null : r.scores.founders };
  const out = { ...r, scores, verdict, signals: sig,
    summary_parts: { case: caseOf(sig), niche: !!sig.booming, fix: sig.biggest_fix || ((r.reds || [])[0] || (r.yellows || [])[0] || {}).what || '' } };
  // A later round keeps its real name where the page reads the stage (the database answers "Seed" for every round that is not pre-seed).
  if (isLater(co.stage) && out.research && typeof out.research === 'object') out.research = { ...out.research, stage: normStage(co.stage) };
  if (r.next && r.read) out.next = nextStep(scores.deck, stageCheck(co.stage, co.traction), r.checks && r.checks.ask, scores.reds_left, barOf(scores));
  return out;
}

// The firms as the report keeps them: each with its line of advice and its marks.
const firmsOf = (f, stage, sector, ready) => (f && Array.isArray(f.firms) ? f.firms : []).map((x) => ({ ...x, say: sayTo(x, stage, sector, ready), marks: marksOf(x) }));

// The founder told us where they are based after the report was made (the deck did not say): the firms are picked again for
// that country; nothing else in the report changes.
export function reFirm(report, f, country) {
  const r = report && typeof report === 'object' ? report : {};
  const co = r.company || {}, deck = r.scores ? r.scores.deck : null;
  return { ...r, company: { ...co, country, country_from: 'founder' },
    firms: firmsOf(f, co.stage || 'Seed', co.sector, readyOf(r.scores)), then: f && Array.isArray(f.then) ? f.then : [] };
}

// What is great about a firm for this founder, as short marks beside its name (founder, 26 Nov: "mark super great
// points ... and put those marks in pitch those firms"). From the firm's own numbers only; at most three.
export function marksOf(x) {
  const out = [];
  if (Number(x.sector_pct) >= 40) out.push('Your field is its main field');
  if (Number(x.stage_pct) >= 70) out.push('Almost only first cheques');
  if (Number(x.n90) >= 5) out.push('Investing fast right now');
  return out;
}

// At most this many red flags, improvements and good things in one report (founder, 26 Nov: "a limit on red flags on 10, yellow also 10, green also 10").
export const LIMIT = 10;

// One line of advice per firm, from its own numbers only.
// A deck scoring under this is not ready to send (founder, 26 Nov: "we cannot say go now if the pitch deck is not ready ...
// pitch deck has to be at least 8"). Under it, nothing in the report or the research says "go now".
export const READY_SCORE = 8;
export { readyOf, barOf };
// The red flags that still count: under the five-part rules the super-green flags cancel some (they are all still shown).
export const redsLeft = (r) => (r && r.scores && r.scores.rules === 5 && Number.isFinite(Number(r.scores.reds_left)) ? Number(r.scores.reds_left) : ((r && r.reds) || []).length);
export const NOT_YET = 'Fix your red flags first, then go.';
export function sayTo(x, stage, sector, ready = true) {
  const out = [];
  if (Number(x.stage_pct) >= 70) out.push(`Almost only first cheques. Keep the ask at ${stage.toLowerCase()} size.`);
  if (Number(x.sector_pct) >= 40 && sector) out.push(`${sector} is its main field. Skip the basics and go deep.`);
  if (Number(x.n90) >= 5) out.push(`It is investing fast right now. ${ready ? 'Go now.' : NOT_YET}`);
  // the same 2-year window and exact stage as every other figure about the firm (PM, 29 Nov); older answers: as before
  const fit = x.n24_fit != null ? x.n24_fit : x.fit, when = x.n24_fit != null ? 'in the last 2 years' : 'in the last 12 months';
  if (!out.length) out.push(`It backed ${fit} ${stage.toLowerCase()} startup${Number(fit) === 1 ? '' : 's'} in your field ${when}. Tell them why yours should be the next one.`);
  return out.slice(0, 2).join(' ');
}

// What the reading is also asked under the five-part rules of 4 Dec 2026 (o.rules === 5). Every other report gets the prompt as it was.
const SIGNALS_ASK = `8. Report "signals": facts an investor weighs first, each ONLY with its evidence from the deck or the founder's note, in the deck's own words. Never guess; leave out anything the deck does not show. These are checked against fixed lists afterwards.
   - "founder": a list, one entry per thing that is true of a founder, each {"kind","evidence","where","role"}. Only the people the deck itself calls founders count (founder, co-founder, founding CEO and the like): never a hired leader (a CEO, CTO, VP or head of something who joined later and is not called a founder), and never an advisor, board member, angel or other backer, even when the person is famous or the deck names them on another slide. "role" is that person's title exactly as the deck writes it (for example "Co-founder & CTO"). Leave out their exits, schools and employers from this list (those never count as the founders' achievements). An advisor may be named elsewhere, clearly labeled as an advisor. Kinds: "exit" (built a company that was acquired or went public); "top_university" (name the university exactly as written); "top_company" (worked at a company every investor knows, for example Google; name it); "known_product" (held a senior role building a product people know; name it); "repeat_raise" (founded a company before that raised outside money); "niche" (years of deep, specific experience in this exact field).
   - "traction": {"level","evidence","registered_users"}. "level" is "strong" when the deck shows real demand that would impress an investor at this stage: sales, users, downloads or a waitlist always count; any other number (views, impressions, transactions, events) counts ONLY when it is the core metric of this business (transactions for a payments company, views for a media company). "super" only for demand far beyond what this stage normally shows. Otherwise "none". "registered_users" is the number of registered or signed-up users (accounts or email subscribers) when the deck states it, else null; never visitors or page views.
   - "moat": {"usp","kinds","evidence","super"}. "usp": the one sentence that says why buyers pick them over the alternatives, only if the deck actually makes that clear, else "". "kinds": only the moats the deck really shows, from: "technology" (technology, IP or patents), "network effects", "own data", "switching costs", "exclusive contracts", "brand or community", "regulation" (regulation or licences). "evidence": where the deck shows it. "super": true only for a moat that is exceptional on its own.
   - "angels": named angel investors already in this round who are known in this field, as written, else "".
   - "later_stage": true when this is a Series A or later raise, or not a raise deck at all (an investor update, a media kit); else false.
   - "parts": {"team","idea","competition","traction"}. Score each part 1 to 10 AS A WHOLE, one decimal allowed, the way an investor at this stage would after reading the deck: "team" (the founders and the team for this exact company); "idea" (the problem, the idea and the market together); "competition" (how well they know their competitors and their risks); "traction" (traction so far and how they will grow, together). Score "traction" on this scale: 1 to 2, no product and no proof; 3, an idea or a prototype with market data only; 4 to 5, a live product with press, partners or testimonials but no user or revenue numbers; 6, a waitlist, pilots or first users with numbers; 6 to 10, paying customers, higher the more paying customers there are for this kind of business (for a business selling to companies, a few big paying customers, two or three large ones, already counts as strong; a consumer business needs many, around 100 or more paying users for the high end), and revenue growth pushes toward 10. For the other parts, 8 to 10 is strong, 5 to 7 is ordinary, 1 to 4 is weak. Judge what the deck shows. Things that are simply missing do not pull a part down one by one. Use null only when the deck says nothing at all about a part. Do not score the moat: report it under "moat".
   - "biggest_fix": the single biggest thing this founder must fix, one plain sentence of at most 60 characters, without saying where in the deck to put it. "" when nothing material needs fixing.
Conflicting numbers (two figures in the deck that cannot both be true) are ALWAYS a red flag. A comparison grid that marks the startup better at everything is a yellow flag, never red: nothing in it is specific. A deck that is too long is a yellow flag with a tip to shorten, never red. Something that is simply missing from the deck is a yellow flag unless an investor cannot judge the raise at all without it.

`;
// Every flag and strength names its checklist row twice: the number and the question, so a comment cannot sit on the wrong row (founder, 4 Dec).
const Q_ASK = ` "q" is the question of that checklist row, copied exactly from the CHECKLIST below (the third column). Choose the row whose question the comment answers, then copy its number and its question; a flag or strength whose "q" is not the question of its "n" is thrown away. Never number the comments 1, 2, 3 in order.`;
const SIGNALS_SHAPE = `"signals":{"founder":[{"kind":"","evidence":"","where":"Slide N","role":""}],"traction":{"level":"none|strong|super","evidence":"","registered_users":null},"moat":{"usp":"","kinds":[""],"evidence":"","super":false},"angels":"","later_stage":false,"parts":{"team":null,"idea":null,"competition":null,"traction":null},"biggest_fix":""},
`;
// What the model is told. The checklist rows for the other stage and the "our data" rows are left out.
export function systemPrompt(o) {
  const five = !!(o && Number(o.rules) === 5);
  const rows = CHECKLIST.filter((r) => !FROM_OUR_DATA.has(r[0])).map((r) => `${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} | RED: ${r[4] || '-'} | YELLOW: ${r[5] || '-'}`).join('\n');
  return `You review an early-stage startup pitch deck the way an experienced pre-seed and seed investor reads it. You are careful and literal: you report only what the deck (and the founder's note) actually shows.

You get the deck as a PDF, and sometimes a note from the founder and a LinkedIn link (you cannot open links).

Work in this order:
1. Read every slide. Work out the company, its stage, its sector, the ask in US dollars, and where it is based.
   The stage is the round the deck asks for: the round it names and the size of the ask. Never take it from the company's age, how long it has existed or how much it raised before. Write "Pre-seed" or "Seed"; when the deck asks for a later round, write that round's real name ("Series A", "Series B" and so on), never "Seed". If the deck names no round, judge from the size of the ask, and say "unknown" only if you truly cannot tell.
   Also write "story": the deck's story in one or two plain sentences (what they claim, for whom, why now). And write "blurb": our own one-sentence description of the company, at most 30 words, clearer than the deck says it: what it is, for whom, and how it makes money if the deck says. Plain words, no hype, no adjectives like "revolutionary", nothing the deck does not support. Pick "sectors": 1 to 5 names from the NARROW SECTORS list below, as many as truly apply, most important first (use "Other" only when none fits). Fill "traction" with what the deck shows: monthly revenue in US dollars ("mrr_usd"), paying customers, users, whether the product is live, and how many people work on it full time; use null for anything the deck does not show.
   The founder's note comes first: when it corrects how a deck could be read (the sector, the stage, the country, the ask, what the company does), follow the note.
2. List the main factual claims and how well each is proven: "proven" (a document, a named customer, a public source shown), "shown" (a screenshot, chart or link), "claimed" (the deck says so, nothing more), "assumed" (a forecast or a guess).
3. Go through the checklist below. Raise a flag ONLY where the deck gives real evidence that the RED or YELLOW description applies. Skip rows that the deck gives you no basis to judge, rows for the other stage, and rows where the deck is fine. Most rows will be skipped. Never raise more than 10 red and 10 yellow flags: keep the ones an investor would notice first.
4. List what is good: up to 10 checklist rows where the deck clearly does well, with the evidence on a slide. Be as strict as with the flags. If the deck has fewer real strengths, list fewer; never pad.
Every report says something about the deck as a whole (founder, 3 Dec): at least one flag or one strength must carry "where": "Whole deck". Judge the deck as a whole honestly: when it is fine as a whole, give that as a strength; never invent a problem.
5. Find at most one truly exceptional strength (the kind an investor repeats to a partner, for example a founder who built and sold a company in this field). If there is none, use null. Ordinary good things are not exceptional, and the exceptional one is not repeated among the strengths. Give it a "kind": the exact name from the SPECIAL list below when one fits (for example "Earlier company" for a founder who built a company before, "University", "Past employer"), otherwise "". University, Past employer and Earlier company count only for the people the deck calls founders, never for an advisor. If the exceptional thing is that a well-known advisor is involved, use kind "Advisor" and start the text with "Advisor: " (for example "Advisor: Michael Seibel, YC"). An advisor's own exit, school or job is never a founder win.

For every flag write, about THIS deck, in plain words:
- "what": what is wrong, in 12 words or fewer.
- "where": "Slide N"; or "Whole deck" when it is about the deck as a whole and not one slide (its story, the order of the slides, its length, how it reads or looks, what repeats or contradicts itself across slides); or "Not in the deck".
- "why": one sentence on why an investor cares.
- "fix_by": "words" when rewriting or rearranging the deck fixes it; "proof" when no wording can fix it and the founder first needs something real (paying customers, a signed pilot, a co-founder, a working product, a registered company). Be honest: do not call it "words" when the deck would only be hiding the gap.
- "fix": one concrete instruction the founder can act on today.
6. Look for what is SPECIAL in this field: at most three things from the SPECIAL list below, and only where the deck or the note shows what the "counts" column asks for. This is rare; most decks have none or one, and an empty list is the normal answer. Never list what the "does not count" column describes. Never guess a founder's age, and never treat age, sex, origin or nationality as special or as a flag. The thing chosen for "lead_with" is not repeated here. Advisors may appear here, only with kind "Advisor" and text that starts with "Advisor: ". Never put an advisor's exit, school or job under University, Past employer or Earlier company.

For every special thing write "kind" (the exact name from the list), "what" (what it is, 14 words or fewer), "where" and "why" (one sentence on why it is rare in this field).
For every strength write "what" (what is good, 12 words or fewer), "where" and "why" (one sentence on why an investor likes it).

7. Write "record": a complete written record of the deck, so that later steps (the web research) can work from it without seeing the deck again. Plain structured text with these headings, each on its own line in capitals, and short lines under them: SLIDES (every slide in order: "Slide N:" and what it says, every claim and every number exactly as written); PRODUCT (what it is and who it is for); CUSTOMERS AND PARTNERS (every one named); TRACTION (every figure, with its slide); TEAM (each person and their background as written); MARKET (as the deck describes it, with its numbers); COMPETITORS (each one named and what the deck says about it); THE ASK (amount, terms, use of funds); UNUSUAL (anything else that stands out). Describe charts and pictures in words. Write only what the deck shows; do not judge, shorten or leave anything out to save space.

${five ? SIGNALS_ASK : ''}Proof has a shelf life: a customer, a number, an award or a press mention that is more than four years old does not prove the point today (row 217). Technology is the exception: a patent, published research or a working system keeps its weight.
Row 217 judges only proof the deck actually shows: when there is no proof at all, it says nothing (other rows cover missing traction). Proof must also come from a source an investor would trust: a named customer, a signed contract, a bank or payment record, an audited number, a respected publication. A number with no source, an unknown blog, "sources say" or the company's own claim alone does not count. Flag proof that is too old or too weak as "proof" (the founder has to earn better proof, wording cannot fix it).

Never say the company will or will not raise money. Never tell the founder to drop the idea. Do not flatter.

Answer with ONE JSON object and nothing else, in exactly this shape:
{"company":{"name":"","one_line":"","story":"","blurb":"","stage":"Pre-seed|Seed|Series A|Series B|...|unknown","sector":"one of: ${SECTORS.join(', ')}","sectors":[""],"ask_usd":0,"based_in":"","country":"","slides":0,
  "traction":{"mrr_usd":null,"paying_customers":null,"users":null,"product_live":null,"full_time_team":null}},
"facts":[{"claim":"","proof":"proven|shown|claimed|assumed","where":"Slide N"}],
"flags":[{"n":0,${five ? '"q":"",' : ''}"level":"red|yellow","what":"","where":"","why":"","fix":"","fix_by":"words|proof"}],
"strengths":[{"n":0,${five ? '"q":"",' : ''}"what":"","where":"Slide N","why":""}],
"special":[{"kind":"","what":"","where":"Slide N","why":""}],
"lead_with":{"text":"","where":"Slide N","kind":""},
${five ? SIGNALS_SHAPE : ''}"competitors_named":[""],
"competitor_sites":[""],
"record":""}
"competitor_sites" gives, in the same order as "competitors_named", each competitor's website domain (for example "stripe.com") when the deck shows it or you are sure of it, otherwise null; never guess.
"n" is the checklist number.${five ? Q_ASK : ''} Use null for "ask_usd", "based_in", "country" or "lead_with" when not known. "country" is the two-letter code of the country the company is based in (US, GB, UA), taken from "based_in" or from anything in the deck or the note that shows it (an address, the team's city, a phone code); never guess it from a founder's name.

CHECKLIST (number | area | question | stage | red | yellow):
${rows}

NARROW SECTORS (pick 1 to 5 for "sectors"):
${NARROW.join(', ')}

SPECIAL (name | question | counts | does not count):
${SPECIAL.map((r) => `${r[0]} | ${r[1]} | ${r[2]} | ${r[3]}`).join('\n')}`;
}

// Firm suggestions, step 1 (claude/plans/firm-suggestions.md). What the new picker is asked for, from the assembled report.
export function pickArgs(report, country, id) {
  const co = (report && report.company) || {};
  const sc = stageCheck(co.stage, co.traction);
  return { sc, args: { p_stage: pickStage(sc), p_sectors: co.sectors && co.sectors.length ? co.sectors : [co.sector || 'Other'], p_country: country || co.country || null,
    p_competitors: ((report && report.competitors_named) || []).slice(0, 10), p_competitor_sites: ((report && report.competitor_sites) || []).slice(0, 10),   // the picker checks 10
    p_ask: co.ask_usd || null, p_report: id || null } };
}
// The report with the new picker's answer: how we read the deck, the two checks, the next step and the firms in their slots.
// Reports made before this keep what they have; only new reports carry v: 3.
export function withPicks(report, answer, sc) {
  const r = report && typeof report === 'object' ? report : {};
  const co = r.company || {}, deck = r.scores ? r.scores.deck : null, ready = readyOf(r.scores);
  const stage = pickStage(sc);
  const ask = askCheck(co.ask_usd, answer && answer.ask_rounds);
  const { firms, wider } = arrange(answer, { ready, groups: deck == null || deck >= GROUPS_AT, stage, ask: co.ask_usd });
  const next = nextStep(deck, sc, ask, redsLeft(r), barOf(r.scores));
  const out = { ...r, v: 3,
    read: { story: co.story || co.one_line || '', blurb: co.blurb || '', stage_claimed: sc.claimed, stage_stated: !!co.stage_stated, stage_read: sc.reads, country: co.country || null,
      country_from: co.country_from || null, sectors: co.sectors && co.sectors.length ? co.sectors : [], ask_usd: co.ask_usd || null },
    checks: { ask, stage: sc.differs ? { claimed: sc.claimed, reads: sc.reads, why: sc.why } : null },
    next, wider,
    firms: firms.map((f) => ({ ...f, say: sayTo(f, stage, (f.sectors || [])[0] || co.sector, ready), marks: marksOf(f) })),
    then: [] };
  if (ready && isOutstanding(deck, co.traction, r.special)) {
    const q = new URLSearchParams({ sectors: (out.read.sectors.length ? out.read.sectors : [co.sector]).join('|'), stages: stage });
    out.outstanding = { link: '/investors/?' + q.toString().replace(/%7C/g, '|'), latest: (answer && Array.isArray(answer.latest) ? answer.latest : []).slice(0, 5) };
  }
  return out;
}
