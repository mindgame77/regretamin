// The one-report job (POST /api/report, onboarding step 1): the small rules, kept apart from the handler so each can be tested.
import { CHECKLIST } from '../_ready/checklist.js';

export const PRICE = 25;                 // credits, taken once, kind 'full' (report_charge in the database decides the amount)
export const LIMITS = { competitors: 5, tried: 3 };   // the report's fixed sizes (build plan, "How each part of the report works")
export const STALE_MS = 4 * 60 * 1000;   // a run whose heartbeat is older than this is dead; the database uses the same 4 minutes

// ---- the private switch --------------------------------------------------------------------------------------------------------
// REPORT_ONE (a Cloudflare variable). Since the switch-on (founder, 3 Dec: live, nothing to set by hand) the report is OPEN when the
// variable is not set: unset, empty, "1" or "on" = every signed-in visitor. "0" or "off" = closed: the endpoints answer 404 and the home
// page shows "Reports are paused" (this is the pause button). Anything else is a comma-separated list of e-mail addresses that may use it.
export function switchState(env) {
  const v = String((env && env.REPORT_ONE) || '').trim().toLowerCase();
  if (v === '0' || v === 'off') return { on: false };
  if (!v || v === '1' || v === 'on') return { on: true, everyone: true };
  return { on: true, emails: v.split(/[\s,;]+/).filter(Boolean) };
}
// Which scoring a new report gets. SCORE_RULES (a Cloudflare variable): not set, empty, "old" or "off" = the scoring as it was.
// "new" or "on" = the five-part rules of 4 Dec 2026 for every new report. Anything else is a comma-separated list of e-mail addresses
// whose new reports get the five-part rules (so the founder can try it on his own account first). Old reports are never recalculated.
export function scoreRules(env, user) {
  const v = String((env && env.SCORE_RULES) || '').trim().toLowerCase();
  if (!v || v === 'old' || v === 'off' || v === '0') return 0;
  if (v === 'new' || v === 'on' || v === '1' || v === '5') return 5;
  const mail = String((user && user.email) || '').toLowerCase();
  return mail && v.split(/[\s,;]+/).filter(Boolean).includes(mail) ? 5 : 0;
}
export function mayUse(sw, user) {
  if (!sw.on) return false;
  if (sw.everyone) return true;
  const mail = String((user && user.email) || '').toLowerCase();
  return !!mail && sw.emails.includes(mail);
}

// ---- progress ------------------------------------------------------------------------------------------------------------------
// The reading screen shows seven lines (the words are placeholders; the ids below are the contract). The job knows only its real
// stages, so a stage names the lines it covers: while a stage runs the page may move through its lines, and the lines before it are
// done. Nothing here is a number the job did not read: the checklist size is the real length of the list the model answers against,
// and the firms count is how many candidates the picker really returned. A count that is not known is null, never a guess.
export const LINES = ['deck', 'claims', 'points', 'deals', 'firms', 'views', 'write'];
export const STAGES = {
  reading:  { from: 1, to: 3 },   // the deck read once, every claim, the checklist (one model call covers the three)
  matching: { from: 4, to: 5 },   // our deals and firms, the picker
  research: { from: 6, to: 6 },   // the web search for competitors and who tried before, and the firms checked again
  writing:  { from: 7, to: 7 },   // the charge, the quick steps, the save
};
export const POINTS = CHECKLIST.length;
export function progress(stage, counts = {}) {
  const s = STAGES[stage];
  if (!s) return { stage, lines: LINES.map((id) => ({ id, state: stage === 'done' ? 'done' : 'wait' })), counts: { points: POINTS, firms: null } };
  return {
    stage, span: [s.from, s.to],
    lines: LINES.map((id, i) => ({ id, state: i + 1 < s.from ? 'done' : i + 1 <= s.to ? 'now' : 'wait' })),
    counts: { points: POINTS, firms: Number.isInteger(counts.firms) ? counts.firms : null },
  };
}

// ---- failing clean -------------------------------------------------------------------------------------------------------------
// Two screens exist for a job that did not finish (build plan step 4; PM answer Q1.4): "could not read it" when the deck is the
// problem, "still working" when we are. The job sets the code; the page picks the screen from `screen`.
export function failScreen(code) {
  const c = String(code || '');
  if (/^(deck_missing|model_answer_unreadable|deck_unreadable)/.test(c)) return 'could_not_read';
  if (/^model_400/.test(c)) return 'could_not_read';   // the maker refused the file itself (password-protected, damaged, image only)
  return 'still_working';
}

// One retry of a part that failed (PM answer Q1.4: "retry the failed part once, then fail clean"). `part` returns { error } or a
// value. A credit problem is never retried (a second call cannot help); nor is a request the maker rejected as malformed.
export function retryable(error) {
  const e = String(error || '');
  if (/credit balance|quota|billing|model_no_credit/i.test(e)) return false;
  if (/^model_4(?!29)\d\d/.test(e)) return false;      // 400, 401, 403, 404 ...: the same request fails the same way (429 may pass)
  return true;
}
export async function once(part, wait = 2000, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let got = await part();
  if (got && got.error && retryable(got.error)) { await sleep(wait); const again = await part(); return { ...again, retried: true, firstError: got.error }; }
  return got;
}

// ---- the research, to the report's fixed sizes ---------------------------------------------------------------------------------
// buildResearch (shared with the old path, untouched) lists 5 to 7 competitors and up to 4 who tried before. The new report holds at
// most 5 and at most 3, and every "who tried" entry carries one of exactly three statuses and a source (vetted() already drops
// an entry without a source the search returned; it also empties `outcome` when the model wrote anything but the three).
export const STATUSES = ['Acquired', 'Changed direction', 'Shut down'];
export function limitResearch(research) {
  const r = research && typeof research === 'object' ? research : {};
  const comps = Array.isArray(r.competitors) ? r.competitors : [];
  const tried = Array.isArray(r.tried) ? r.tried : [];
  const withStatus = tried.filter((t) => t && STATUSES.includes(t.outcome) && t.src);
  const cutC = Math.max(0, comps.length - LIMITS.competitors), cutT = Math.max(0, withStatus.length - LIMITS.tried);
  return { ...r,
    competitors: comps.slice(0, LIMITS.competitors), competitors_more: 0,
    tried: withStatus.slice(0, LIMITS.tried).map((t) => ({ ...t, status: t.outcome })),
    limits: { competitors: LIMITS.competitors, tried: LIMITS.tried, competitors_cut: cutC + (Number(r.competitors_more) || 0), tried_cut: cutT, tried_no_status: tried.length - withStatus.length } };
}
// Added to the question the research asks (the shared prompt is not edited): the three statuses, and at most three.
export const TRIED_NOTE = `\n\nFor "tried_before": set "outcome" to exactly one of "Acquired", "Changed direction" or "Shut down", and leave the company out when none of the three is what the source says. Give at most 3 companies. For each also give "backers": the names of up to 5 of its investors, only the ones a page from your search results names; an empty list when no page names them. Never guess an investor.`;

// The founders' own history (founder, 3 Dec: a founder gave his LinkedIn, had sold a company, and the report neither looked it up nor
// showed it). LinkedIn itself cannot be opened; the research searches the web for the founders the deck names instead. Added to the
// question the research asks, like TRIED_NOTE; the shared prompt is not edited.
export const FOUNDER_OUTCOMES = ['Acquired', 'Went public', 'Raised money', 'Still running', 'Shut down'];
export function founderNote(linkedin) {
  const li = String(linkedin || '').trim().slice(0, 200);
  return `\n\nAlso look up the founders. The record's team slide names them${li ? `, and the founder gave this LinkedIn address (you cannot open it; it only tells you who the person is): ${li}` : ''}. Search every person the deck calls a founder (founder, co-founder, founding CEO and the like), with no limit on searches, and find the companies each built before and what became of each. Hired leaders (a CEO, CTO, VP or head of something who joined later and is not called a founder), advisors, board members, angels and other backers are not searched for founder facts. They may be named on the report as what they are; their own achievements never count as the founders'.`
    + ` Add a third list to your answer, "founders_before", one row for each company one of those founders built before, and only what a page from your search results reports:`
    + ` "founder" (the name); "role" (that person's title exactly as the deck writes it, for example "Co-founder & CEO"); "company"; "outcome" (exactly one of: ${FOUNDER_OUTCOMES.join(', ')});`
    + ` "what" (one sentence, 22 words or fewer, only what the page reports: who bought it and in which year, or what it raised; include the price or the amount ONLY when the page states it);`
    + ` "amount" (the price or the amount exactly as the page states it, for example "$100M"; "" when the page states none; never estimate, never use a figure from the deck);`
    + ` "source" (the address of that page, copied exactly from your search results).`
    + ` Leave a row out when you are not sure the page is about the same person. [] when you found nothing. The rule "facts about companies only, no opinions about people" still holds.`;
}
// The five-part rules (4 Dec 2026): the research also checks what lifts a score: where the founders studied and worked, and how many
// registered users the company has. Asked only for a report on the new rules. Every row needs a page the search returned.
export const FOUNDER_FACT_KINDS = ['education', 'past_employer', 'top_university', 'top_company', 'known_product', 'niche'];   // education and past_employer are shown under the founder's name (6 Dec 2026) and are not scored
export const SCORE_NOTE = ` Also add "founder_facts": for every person the deck calls a founder (never a hired leader who is not called a founder, and never an advisor, board member, angel or other backer, even when the person is famous), one row for each thing a page from your search results reports:`
  + ` "founder" (the name); "role" (that person's title exactly as the deck writes it); "kind" (exactly one of: "education" for each school attended; "past_employer" for each employer;`
  + ` "top_university" for a degree from a university everyone knows, with the university named exactly, in addition to its "education" row; "top_company" for a job at a company every investor knows, for example Google, with the company named;`
  + ` "known_product" for a senior role building a product people know, with the product named; "niche" for many years of specific experience in this exact field);`
  + ` "what" (for "education" or "past_employer": only the short school or employer name, for example "Harvard" or "Google"; for the other kinds: one sentence, 20 words or fewer, only what the page reports); "source" (the address of that page, copied exactly from your search results). Leave a row out when you are not sure it is the same person, or when no page gives it a source.`
  + ` And add "traction_found": {"registered_users": the number of registered or signed-up users a page reports for this company (never visitors or page views), or null; "what": one sentence; "source": the page}, or null when no page reports it.`
  + ` And add "industry_booming": {"yes": true only when recent pages from your search results show that THIS exact field (not a vague wider trend) is booming right now, for example a clear jump in funding or demand this year; "what": one sentence with the figure the page gives; "source": that page}. When the evidence is thin, set "yes" to false.`;
// Only people the deck calls founders get founder facts (founder, 7 Dec 2026). Each row carries the person's "role" as the deck writes
// it; a row whose role does not say founder (a hired CEO, a VP, an advisor) is dropped. A row with no role (asked before this rule) is kept.
export const calledFounder = (role) => /\bfounder|\bfounding\b/i.test(String(role || ''));
export const founderRow = (f) => !!f && (f.role == null || String(f.role).trim() === '' || calledFounder(f.role));
export function founderFacts(answer, seen, check) {
  const rows = (answer && Array.isArray(answer.founder_facts) ? answer.founder_facts : []).filter(founderRow);
  const cut = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  const facts = rows.map((f) => {
    const founder = cut(f && f.founder, 60), kind = cut(f && f.kind, 30).toLowerCase(), what = cut(f && f.what, 200);
    const src = founder ? check(f.source, founder, seen) : '';
    return founder && what && src && FOUNDER_FACT_KINDS.includes(kind) ? { founder, kind, what, src } : null;
  }).filter(Boolean).slice(0, 30);
  const t = answer && answer.traction_found && typeof answer.traction_found === 'object' ? answer.traction_found : null;
  const users = t && Number(t.registered_users) > 0 ? Math.round(Number(t.registered_users)) : null, tsrc = t && users ? check(t.source, cut(t.what, 60) || 'traction', seen) : '';
  // "Booming industry right now": only with a sentence and a page the search returned (docs/deck-research/03_scoring.md: thin evidence, not granted)
  const bo = answer && answer.industry_booming && typeof answer.industry_booming === 'object' ? answer.industry_booming : null;
  const bwhat = bo && bo.yes === true ? cut(bo.what, 200) : '', bsrc = bwhat ? check(bo.source, 'industry', seen) : '';
  return { facts, traction: users && tsrc ? { registered_users: users, what: cut(t.what, 200), src: tsrc } : null, booming: bwhat && bsrc ? { what: bwhat, src: bsrc } : null };
}
// What survives: a named founder and company, one of the fixed outcomes, a sentence, and a source the search really returned.
// `check` is research.js checkSource(src, name, seen).
export function foundersBefore(answer, seen, check) {
  const rows = (answer && Array.isArray(answer.founders_before) ? answer.founders_before : []).filter(founderRow);
  const cut = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  const names = new Set();
  return rows.map((f) => {
    const company = cut(f && f.company, 60), founder = cut(f && f.founder, 60), what = cut(f && f.what, 200);
    const outcome = FOUNDER_OUTCOMES.find((o) => o.toLowerCase() === cut(f && f.outcome, 30).toLowerCase()) || '';
    const src = company ? check(f.source, company, seen) : '';
    if (!company || !founder || !what || !outcome || !src || names.has(company.toLowerCase())) return null;
    names.add(company.toLowerCase());
    const amount = /\d/.test(cut(f.amount, 24)) ? cut(f.amount, 24) : '';
    return { founder, company, outcome, what, amount, src };
  }).filter(Boolean).slice(0, 12);
}

// ---- what a run needs from a saved row -----------------------------------------------------------------------------------------
export function jobOf(row) { return row && row.result && typeof row.result === 'object' && row.result.job && typeof row.result.job === 'object' ? row.result.job : null; }
export const isNewFlowDone = (row) => !!(row && row.status === 'done' && row.result && jobOf(row) && jobOf(row).kind === 'full');
export const isOldFlowDone = (row) => !!(row && row.status === 'done' && row.result && !(jobOf(row) && jobOf(row).kind === 'full'));
// The draft written right after the charge: what a second press finishes from, with no second charge and no second search.
export const draftOf = (row) => { const j = jobOf(row); return j && j.draft && j.draft.report && j.draft.work ? j.draft : null; };
