// The five-part deck score (docs/deck-research/03_scoring.md, 04_feedback.md). Invented decks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { signalsOf, greensOf, capFor, floorFor, partsOf, score5, softer, summaryOf, raiseLine, caseOf, onUniversityList, SUMMARY_CASE } from './score5.js';
import { assemble, redsLeft } from './rules.js';
import { nextStep, readyOf, barOf } from './pick.js';
import { scoreRules } from '../_report/job.js';
import { weightsFor } from '../_report/view_rules.js';

const pts = (o) => Object.entries(o).flatMap(([area, list]) => list.map((score) => ({ area, score })));
const sig = (o = {}) => signalsOf({ founder: o.founder || [], traction: o.traction || {}, moat: o.moat || {}, angels: o.angels || '', booming: o.booming || '', biggest_fix: o.fix || '' });
const MID = { 'Founders and team': [6], Problem: [6], Market: [6], Competition: [6], Traction: [6], 'Go-to-market': [6] };

test('weights by stage: the team counts double at pre-seed; traction and moat double at seed', () => {
  assert.deepEqual(weightsFor('Pre-seed'), { team: 2, idea: 1, moat: 1, competition: 1, traction: 1 });
  assert.deepEqual(weightsFor('Seed'), { team: 1.5, idea: 1, moat: 2, competition: 1, traction: 2 });
});

test('a part is the average of its points; a merged part is the average of its two halves; a silent part has no number', () => {
  const p = partsOf(pts({ 'Founders and team': [8, 4], Problem: [8, 8], Market: [4], Traction: [9], 'Go-to-market': [5, 7], 'Deck itself': [1, 1, 1] }), sig({ moat: { usp: 'Half the price', kinds: ['own data'], evidence: 'Slide 6' } }));
  assert.deepEqual(p, { team: 6, idea: 6, moat: 9, competition: null, traction: 7.5 });   // idea = (8 + 4) / 2; traction = (9 + 6) / 2; "Deck itself" is not a part
  assert.equal(partsOf(pts({ Problem: [5] }), sig({ moat: { usp: 'Clear' } })).moat, 6);   // one of the two checks
  assert.equal(partsOf(pts({ Problem: [5] }), sig()).moat, 3);                             // neither
  assert.equal(partsOf(pts({ Problem: [5] }), null).moat, null);                           // the reading gave no signals at all
});

test('team: a regular team stops at 9; an edge lets it reach 10', () => {
  const top = pts({ 'Founders and team': [10, 10] });
  assert.equal(partsOf(top, sig()).team, 9);
  assert.equal(partsOf(top, sig({ founder: [{ kind: 'exit', evidence: 'Sold Lunch Co to Big Co in 2021' }] })).team, 10);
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
  const high = pts({ 'Founders and team': [9], Problem: [9], Market: [9], Competition: [9], Traction: [9], 'Go-to-market': [9] }), s = sig({ moat: { usp: 'x', kinds: ['own data'], evidence: 'y' } });
  assert.equal(score5(high, 0, 'Seed', s).deck, 9); assert.equal(score5(high, 1, 'Seed', s).deck, 7.5); assert.equal(score5(high, 3, 'Seed', s).deck, 5.5);
  assert.equal(score5(pts(MID), 1, 'Seed', sig()).deck, 5.2);   // under the cap the score is the plain average: (6x1.5 + 6 + 3x2 + 6 + 6x2) / 7.5
});

test('super-green flags cancel red flags before the cap; the red flags are still counted as shown', () => {
  const exit = sig({ founder: [{ kind: 'exit', evidence: 'Sold Lunch Co' }], moat: { usp: 'x', kinds: ['own data'], evidence: 'y' } });
  assert.deepEqual(greensOf(exit), [{ flag: 'Founder exit', cancels: 2 }]);
  const r = score5(pts({ Problem: [9], Market: [9] }), 2, 'Seed', sig({ founder: [{ kind: 'niche', evidence: '12 years running kitchens' }, { kind: 'repeat_raise', evidence: 'Raised $3M for Lunch Co' }], moat: { usp: 'x', kinds: ['own data'], evidence: 'y' } }));
  assert.equal(r.reds, 2); assert.equal(r.reds_cancelled, 2); assert.equal(r.reds_left, 0); assert.equal(r.cap, null); assert.equal(r.deck, 9); assert.equal(r.verdict, 'Ready to send.');
});

test('floors lift the score after the cap: 9.5 founders and traction together, 9.0 massive users, 8.5 one super-impressive signal', () => {
  const f = [{ kind: 'top_company', evidence: 'Eight years at Google' }];
  assert.equal(floorFor(sig({ founder: f, traction: { level: 'strong', evidence: '40,000 paying users' } })), 9.5);
  assert.equal(floorFor(sig({ traction: { level: 'strong', evidence: '175,000 registered creatives', registered_users: 175000 } })), 9);
  assert.equal(floorFor(sig({ founder: f })), 8.5); assert.equal(floorFor(sig({ traction: { level: 'strong', evidence: '2,000 users' } })), 0);
  assert.equal(floorFor(sig({ founder: [{ kind: 'niche', evidence: '10 years in the field' }] })), 0);   // niche experience cancels a red; it is not a floor
  const r = score5(pts(MID), 6, 'Seed', sig({ founder: f, traction: { level: 'strong', evidence: '40,000 paying users' } }));
  assert.equal(r.deck, 9.5); assert.equal(r.reds_left, 3); assert.equal(r.verdict, 'Fix 3 things first.'); assert.equal(r.ready, false);   // the red flags left still block "Ready"
});

test('verdict bands: Ready 7.0 or more with no red flag left; Almost ready 5.0 to 6.9; Not ready yet below 5.0', () => {
  const at = (n) => score5(pts({ Problem: [n], Market: [n], 'Founders and team': [n], Competition: [n], Traction: [n], 'Go-to-market': [n] }), 0, 'Pre-seed', null);
  assert.equal(at(7).verdict, 'Ready to send.'); assert.equal(at(6.9).verdict, 'Almost ready.'); assert.equal(at(5).verdict, 'Almost ready.'); assert.equal(at(4.9).verdict, 'Not ready yet.');
  assert.equal(score5([], 0, 'Seed', null).deck, null);
});

test('the reading under the new rules: a missing thing and a long deck are never red', () => {
  assert.ok(softer({ n: 40, level: 'red', where: 'Not in the deck' })); assert.ok(softer({ n: 1, level: 'red', where: 'Whole deck' }));
  assert.ok(!softer({ n: 40, level: 'red', where: 'Slide 6' })); assert.ok(!softer({ n: 40, level: 'yellow', where: 'Not in the deck' }));
});

test('assemble: old scoring unless asked; with the five-part rules the report saves the parts, the weights, the pieces of the summary', () => {
  const model = { company: { name: 'Acme', stage: 'Seed', sector: 'Fintech', ask_usd: 2e6 },
    flags: [{ n: 89, level: 'red', what: 'No market size given', where: 'Not in the deck' }, { n: 107, level: 'red', what: 'Two revenue figures disagree', where: 'Slide 7' }],
    strengths: [{ n: 60, what: 'Clear problem', where: 'Slide 2' }],
    signals: { founder: [{ kind: 'top_company', evidence: 'Six years at Google' }], traction: { level: 'none' }, moat: { usp: 'Half the price of the incumbent', kinds: [], evidence: '' }, biggest_fix: 'Make the two revenue figures agree' } };
  const old = assemble(model, null);
  assert.equal(old.scores.rules, undefined); assert.equal(old.reds.length, 2); assert.equal(old.signals, undefined); assert.ok(old.scores.deck <= 7);
  const r = assemble(model, null, { rules: 5 });
  assert.equal(r.scores.rules, 5); assert.equal(r.reds.length, 1); assert.equal(r.yellows.length, 1);   // the missing market size became an improvement
  assert.deepEqual(Object.keys(r.scores.areas), ['team', 'idea', 'moat', 'competition', 'traction']); assert.deepEqual(r.scores.weights, weightsFor('Seed'));
  assert.equal(r.scores.reds_cancelled, 1); assert.equal(r.scores.reds_left, 0); assert.equal(r.scores.floor, 8.5); assert.ok(r.scores.deck >= 8.5);
  assert.deepEqual(r.summary_parts, { case: 'founder', niche: false, fix: 'Make the two revenue figures agree' });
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
