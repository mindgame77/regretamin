import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKLIST } from './checklist.js';
import { importance, score, marksOf, assemble, parseModelJson, systemPrompt, FROM_OUR_DATA, sayTo, READY_SCORE, reFirm, deckScore, redCeiling } from './rules.js';

test('the checklist holds the 216 questions of the sheet and one added since (217: proof is recent and from a trusted source)', () => {
  assert.equal(CHECKLIST.length, 217);
  assert.deepEqual(CHECKLIST.map((r) => r[0]), Array.from({ length: 217 }, (_, i) => i + 1));
  assert.equal(CHECKLIST[3][2], 'Is there one clear ask?');
});

test('importance is fixed: red 7 to 10, yellow 3 to 6, and follows the stage', () => {
  assert.equal(importance(4, 'red', 'Seed'), 10);          // no ask: critical
  assert.equal(importance(107, 'red', 'Seed'), 9);         // "we have no competitors": critical
  assert.equal(importance(51, 'red', 'Seed'), 8);          // an ordinary team-slide flag
  assert.ok(importance(120, 'red', 'Seed') > importance(120, 'red', 'Pre-seed') || importance(121, 'red', 'Seed') >= 9); // traction counts more at seed
  for (const r of CHECKLIST) for (const st of ['Pre-seed', 'Seed']) {
    const a = importance(r[0], 'red', st), b = importance(r[0], 'yellow', st);
    assert.ok(a >= 7 && a <= 10 && b >= 3 && b <= 6);
    assert.equal(a, importance(r[0], 'red', st));
  }
});

test('the same answers always give the same report', () => {
  const model = { company: { name: 'Example', stage: 'Seed', sector: 'Fintech', ask_usd: 3000000, slides: 19 },
    flags: [{ n: 89, level: 'red', what: 'Market size is 1% of a huge market', where: 'Slide 6', why: 'x', fix: 'y' }, { n: 4, level: 'red' },
      { n: 125, level: 'yellow', what: 'Cumulative chart' }, { n: 207, level: 'red' }, { n: 9999, level: 'red' }, { n: 4, level: 'red' }, { n: 1, level: 'red' }],
    lead_with: null };
  const a = assemble(model, { firms: [{ name: 'F', fit: 2, stage_pct: 80, sector_pct: 10, n90: 1 }], then: [] });
  assert.deepEqual(a, assemble(JSON.parse(JSON.stringify(model)), { firms: [{ name: 'F', fit: 2, stage_pct: 80, sector_pct: 10, n90: 1 }], then: [] }));
  assert.equal(a.verdict, 'Fix 2 things first.');
  assert.deepEqual(a.reds.map((f) => f.n), [4, 89]);       // most important first; unknown, repeated, our-data and other-stage rows dropped
  assert.equal(a.reds[0].what, 'No amount and no round named');
  assert.equal(a.yellows.length, 1);
  assert.equal(a.firms[0].say, 'Almost only first cheques. Keep the ask at seed size.');
  assert.equal(assemble({ company: { stage: 'Pre-seed' }, flags: [] }, null).verdict, 'Ready to send.');
});

test('the model is not asked what only our data can answer, and its answer is read out of any wrapping', () => {
  const p = systemPrompt();
  assert.ok(FROM_OUR_DATA.size === 9 && !/\n207 \| /.test(p) && /\n4 \| Deck itself \| Is there one clear ask\?/.test(p));
  assert.deepEqual(parseModelJson('Here it is:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(parseModelJson('no json'), null);
  assert.match(sayTo({ fit: 1, stage_pct: 10, sector_pct: 5, n90: 0 }, 'Seed', 'Fintech'), /1 seed startup in your field/);
});

test('scores run the other way: 10 is as good as it gets, a red flag is at the bottom', () => {
  assert.equal(score(4, 'red', 'Seed'), 1);                 // no ask
  assert.equal(score(107, 'red', 'Seed'), 2);
  assert.equal(score(0, 'lead', 'Seed'), 10);
  for (const st of ['Pre-seed', 'Seed']) for (const n of [1, 37, 89, 120, 160]) {
    const r = score(n, 'red', st), y = score(n, 'yellow', st), g = score(n, 'good', st);
    assert.ok(r >= 1 && r <= 4 && y >= 4 && y <= 7 && (g === 8 || g === 9) && r <= y && y < g);
  }
  const model = { company: { stage: 'Pre-seed' }, flags: [{ n: 4, level: 'red' }, { n: 125, level: 'yellow' }, { n: 51, level: 'yellow' }],
    strengths: [{ n: 37, what: 'Founders lived the problem', where: 'Slide 2', why: 'x' }, { n: 4, what: 'repeat of a flag' }, { n: 207, what: 'our data row' }, { n: 56, what: 'One named buyer', where: 'Slide 3' }],
    lead_with: { text: 'A founder sold a company in this field.', where: 'Slide 9' } };
  const a = assemble(model, null);
  assert.deepEqual(a.good.map((g) => g.n), [37, 56]);       // a row that is already a flag, and an our-data row, are dropped
  assert.equal(a.good[0].score, 9);
  assert.ok(a.scores.deck >= 1 && a.scores.deck <= 10 && a.scores.founders >= 7.5);   // founders: a strength, a long-bios note and the exceptional thing (7.7 to one decimal; was rounded to 8)
  assert.equal(assemble({ company: { stage: 'Seed' }, flags: [{ n: 4, level: 'red' }] }, null).scores.founders, null);  // nothing said about the founders
  assert.deepEqual(a.scores, assemble(JSON.parse(JSON.stringify(model)), null).scores);
  assert.match(systemPrompt(), /"strengths":\[\{"n":0/);
});

test('a firm gets a mark only for what is great about it', () => {
  assert.deepEqual(marksOf({ sector_pct: 48, stage_pct: 52, n90: 3 }), ['Your field is its main field']);
  assert.deepEqual(marksOf({ sector_pct: 16, stage_pct: 84, n90: 5 }), ['Almost only first cheques', 'Investing fast right now']);
  assert.deepEqual(marksOf({ sector_pct: 10, stage_pct: 30, n90: 0 }), []);
  assert.deepEqual(assemble({ company: { stage: 'Seed' } }, { firms: [{ name: 'F', fit: 1, sector_pct: 60, stage_pct: 10, n90: 0 }] }).firms[0].marks, ['Your field is its main field']);
});

test('what is special is rare, comes from the written list, and only ever adds', () => {
  const base = { company: { stage: 'Pre-seed' }, flags: [{ n: 4, level: 'red' }, { n: 51, level: 'yellow' }] };
  const a = assemble({ ...base, special: [{ kind: 'university', what: 'PhD in dairy science at Wageningen', where: 'Slide 9', why: 'x' }, { kind: 'Age', what: 'young' }, { kind: 'University', what: 'again' },
    { kind: 'Exclusive data', what: 'Sensor data from 40 farms', where: 'Slide 5' }, { kind: 'Speed', what: 'Ships weekly' }, { kind: 'Backers', what: 'a fourth' }] }, null);
  assert.deepEqual(a.special.map((x) => x.kind), ['University', 'Exclusive data', 'Speed']);   // unknown kinds and repeats dropped; three at most
  assert.ok(a.special.every((x) => x.score === 12) && a.scores.deck <= 10 && a.scores.founders <= 10);   // the fire is 12 out of 10; the overall scores stop at 10
  const none = assemble(base, null);
  assert.deepEqual(none.special, []);
  assert.ok(a.scores.deck >= none.scores.deck && a.scores.founders >= none.scores.founders);    // having none costs nothing
  const p = systemPrompt();
  assert.ok(/University \| Did a founder study/.test(p) && /Never guess a founder's age/.test(p));
});

test('at most ten red flags, ten improvements and ten good things', () => {
  const ns = CHECKLIST.filter((r) => r[3] === 'Both' && r[1] !== 'Investor fit').map((r) => r[0]);
  const a = assemble({ company: { stage: 'Seed' }, flags: [...ns.slice(0, 14).map((n) => ({ n, level: 'red' })), ...ns.slice(14, 28).map((n) => ({ n, level: 'yellow' }))],
    strengths: ns.slice(28, 42).map((n) => ({ n, what: 'x', where: 'Slide 1', why: 'y' })) }, null);
  assert.deepEqual([a.reds.length, a.yellows.length, a.good.length], [10, 10, 10]);
  assert.equal(a.verdict, 'Fix 10 things first.');
  assert.ok(/more than 10 red and 10 yellow/.test(systemPrompt()) && /up to 10 checklist rows/.test(systemPrompt()));
});

test('the line for a firm with no mark is plain English', () => {
  const say = assemble({ company: { stage: 'Pre-seed', sector: 'Hardware' } }, { firms: [{ slug: 'a', name: 'A', fit: 3, n90: 1, stage_pct: 30, sector_pct: 10 }] }).firms[0].say;
  assert.equal(say, 'It backed 3 pre-seed startups in your field in the last 12 months. Tell them why yours should be the next one.');
});

test('nothing says "go now" while the deck scores under 8', () => {
  const firm = { slug: 'a', name: 'A', fit: 3, n90: 9, stage_pct: 30, sector_pct: 10 };
  const weak = assemble({ company: { stage: 'Seed' }, flags: [{ n: 4, level: 'red' }, { n: 14, level: 'red' }] }, { firms: [firm] });
  assert.ok(weak.scores.deck < READY_SCORE);
  assert.equal(weak.firms[0].say, 'It is investing fast right now. Fix your red flags first, then go.');
  assert.equal(sayTo(firm, 'Seed', 'Fintech', true), 'It is investing fast right now. Go now.');
  assert.equal(READY_SCORE, 8);
});

test('each flag says whether words can fix it or the founder has to earn it', () => {
  const a = assemble({ company: { stage: 'Seed' }, flags: [{ n: 4, level: 'red', fix_by: 'proof' }, { n: 51, level: 'yellow', fix_by: 'words' }, { n: 14, level: 'red' }] }, null);
  const by = Object.fromEntries([...a.reds, ...a.yellows].map((f) => [f.n, f.by]));
  assert.deepEqual(by, { 4: 'proof', 51: 'words', 14: null });
  assert.ok(/"fix_by":"words\|proof"/.test(systemPrompt()) && /needs something real/.test(systemPrompt()));
});

test('old proof is a rule, and the country is a two-letter code or nothing', () => {
  assert.ok(/more than four years old does not prove the point/.test(systemPrompt()) && /217 \| Traction \| Is the proof you show recent and from a source investors trust\?/.test(systemPrompt()) && /only proof the deck actually shows/.test(systemPrompt()) && /respected publication/.test(systemPrompt()));
  assert.equal(assemble({ company: { stage: 'Seed', country: 'ua' } }, null).company.country, 'UA');
  assert.equal(assemble({ company: { stage: 'Seed', country: 'Ukraine' } }, null).company.country, null);
  assert.equal(assemble({ company: { stage: 'Seed' } }, null).company.country, null);
  assert.ok(/never guess it from a founder's name/.test(systemPrompt()));
});

test('when the founder says where they are based, only the firms change', () => {
  const report = assemble({ company: { stage: 'Seed', sector: 'Consumer' }, flags: [{ n: 4, level: 'red' }] }, { firms: [{ slug: 'old', name: 'Old', fit: 1, n90: 9 }] });
  const again = reFirm(report, { firms: [{ slug: 'ta', name: 'TA Ventures', fit: 0, n90: 9, geo: 'country', n_country: 2 }], then: [{ name: 'Big', slug: 'big', after: 'TA Ventures', n: 1 }] }, 'UA');
  assert.equal(again.company.country, 'UA'); assert.equal(again.company.country_from, 'founder');
  assert.deepEqual(again.firms.map((f) => f.slug), ['ta']); assert.equal(again.firms[0].geo, 'country');
  assert.equal(again.firms[0].say, 'It is investing fast right now. Fix your red flags first, then go.');   // the ready-deck rule still holds
  assert.equal(again.verdict, report.verdict); assert.deepEqual(again.reds, report.reds); assert.equal(again.then[0].slug, 'big');
});

test('red flags put a ceiling on the deck score; no red flags, no ceiling', async () => {
  const { redCeiling } = await import('./rules.js');
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 12].map(redCeiling), [10, 7, 7, 5, 5, 4, 4, 3, 3]);
  assert.ok(redCeiling(1) < READY_SCORE);   // any red flag keeps the deck below "ready"
});

test('the deck score to one decimal (score-one-decimal.md): a band under the ceiling for each red-flag count', () => {
  // the bands: 7+ red flags 2.0 to 3.0; 5 or 6: 3.0 to 4.0; 3 or 4: 4.0 to 5.0; 1 or 2: 6.0 to 7.0
  for (const [n, lo, hi] of [[7, 2, 3], [9, 2, 3], [5, 3, 4], [6, 3, 4], [3, 4, 5], [4, 4, 5], [1, 6, 7], [2, 6, 7]]) {
    assert.equal(redCeiling(n), hi, 'ceiling ' + n);
    assert.equal(deckScore(0, n), lo, 'bottom of the band, ' + n);
    assert.equal(deckScore(10, n), hi, 'top of the band, ' + n);
    for (const avg of [1, 3.3, 5.5, 7.8, 9.9]) { const v = deckScore(avg, n); assert.ok(v >= lo && v <= hi, `${n} red, ${avg}: ${v}`); }
  }
  assert.equal(deckScore(6.3, 7), 2.6);                  // the plan's example
  assert.equal(deckScore(6.3, 5), 3.6);                  // two red flags fixed, same average: a band up
  assert.ok(deckScore(6.8, 7) > deckScore(6.3, 7));      // better elsewhere, red flags still there: it creeps up inside the band
  assert.equal(deckScore(6.34, 0), 6.3); assert.equal(deckScore(7.96, 0), 8); assert.equal(deckScore(7.94, 0), 7.9);   // no red flags: the average
  for (const n of [1, 2, 3, 5, 7]) assert.ok(deckScore(10, n) < READY_SCORE && deckScore(9.99, n) < READY_SCORE, 'a red flag never reaches 8');
  assert.equal(READY_SCORE, 8);
  assert.equal(deckScore(null, 3), null);
  // assembled reports: one decimal, marked, never more than one decimal
  const a = assemble({ company: { stage: 'Seed' }, flags: [{ n: 4, level: 'red' }, { n: 107, level: 'red' }, { n: 125, level: 'yellow' }], strengths: [{ n: 37, what: 'x', where: 'Slide 2' }] }, null);
  assert.equal(a.scores.dp, 1);
  assert.ok(a.scores.deck >= 6 && a.scores.deck <= 7 && Math.round(a.scores.deck * 10) === a.scores.deck * 10);
  assert.ok(a.scores.founders == null || Math.round(a.scores.founders * 10) === a.scores.founders * 10);
});

test('advisors and backers never count toward the founder signals (founder, 6 Dec 2026)', () => {
  const p = systemPrompt({ rules: 5 });
  assert.match(p, /Only the people the deck itself calls founders count \(founder, co-founder, founding CEO and the like\): never a hired leader/);
  assert.match(p, /never an advisor, board member, angel or other backer, even when the person is famous or the deck names them on another slide/);
  assert.ok(!/hired leaders (shown )?on the team slide/.test(p));
});


test('advisors may appear labeled, but never count as founder wins in special, lead-with or signals (founder, 6 Dec 2026)', () => {
  const p = systemPrompt({ rules: 5 });
  assert.match(p, /use kind "Advisor" and start the text with "Advisor:/);
  assert.match(p, /An advisor's own exit, school or job is never a founder win/);
  const r = assemble({
    company: { stage: 'Pre-seed' }, flags: [], strengths: [],
    lead_with: { kind: 'Earlier company', text: 'Advisor: Michael Seibel sold a company', where: 'Slide 4' },
    special: [{ kind: 'University', what: 'Advisor to the team, studied at Stanford', where: 'Slide 4', why: 'Famous advisor' },
              { kind: 'Advisor', what: 'Michael Seibel, YC', where: 'Slide 4', why: 'Well-known advisor' }],
    signals: { founder: [{ kind: 'exit', evidence: 'Paul Graham, an advisor, sold Viaweb to Yahoo', where: 'Slide 4' }], parts: { team: 8, idea: 7, competition: 6, traction: 5 } },
  }, {}, { rules: 5 });
  assert.equal(r.lead && r.lead.kind, 'Advisor');
  assert.ok(/^Advisor:/.test(r.lead.text));
  assert.equal(r.lead.advisor, true);
  assert.ok(r.special.every((s) => s.kind === 'Advisor' && s.founders === false && /^Advisor:/.test(s.what)));
  assert.ok(!(r.scores && r.scores.founders > 9));   // not a 10 or 12 from an advisor card
});

test('stage is the round the deck asks for: a later round keeps its real name and is marked (founder, 7 Dec 2026)', async () => {
  const { normStage, isLater, scoreStage, LATER_NOTE, rescore } = await import('./rules.js');
  assert.equal(normStage('Series A'), 'Series A'); assert.equal(normStage('$10M series-a'), 'Series A'); assert.equal(normStage('Series B'), 'Series B');
  assert.equal(normStage('Growth'), 'Later stage'); assert.equal(normStage('pre-Series A'), 'Seed');
  assert.equal(normStage('Pre-seed'), 'Pre-seed'); assert.equal(normStage('preseed'), 'Pre-seed'); assert.equal(normStage('Seed'), 'Seed');
  assert.equal(normStage('unknown'), 'Seed'); assert.equal(normStage(''), 'Seed');   // as before
  assert.ok(isLater('Series A') && !isLater('Seed') && !isLater('Pre-seed'));
  assert.equal(scoreStage('Series A'), 'Seed'); assert.equal(scoreStage('Pre-seed'), 'Pre-seed');   // scored with the seed rules until the later-stage rules exist
  const signals = { founder: [], traction: { level: 'none' }, moat: {}, parts: { team: 7, idea: 7, competition: 7, traction: 7 } };
  const a = assemble({ company: { name: 'Front', stage: 'Series A', ask_usd: 10000000 }, flags: [], strengths: [], signals }, null, { rules: 5 });
  assert.equal(a.company.stage, 'Series A'); assert.equal(a.company.stage_note, LATER_NOTE); assert.equal(a.scores.later_stage, true);
  assert.deepEqual(a.scores.weights, assemble({ company: { stage: 'Seed' }, flags: [], strengths: [], signals }, null, { rules: 5 }).scores.weights);
  const seed = assemble({ company: { name: 'X', stage: 'Seed' }, flags: [], strengths: [], signals }, null, { rules: 5 });
  assert.equal(seed.company.stage, 'Seed'); assert.equal(seed.company.stage_note, undefined); assert.equal(seed.scores.later_stage, false);
  // the database answers "Seed" for every round that is not pre-seed: the finished report keeps the real name
  assert.equal(rescore({ ...a, research: { stage: 'Seed' } }).research.stage, 'Series A');
  assert.equal(rescore({ ...seed, research: { stage: 'Seed' } }).research.stage, 'Seed');
  assert.match(systemPrompt({ rules: 5 }), /The stage is the round the deck asks for: the round it names and the size of the ask\. Never take it from the company's age/);
  assert.match(systemPrompt({ rules: 5 }), /write that round's real name \("Series A", "Series B" and so on\), never "Seed"/);
});
test('only people the deck calls founders get founder signals: a hired leader does not (founder, 7 Dec 2026)', async () => {
  const { foundersOnly, calledFounder } = await import('./rules.js');
  assert.ok(calledFounder('Co-founder & CTO') && calledFounder('Founder') && calledFounder('Founding CEO'));
  assert.ok(!calledFounder('CEO') && !calledFounder('VP Engineering') && !calledFounder('Advisor'));
  for (const r of ['Cofounder', 'cofounder & CEO', 'Co founder', 'CO-FOUNDER', 'Co-Founder, CTO', 'Cofounders']) assert.ok(calledFounder(r), r);
  const founder = [{ kind: 'top_company', evidence: 'Ann: eight years at Google', where: 'Slide 9', role: 'Co-founder & CEO' },
    { kind: 'exit', evidence: 'Bo sold Lunch Co to Big Co', where: 'Slide 9', role: 'CEO (joined 2025)' },
    { kind: 'known_product', evidence: 'Cy led Gmail', where: 'Slide 9' }];   // no role: a reading from before the rule, kept
  assert.deepEqual(foundersOnly({ founder }).founder.map((f) => f.kind), ['top_company', 'known_product']);
  const a = assemble({ company: { stage: 'Seed' }, flags: [], strengths: [], signals: { founder, traction: { level: 'none' }, moat: {}, parts: {} } }, null, { rules: 5 });
  assert.deepEqual(a.signals.founder.map((f) => f.kind), ['top_company', 'known_product']);
  assert.match(systemPrompt({ rules: 5 }), /"role" is that person's title exactly as the deck writes it/);
});
