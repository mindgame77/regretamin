import test from 'node:test';
import assert from 'node:assert/strict';
import { PICK, rotate, arrange, askCheck, stageCheck, pickStage, nextStep, reasonsOf, narrowOf, isOutstanding, logRows, splitPicks, openPicks, FREE_FIRMS } from './pick.js';
import { withPicks, pickArgs } from './rules.js';

const F = (slug, score, extra = {}) => ({ slug, name: slug.toUpperCase(), match: 'narrow', score, sectors: ['Fintech'], n24: 10, n24_sector: 5, n12: 4, ever: true, ...extra });

test('rotation: a clear best match keeps its place, close-scored firms swap by how often they were shown', () => {
  const list = [F('best', 60), F('b', 40, { shown_30d: 5 }), F('c', 38, { shown_30d: 0 }), F('d', 37, { shown_30d: 2 }), F('e', 10)].map((f) => ({ ...f, pts: f.score }));
  assert.deepEqual(rotate(list, 10).map((f) => f.slug), ['best', 'c', 'd', 'b', 'e']);
  // the best was in the top slots of the last deck, but it is clearly ahead (outside the margin): it keeps its place
  const again = list.map((f) => (f.slug === 'best' ? { ...f, last_top: true, shown_30d: 99 } : f));
  assert.equal(rotate(again, 10)[0].slug, 'best');
});

test('rotation: the cap moves a close firm out of the top slots, never off the list', () => {
  const list = [F('a', 50, { last_top: true }), F('b', 48), F('c', 47), F('d', 46), F('e', 45.5)].map((f) => ({ ...f, pts: f.score }));
  const out = rotate(list, 10).map((f) => f.slug);
  assert.equal(out.length, 5); assert.equal(out[out.length - 1], 'a');
  // over 100 decks in 30 days the cap is 3%: 4 top slots out of 120 decks is above it
  const many = [F('a', 50, { top_30d: 4 }), F('b', 49, { top_30d: 3 })].map((f) => ({ ...f, pts: f.score }));
  assert.deepEqual(rotate(many, 120).map((f) => f.slug), ['b', 'a']);
  assert.deepEqual(rotate(many, 50).map((f) => f.slug), ['a', 'b']);   // under 100 decks only "two decks in a row" counts
});

test('slots: deck 8+ gets 1 best, 3 strong, then the rest; under 8 every firm is "aim"', () => {
  const ans = { decks_30d: 0, firms: [60, 50, 40, 30, 20, 10, 9, 8, 7].map((s, i) => F('f' + i, s)) };
  const hi = arrange(ans, { ready: true, stage: 'Seed' }).firms;
  assert.deepEqual(hi.map((f) => f.tier), ['best', 'strong', 'strong', 'strong', 'rest', 'rest', 'rest', 'rest']);
  const lo = arrange(ans, { ready: false, stage: 'Seed' }).firms;
  assert.equal(lo.length, PICK.AIM_SHOWN); assert.ok(lo.every((f) => f.tier === 'aim'));
});

test('wider match fills up to 5 and is marked; it never pads past 5', () => {
  const ans = { firms: [F('n1', 50), F('n2', 40), F('w1', 30, { match: 'wider' }), F('w2', 20, { match: 'wider' }), F('w3', 10, { match: 'wider' }), F('w4', 9, { match: 'wider' })] };
  const r = arrange(ans, { ready: true, stage: 'Seed' });
  assert.equal(r.wider, true); assert.equal(r.firms.length, 5);
  assert.deepEqual(r.firms.map((f) => f.match), ['narrow', 'narrow', 'wider', 'wider', 'wider']);
  assert.match(r.firms[2].reasons[0].text, /^Wider match/);
  const full = arrange({ firms: [1, 2, 3, 4, 5].map((i) => F('n' + i, 50 - i)).concat([F('w', 99, { match: 'wider' })]) }, { ready: true });
  assert.ok(full.firms.every((f) => f.match === 'narrow'));
});

test('a firm that stopped in the sector is shown for feedback only, never best or strong', () => {
  const ans = { firms: [F('stop', 90, { feedback_only: true, stopped: ['Fintech'] }), ...[50, 40, 30, 20, 10].map((s, i) => F('f' + i, s))] };
  const r = arrange(ans, { ready: true }).firms;
  assert.notEqual(r[0].slug, 'stop'); assert.equal(r[r.length - 1].tier, 'feedback');
  assert.ok(r[r.length - 1].reasons.some((x) => /ask for feedback, not money/i.test(x.text)));
  assert.ok(!arrange(ans, { ready: false }).firms.some((f) => f.slug === 'stop'));
});

test('a never-suggested firm gets a small boost', () => {
  const r = arrange({ firms: [F('old', 50), F('new', 48, { ever: false })] }, { ready: true }).firms;
  assert.equal(r[0].slug, 'new');
});

test('ask check: plain words both ways, silent when the deck names no amount or amounts are thin', () => {
  const rounds = { n: 20, lo: 1e6, hi: 2e6 };
  assert.equal(askCheck(3e5, rounds).text, "You're asking $300k. Firms that invest in companies like yours usually do rounds of $1M to $2M. Your ask is too low for them.");
  assert.equal(askCheck(8e6, rounds).verdict, 'high');
  assert.equal(askCheck(1.5e6, rounds).verdict, 'ok'); assert.equal(askCheck(1.5e6, rounds).text, null);
  assert.equal(askCheck(null, rounds), null); assert.equal(askCheck(3e5, { n: 5, lo: 1e6, hi: 2e6 }), null); assert.equal(askCheck(3e5, null), null);
});

test('stage check: claims seed with no revenue and no users reads as pre-seed; idea means a VC is not the next step', () => {
  const s = stageCheck('Seed', { users: 0, mrr_usd: null, product_live: true });
  assert.deepEqual([s.reads, s.differs], ['Pre-seed', true]); assert.equal(pickStage(s), 'Pre-seed');
  assert.equal(stageCheck('Seed', { users: 4000 }).differs, false);
  assert.equal(stageCheck('Pre-seed', { mrr_usd: 60000 }).reads, 'Seed');
  const idea = stageCheck('Pre-seed', { product_live: false, users: 0, mrr_usd: 0, full_time_team: 0 });
  assert.equal(idea.reads, 'Idea'); assert.equal(pickStage(idea), 'Pre-seed');
  assert.equal(nextStep(9, idea, null).kind, 'not_vc');
  assert.equal(stageCheck('Pre-seed', {}).differs, false);   // nothing known: no rule fires
});

test('next step: exactly one of three', () => {
  const fine = { reads: 'Seed', differs: false };
  assert.equal(nextStep(9, fine, { verdict: 'ok' }).kind, 'pitch');
  assert.equal(nextStep(7, fine, null).kind, 'fix');
  assert.equal(nextStep(9, fine, { verdict: 'low' }).kind, 'fix');
  assert.equal(nextStep(9, { reads: 'Pre-seed', differs: true }, null).kind, 'fix');
});

test('reasons are plain words: sectors, country, same model elsewhere, round fit, signals', () => {
  const r = reasonsOf(F('x', 50, { sectors: ['Fintech', 'Payments'], geo: 'country', n_country: 3, hq_same: true, elsewhere: [{ name: 'Nubank', country: 'BR' }],
    rounds: { n: 9, lo: 1e6, hi: 3e6 }, signals: ['lead', 'top'], stage_pct: 40 }), 'Seed', 2e6).map((x) => x.text);
  assert.equal(r[0], 'Invests in Fintech and Payments: 5 of its 10 deals in the last 2 years.');
  assert.ok(r.includes('Invested in your country: 3 startups, and it is based there.'));
  assert.ok(r.includes('Same model elsewhere: it backed Nubank in Brazil.'));
  assert.ok(r.includes('Your ask fits the rounds it usually joins ($1M to $3M).'));
  assert.ok(r.includes('Often leads rounds.'));
});

test('narrow sectors: 1 to 5 from the fixed list, unknown names dropped', () => {
  assert.deepEqual(narrowOf(['fintech', 'Payments', 'Nonsense', 'Fintech', 'Wealth', 'Insurtech', 'Crypto', 'Other']), ['Fintech', 'Payments', 'Wealth', 'Insurtech', 'Crypto']);
  assert.deepEqual(narrowOf(['Other']), ['Other']);
});

test('outstanding: top score with real traction or a well-known employer or university', () => {
  assert.equal(isOutstanding(9, { paying_customers: 12 }, []), true);
  assert.equal(isOutstanding(9, {}, [{ kind: 'University' }]), true);
  assert.equal(isOutstanding(9, {}, []), false); assert.equal(isOutstanding(8, { mrr_usd: 1e5 }, []), false);
});

test('withPicks: the report carries how we read it, the checks, the next step and no Pitch tier under 8', () => {
  const report = { v: 2, company: { stage: 'Seed', sector: 'Fintech', sectors: ['Payments'], story: 'S.', ask_usd: 3e5, country: 'US', traction: { users: 200 } }, scores: { deck: 6 }, competitors_named: ['Stripe'], special: [] };
  const { sc, args } = pickArgs(report, null, 'id1');
  assert.deepEqual(args.p_sectors, ['Payments']); assert.equal(args.p_country, 'US'); assert.deepEqual(args.p_competitors, ['Stripe']); assert.equal(args.p_stage, 'Seed');
  const out = withPicks(report, { firms: [F('a', 50)], ask_rounds: { n: 20, lo: 1e6, hi: 2e6 }, latest: [] }, sc);
  assert.equal(out.v, 3); assert.equal(out.next.kind, 'fix'); assert.equal(out.checks.ask.verdict, 'low');
  assert.equal(out.read.story, 'S.'); assert.deepEqual(out.read.sectors, ['Payments']);
  assert.ok(out.firms.every((f) => f.tier === 'aim')); assert.equal(out.outstanding, undefined);
  const top = withPicks({ ...report, scores: { deck: 10 }, company: { ...report.company, ask_usd: 1.5e6, traction: { users: 5000 } } },
    { firms: [F('a', 50)], ask_rounds: { n: 20, lo: 1e6, hi: 2e6 }, latest: [{ slug: 'z', name: 'Z' }] }, sc);
  assert.equal(top.next.kind, 'pitch'); assert.equal(top.firms[0].tier, 'best');
  assert.equal(top.outstanding.link, '/investors/?sectors=Payments&stages=Seed');
  assert.deepEqual(logRows(top.firms), [{ slug: 'a', position: 1, tier: 'best', match: 'narrow', score: 50 }]);
});

test('paid split: the report keeps 2 firms and a count; the outstanding list and the rest open with the research', () => {
  const full = { v: 3, wider: true, outstanding: { link: '/investors/', latest: [{ slug: 'z', name: 'Z' }] },
    firms: ['a', 'b', 'c', 'd', 'e', 'f'].map((s, i) => ({ slug: s, name: s.toUpperCase(), position: i + 1, match: i > 3 ? 'wider' : 'narrow' })) };
  const { report, picks } = splitPicks(full);
  assert.equal(FREE_FIRMS, 2);
  assert.deepEqual(report.firms.map((f) => f.slug), ['a', 'b']); assert.equal(report.firms_more, 4);
  assert.equal(report.outstanding, undefined); assert.equal(report.wider, false);
  assert.ok(!JSON.stringify(report).includes('"c"') && !JSON.stringify(report).includes('"Z"'));
  assert.equal(picks.firms.length, 6); assert.equal(picks.outstanding.latest[0].name, 'Z');
  const opened = openPicks(report, picks);
  assert.equal(opened.firms.length, 6); assert.equal(opened.firms_more, undefined); assert.equal(opened.outstanding.link, '/investors/'); assert.equal(opened.wider, true);
  assert.equal(openPicks(report, null), report);   // nothing opened: the report stays as it was
});

test('long shots (founder, 29 Nov): never best, strong or rest, never counted toward five, last, in their own group', async () => {
  const { stageLine } = await import('./pick.js');
  const { recheckFirms } = await import('./recheck.js');
  // three usual narrow firms, two wider ones, and two long shots that score higher than all of them
  const firms = [F('a', 50, { n24_stage: 6 }), F('b', 45, { n24_stage: 5 }), F('c', 40, { n24_stage: 4 }),
    F('w1', 30, { match: 'wider', n24_stage: 3 }), F('w2', 29, { match: 'wider', n24_stage: 3 }), F('w3', 28, { match: 'wider', n24_stage: 3 }),
    F('accel', 90, { long_shot: true, n24: 153, n24_stage: 2 }), F('greylock', 80, { long_shot: true, n24: 66, n24_stage: 0 })];
  const out = arrange({ firms, decks_30d: 1 }, { ready: true, stage: 'Pre-seed' });
  assert.deepEqual(out.firms.map((f) => [f.slug, f.tier]), [['a', 'best'], ['b', 'strong'], ['c', 'strong'], ['w1', 'strong'], ['w2', 'rest'],
    ['accel', 'long'], ['greylock', 'long']]);                                     // the five are filled from the wider match first
  assert.equal(out.wider, true);
  assert.equal(out.firms[5].reasons[1].k, 'long');
  assert.equal(out.firms[5].reasons[1].text, 'Not what it usually does: 2 of its 153 deals in the last 2 years were pre-seed.');
  assert.equal(stageLine({ n24: 7, n24_stage: 1 }, 'Pre-seed'), '1 of its 7 deals in the last 2 years was pre-seed.');
  assert.equal(stageLine({ n24: 7, stage_pct: 14 }, 'Pre-seed'), '14% of its recent deals are at pre-seed.');   // older answers
  // the research re-check keeps them last, after the held and feedback firms
  const re = recheckFirms([{ ...F('a', 50), tier: 'best' }], { firms, conflicts: {}, latest: [] }, { scores: { deck: 9 }, company: { stage: 'Pre-seed' } }, stageCheck('Pre-seed', {}));
  assert.deepEqual(re.firms.slice(-2).map((f) => f.tier), ['long', 'long']);
  assert.ok(re.firms.slice(0, -2).every((f) => f.tier !== 'long'));
});

test('"Invested in your country" is left out for a US founder and a US firm, kept everywhere else (PM, 29 Nov)', () => {
  const us = F('krew', 70, { geo: 'country', n_country: 22, n24_country: 14, hq_same: true, country: 'US' });
  const has = (f, c) => reasonsOf(f, 'Pre-seed', null, c).some((x) => x.k === 'country');
  assert.equal(has(us, 'US'), false);                                              // US founder, US firm: no line
  assert.equal(has({ ...us, country: 'GB', hq_same: false }, 'US'), true);          // US founder, firm based elsewhere: kept
  assert.equal(has({ ...us, country: 'UA' }, 'UA'), true);                          // any other country: kept
  assert.equal(reasonsOf({ ...us, country: 'UA' }, 'Pre-seed', null, 'UA').find((x) => x.k === 'country').text,
    'Invested in your country: 14 startups in the last 2 years, and it is based there.');   // the 2-year count, like every figure
});

test('what to say uses the same 2-year, exact-stage count as the rest of the report', async () => {
  const { sayTo } = await import('./rules.js');
  assert.equal(sayTo({ n24_fit: 3, fit: 12 }, 'Pre-seed', 'AI agents'), 'It backed 3 pre-seed startups in your field in the last 2 years. Tell them why yours should be the next one.');
  assert.match(sayTo({ fit: 12 }, 'Pre-seed', 'AI agents'), /12 pre-seed startups in your field in the last 12 months/);   // older answers
});
