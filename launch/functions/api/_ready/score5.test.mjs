// The five-part deck score (docs/deck-research/03_scoring.md, 04_feedback.md). Invented decks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { signalsOf, mergeSignals, readParts, greensOf, capFor, floorFor, partsOf, score5, softer, summaryOf, raiseLine, caseOf, onUniversityList, SUMMARY_CASE } from './score5.js';
import { assemble, rescore, redsLeft } from './rules.js';
import { nextStep, readyOf, barOf } from './pick.js';
import { scoreRules } from '../_report/job.js';
import { weightsFor } from '../_report/view_rules.js';

const sig = (o = {}) => signalsOf({ founder: o.founder || [], traction: o.traction || {}, moat: o.moat || {}, angels: o.angels || '', booming: o.booming || '', biggest_fix: o.fix || '' });
const all = (n) => ({ team: n, idea: n, competition: n, traction: n });
const MOAT = { usp: 'Half the price of the incumbent', kinds: ['own data'], evidence: 'Slide 6' };

test('weights by stage: the team counts double at pre-seed; traction and moat double at seed', () => {
  assert.deepEqual(weightsFor('Pre-seed'), { team: 2, idea: 1, moat: 1, competition: 1, traction: 1 });
  assert.deepEqual(weightsFor('Seed'), { team: 1.5, idea: 1, moat: 2, competition: 1, traction: 2 });
});

test('each part is scored as a whole by the reading (never an average of comments); a silent part has no number; moat is 9, 6 or 5', () => {
  assert.deepEqual(partsOf({ team: 6, idea: 6.34, competition: null, traction: '7.5', deck: 2 }, sig({ moat: MOAT })), { team: 6, idea: 6.3, moat: 9, competition: null, traction: 7.5 });
  assert.equal(partsOf(all(5), sig({ moat: { usp: 'Clear' } })).moat, 6);   // one of the two checks
  assert.equal(partsOf(all(5), sig()).moat, 5);                            // neither: a yellow with a tip, never a red-level score
  assert.equal(partsOf(all(5), null).moat, null);                          // the reading gave no signals at all
  assert.deepEqual(readParts({ team: 0, idea: 11, competition: 'x' }), { team: null, idea: null, competition: null, traction: null });
});

test('team: a regular team stops at 9; an edge lets it reach 10', () => {
  assert.equal(partsOf(all(10), sig()).team, 9);
  assert.equal(partsOf(all(10), sig({ founder: [{ kind: 'exit', evidence: 'Sold Lunch Co to Big Co in 2021' }] })).team, 10);
});

test('signals count only with evidence, and a top university only when it is on the list', () => {
  const s = signalsOf({ founder: [{ kind: 'exit', evidence: '' }, { kind: 'top_university', evidence: 'PhD, Alpha University' }, { kind: 'top_university', evidence: 'MSc at ETH Zurich' }, { kind: 'wizard', evidence: 'x' }],
    traction: { level: 'strong', evidence: '' }, moat: { kinds: ['own data', 'vibes'], evidence: '' } });
  assert.deepEqual(s.founder.map((f) => f.kind), ['top_university']); assert.equal(s.traction.level, 'none'); assert.deepEqual(s.moat.kinds, []);
  assert.ok(onUniversityList('Harvard Business School')); assert.ok(!onUniversityList('London Business School'));
  assert.equal(signalsOf(null), null);
});

test('the cap: 1 red 7.5, 2 reds 6.5, 3 or 4 reds 5.5, 5 or more 4.5; a ceiling, not a squeeze', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(capFor), [10, 7.5, 6.5, 5.5, 5.5, 4.5, 4.5]);
  const s = sig({ moat: MOAT });
  assert.equal(score5(all(9), 0, 'Seed', s).deck, 9); assert.equal(score5(all(9), 1, 'Seed', s).deck, 7.5); assert.equal(score5(all(9), 3, 'Seed', s).deck, 5.5);
  assert.equal(score5(all(6), 1, 'Seed', sig()).deck, 5.7);   // under the cap the score is the weighted average: (6x1.5 + 6 + 5x2 + 6 + 6x2) / 7.5
  assert.equal(score5({ team: 8, idea: 6, competition: 5, traction: 4 }, 0, 'Pre-seed', sig()).deck, 6);   // pre-seed: (8x2 + 6 + 5 + 5 + 4) / 6
});

test('super-green flags cancel red flags before the cap; the red flags are still counted as shown', () => {
  assert.deepEqual(greensOf(sig({ founder: [{ kind: 'exit', evidence: 'Sold Lunch Co' }] })), [{ flag: 'Founder exit', cancels: 2 }]);
  const r = score5(all(9), 2, 'Seed', sig({ founder: [{ kind: 'niche', evidence: '12 years running kitchens' }, { kind: 'repeat_raise', evidence: 'Raised $3M for Lunch Co' }], moat: MOAT }));
  assert.equal(r.reds, 2); assert.equal(r.reds_cancelled, 2); assert.equal(r.reds_left, 0); assert.equal(r.cap, null); assert.equal(r.deck, 9); assert.equal(r.verdict, 'Ready to send.');
});

test('floors lift the score after the cap: 9.5 founders and traction together, 9.0 massive users, 8.5 one super-impressive signal', () => {
  const f = [{ kind: 'top_company', evidence: 'Eight years at Google' }];
  const both = sig({ founder: f, traction: { level: 'strong', evidence: '40,000 paying users' } });
  assert.equal(floorFor(both), 8.5);   // founders and traction together are no longer 9.5 on their own (7 Dec 2026): the 8.5 floor stands
  assert.equal(floorFor(sig({ traction: { level: 'strong', evidence: '175,000 registered creatives', registered_users: 175000 } })), 9);
  assert.equal(floorFor(sig({ founder: f })), 8.5); assert.equal(floorFor(sig({ traction: { level: 'strong', evidence: '2,000 users' } })), 0);
  assert.equal(floorFor(sig({ founder: [{ kind: 'niche', evidence: '10 years in the field' }] })), 0);   // niche experience cancels a red; it is not a floor
  const r = score5(all(6), 9, 'Seed', sig({ founder: f, traction: { level: 'strong', evidence: '40,000 paying users' } }));
  assert.equal(r.deck, 8.5); assert.equal(r.reds_left, 6); assert.equal(r.verdict, 'Fix 6 things first.'); assert.equal(r.ready, false);   // red flags block the 9.5 floor; 8.5 still lifts
});

test('research is part of the score: the founder lookup and the traction check add signals, each with its page', () => {
  const research = { founders_before: [{ founder: 'Ann Lee', company: 'Lunch Co', outcome: 'Acquired', what: 'Bought by Big Co in 2021.', src: 'https://news.example/lunch' }, { founder: 'Bo Chen', company: 'Old Co', outcome: 'Shut down', what: 'Closed in 2019.', src: 'https://news.example/old' }],
    founder_facts: [{ founder: 'Bo Chen', kind: 'top_university', what: 'PhD at ETH Zurich', src: 'https://uni.example/bo' }, { founder: 'Bo Chen', kind: 'top_university', what: 'Studied at Alpha University', src: 'https://x.example' }, { founder: 'Ann Lee', kind: 'top_company', what: 'No page', src: '' }],
    traction_found: { registered_users: 250000, what: '250,000 sign-ups', src: 'https://news.example/users' } };
  const m = mergeSignals(sig({ traction: { level: 'strong', evidence: '40,000 users on slide 5' } }), research);
  assert.deepEqual(m.founder.map((f) => f.kind), ['exit', 'top_university']); assert.equal(m.traction.users, 250000);
  assert.deepEqual(m.founder.map((f) => f.checked), [true, true]); assert.equal(m.traction.checked, true);
  assert.equal(floorFor(m), 9);   // without the parts and the red-flag count the 9.5 floor is never given; 250,000 users is the 9.0 floor
  assert.equal(floorFor(m, { parts: { team: 8, traction: 8 }, reds: 0 }), 9.5);
  assert.equal(mergeSignals(sig(), { traction_found: { registered_users: 250000, what: 'x', src: '' } }).traction.users, null);   // no page: it does not count
  assert.deepEqual(mergeSignals(null, {}).founder, []);
  // booming industry: only from the research, with its page; it cancels one red flag and gives the summary its niche line
  const boom = mergeSignals(sig(), { industry_booming: { what: 'Funding in this field tripled this year.', src: 'https://news.example/boom' } });
  assert.ok(boom.booming); assert.deepEqual(greensOf(boom).map((g) => g.flag), ['Booming industry right now']);
  assert.equal(mergeSignals(sig(), { industry_booming: { what: 'It is hot.', src: '' } }).booming, '');
});

test('verdict bands: Ready 7.0 or more with no red flag left; Almost ready 5.0 to 6.9; Not ready yet below 5.0', () => {
  const at = (n) => score5(all(n), 0, 'Pre-seed', null);
  assert.equal(at(7).verdict, 'Ready to send.'); assert.equal(at(6.9).verdict, 'Almost ready.'); assert.equal(at(5).verdict, 'Almost ready.'); assert.equal(at(4.9).verdict, 'Not ready yet.');
  assert.equal(score5({}, 0, 'Seed', null).deck, null);
});

test('the reading under the new rules: a missing thing and a long deck are never red', () => {
  assert.ok(softer({ n: 40, level: 'red', where: 'Not in the deck' })); assert.ok(softer({ n: 1, level: 'red', where: 'Whole deck' }));
  assert.ok(!softer({ n: 40, level: 'red', where: 'Slide 6' })); assert.ok(!softer({ n: 40, level: 'yellow', where: 'Not in the deck' }));
});

test('assemble: old scoring unless asked; with the five-part rules the report saves the parts, the weights, the pieces of the summary', () => {
  const model = { company: { name: 'Acme', stage: 'Seed', sector: 'Fintech', ask_usd: 2e6 },
    flags: [{ n: 89, level: 'red', what: 'No market size given', where: 'Not in the deck' }, { n: 107, level: 'red', what: 'Two revenue figures disagree', where: 'Slide 7' }],
    strengths: [{ n: 60, what: 'Clear problem', where: 'Slide 2' }],
    signals: { founder: [{ kind: 'top_company', evidence: 'Six years at Google' }], traction: { level: 'none' }, moat: { usp: 'Half the price of the incumbent', kinds: [], evidence: '' }, parts: { team: 8, idea: 6, competition: 5, traction: 4 }, biggest_fix: 'Make the two revenue figures agree' } };
  const old = assemble(model, null);
  assert.equal(old.scores.rules, undefined); assert.equal(old.reds.length, 2); assert.equal(old.signals, undefined); assert.ok(old.scores.deck <= 7);
  const r = assemble(model, null, { rules: 5 });
  assert.equal(r.scores.rules, 5); assert.equal(r.reds.length, 1); assert.equal(r.yellows.length, 1);   // the missing market size became an improvement
  assert.deepEqual(Object.keys(r.scores.areas), ['team', 'idea', 'moat', 'competition', 'traction']); assert.deepEqual(r.scores.weights, weightsFor('Seed'));
  assert.equal(r.scores.reds_cancelled, 1); assert.equal(r.scores.reds_left, 0); assert.equal(r.scores.floor, 8.5); assert.ok(r.scores.deck >= 8.5);
  assert.deepEqual(r.summary_parts, { case: 'founder', niche: false, fix: 'Make the two revenue figures agree' });
  assert.deepEqual(r.scores.read, { team: 8, idea: 6, competition: 5, traction: 4 }); assert.equal(r.scores.base, 5.7); assert.equal(r.scores.researched, false);   // (8x1.5 + 6 + 6x2 + 5 + 4x2) / 7.5 = 5.73
  // the research finishes the score: a page shows 250,000 registered users and strong traction was already in the deck? no: only users, so the 9.0 floor
  const fin = rescore({ ...r, research: { traction_found: { registered_users: 250000, what: '250,000 sign-ups', src: 'https://news.example/users' } } });
  assert.equal(fin.scores.researched, true); assert.equal(fin.scores.floor, 9); assert.equal(fin.scores.deck, 9); assert.equal(fin.verdict, 'Ready to send.');
  assert.equal(rescore(old), old);   // a report on the old scoring is never touched
  assert.equal(redsLeft(r), 0); assert.equal(redsLeft(old), 2); assert.equal(barOf(r.scores), 7); assert.equal(barOf(old.scores), 8); assert.equal(readyOf(r.scores), true);
});

test('the next step uses the bar of 7 under the new rules, and 8 before', () => {
  assert.equal(nextStep(7.2, null, null, 0, 7).kind, 'pitch'); assert.equal(nextStep(7.2, null, null, 0).kind, 'fix');
  assert.equal(nextStep(6.5, null, null, 0, 7).text, 'Polish the yellow items to reach 7. Then pitch.'); assert.equal(nextStep(6.5, null, null, 0).text, 'Polish the yellow items to reach 8. Then pitch.');
  assert.equal(nextStep(9.5, null, null, 2, 7).kind, 'fix'); assert.equal(nextStep(4, null, null, 0, 7).text, 'Next step: fix these first. Then pitch the firms below.');
});

test('the summary: one case, the raise only when well off and with 8 rounds, the fix; never over 160; the raise goes first when it does not fit', () => {
  assert.equal(caseOf(sig()), 'neither'); assert.equal(caseOf(sig({ traction: { level: 'strong', evidence: '9,000 users' } })), 'traction');
  assert.equal(raiseLine(10e6, { n: 12, p50: 4e6 }), 'Your $10M ask is far above the usual $4M.'); assert.equal(raiseLine(1e6, { n: 12, p50: 4e6 }), 'Your $1M ask is far below the usual $4M.');
  assert.equal(raiseLine(7e6, { n: 12, p50: 4e6 }), ''); assert.equal(raiseLine(10e6, { n: 7, p50: 4e6 }), ''); assert.equal(raiseLine(null, { n: 12, p50: 4e6 }), '');
  const long = summaryOf({ case: 'neither', fix: 'Make the two revenue figures on slides 6 and 9 agree' }, 10e6, { n: 12, p50: 4e6 });
  assert.equal(long, SUMMARY_CASE.neither + ' Make the two revenue figures on slides 6 and 9 agree.'); assert.ok(long.length <= 160);
  assert.equal(summaryOf({ case: 'traction', fix: '' }, 2e6, { n: 3, p50: 4e6 }), 'Your numbers carry this raise.');
  assert.equal(summaryOf({ case: 'traction', niche: true, fix: '' }, null, null), 'Your numbers carry this raise. Your space is growing fast right now and investors are actively looking here.');
  assert.equal(summaryOf(null), null); assert.equal(summaryOf({ case: 'x' }), null);
  for (const c of Object.keys(SUMMARY_CASE)) assert.ok(summaryOf({ case: c, fix: 'x'.repeat(70) }, 10e6, { n: 9, p50: 1e6 }).length <= 160);
});

test('who gets the new rules: nobody unless SCORE_RULES says so', () => {
  assert.equal(scoreRules({}, { email: 'a@b.co' }), 0); assert.equal(scoreRules({ SCORE_RULES: 'off' }, { email: 'a@b.co' }), 0);
  assert.equal(scoreRules({ SCORE_RULES: 'new' }, { email: 'a@b.co' }), 5);
  assert.equal(scoreRules({ SCORE_RULES: 'A@b.co, c@d.co' }, { email: 'a@B.co' }), 5); assert.equal(scoreRules({ SCORE_RULES: 'c@d.co' }, { email: 'a@b.co' }), 0);
});

test('the research check: founder facts, registered users and a booming field count only with a page the search returned', async () => {
  const { founderFacts } = await import('../_report/job.js');
  const seen = (src) => (/^https:\/\/ok\.example\//.test(String(src || '')) ? src : '');
  const got = founderFacts({ founder_facts: [{ founder: 'Ann Lee', kind: 'top_company', what: 'Six years at Google', source: 'https://ok.example/ann' }, { founder: 'Bo Chen', kind: 'niche', what: 'x', source: 'https://made-up.example/bo' }, { founder: 'Bo Chen', kind: 'wizard', what: 'x', source: 'https://ok.example/b' }],
    traction_found: { registered_users: 250000, what: '250,000 sign-ups', source: 'https://ok.example/users' },
    industry_booming: { yes: true, what: 'Funding in this field tripled this year.', source: 'https://ok.example/boom' } }, null, seen);
  assert.deepEqual(got.facts.map((f) => f.founder + ':' + f.kind), ['Ann Lee:top_company']); assert.equal(got.traction.registered_users, 250000); assert.equal(got.booming.src, 'https://ok.example/boom');
  assert.equal(founderFacts({ industry_booming: { yes: true, what: 'Hot.', source: 'https://made-up.example/x' } }, null, seen).booming, null);
  assert.equal(founderFacts({ industry_booming: { yes: false, what: 'Flat.', source: 'https://ok.example/x' } }, null, seen).booming, null);
});


test('an advisor\'s achievement does not raise floors or super-greens (founder, 6 Dec 2026)', () => {
  const a = sig({ founder: [{ kind: 'exit', evidence: 'Michael Seibel, an advisor, sold Justin.tv' }] });
  assert.equal(a.founder.length, 0);
  assert.equal(floorFor(a), 0);
  assert.ok(!greensOf(a).some((g) => /exit/i.test(g.flag)));
  const m = mergeSignals(sig(), { founders_before: [{ founder: 'A mentor', company: 'OldCo', outcome: 'Acquired', what: 'The advisor sold OldCo.', src: 'https://x.example/a' }] });
  assert.ok(!m.founder.some((f) => f.kind === 'exit'));
});

test('the 9.5 floor needs all four: both signals, both parts at 7.5, no red flags, both checked by the research (founder, 7 Dec 2026)', async () => {
  const { stackedOk, founderChecked, tractionChecked, STACK_BAR } = await import('./score5.js');
  assert.equal(STACK_BAR, 7.5);
  const deck = sig({ founder: [{ kind: 'top_company', evidence: 'Eight years at Google' }], traction: { level: 'strong', evidence: '40,000 users on slide 5' } });
  const page = { founder_facts: [{ founder: 'Ann Lee', kind: 'top_company', what: 'Eight years at Google', src: 'https://news.example/ann' }],
    traction_found: { registered_users: 40000, what: '40,000 sign-ups', src: 'https://news.example/users' } };
  const ok = mergeSignals(deck, page), good = { team: 8, traction: 7.5 };
  assert.ok(founderChecked(ok) && tractionChecked(ok)); assert.equal(ok.founder.length, 1);   // the deck's own signal, now marked checked
  assert.equal(floorFor(ok, { parts: good, reds: 0 }), 9.5);
  // each condition on its own takes the 9.5 away; the 8.5 floor (a strong founder) still stands
  assert.equal(floorFor(ok, { parts: { team: 7.4, traction: 9 }, reds: 0 }), 8.5);    // team part under 7.5
  assert.equal(floorFor(ok, { parts: { team: 9, traction: 6.5 }, reds: 0 }), 8.5);    // traction part under 7.5
  assert.equal(floorFor(ok, { parts: { team: 9, traction: null }, reds: 0 }), 8.5);   // a part with no number
  assert.equal(floorFor(ok, { parts: good, reds: 1 }), 8.5);                          // one red flag
  assert.equal(floorFor(deck, { parts: good, reds: 0 }), 8.5);                        // nothing checked: the deck's claims alone
  assert.equal(floorFor(mergeSignals(deck, { founder_facts: page.founder_facts }), { parts: good, reds: 0 }), 8.5);    // traction not checked
  assert.equal(floorFor(mergeSignals(deck, { traction_found: page.traction_found }), { parts: good, reds: 0 }), 8.5);  // founder not checked
  assert.equal(floorFor(mergeSignals(deck, { ...page, founder_facts: [{ ...page.founder_facts[0], src: '' }] }), { parts: good, reds: 0 }), 8.5);   // a row with no page checks nothing
  assert.ok(!stackedOk(null, good, 0));
  // a red flag that a super-green flag cancelled still blocks the 9.5 (PR 687 let reds through)
  const read = { team: 9, idea: 8, competition: 8, traction: 9 };
  const withRed = score5(read, 1, 'Seed', ok); assert.equal(withRed.reds_left, 0); assert.equal(withRed.floor, 8.5); assert.ok(withRed.deck < 9.5);
  const clean = score5(read, 0, 'Seed', ok); assert.equal(clean.floor, 9.5); assert.equal(clean.deck, 9.5);
  // before the research is in, a deck never gets 9.5
  assert.equal(score5(read, 0, 'Seed', deck).floor, 8.5);
  // 9.0 and 8.5 are as they were
  assert.equal(floorFor(sig({ traction: { level: 'strong', evidence: '175,000 registered', registered_users: 175000 } }), { parts: good, reds: 3 }), 9);
  assert.equal(floorFor(sig({ founder: [{ kind: 'exit', evidence: 'Sold Lunch Co' }] }), { parts: { team: 3, traction: 2 }, reds: 5 }), 8.5);
});
