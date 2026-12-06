import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const RN = require('./rn-parts.js'); require('./rn-report.js');
const PH = require('./rn-phone.js'), F = require('./rn-phone.fixture.js');
const site = JSON.parse(fs.readFileSync(new URL('../rn-words.json', import.meta.url)));
const own = JSON.parse(fs.readFileSync(new URL('../rn-phone.json', import.meta.url)));
const WORDS = { words: Object.assign({}, site.words, own.words), fixed: site.fixed };
const make = (o) => PH.cards(F.view(o), WORDS, { photo: '/p.jpg' });
const ids = (l) => l.map((c) => c.id);
const count = (l, p) => l.filter((c) => c.id.startsWith(p)).length;

test('exceptional is 1, 2 or 4 cards; none found is no card (rule 0.2)', () => {
  for (const n of [1, 2, 4]) assert.equal(count(make({ exc: n }), 'exc-'), n);
  assert.equal(count(make({ exc: 0 }), 'exc-'), 0);
});
test('competitors at most 5, who tried 1 to 3, none gives one card', () => {
  assert.equal(count(make({ comps: 5 }), 'comp'), 5);
  assert.equal(count(make({ comps: 9 }), 'comp'), 5);
  assert.equal(count(make({ comps: 0 }), 'comp'), 1);
  assert.equal(count(make({ tried: 3 }), 'tried'), 3);
  assert.equal(count(make({ tried: 7 }), 'tried'), 3);
  assert.equal(count(make({ tried: 0 }), 'tried'), 1);
});
test('the example report has no feedback card: the questions are the last card and Next is off there (founder, 4 Dec)', () => {
  const real = make(), ex = PH.cards(F.view(), WORDS, { photo: '/p.jpg', example: true });
  assert.equal(ex.length, real.length - 1); assert.ok(!ids(ex).includes('feedback'));
  const last = PH.frame(ex, ex.length - 1, WORDS);
  assert.ok(!last.includes(RN.esc(site.fixed.feedback)) && !last.includes('rn-fb') && !last.includes('/p.jpg'));
  assert.match(last, /id="rp-next"[^>]*disabled/);
});
test('order: result first, feedback last, sections in order', () => {
  const l = make();
  assert.equal(l[0].id, 'result'); assert.equal(l[l.length - 1].id, 'feedback');
  const s = l.map((c) => c.section || 0).filter(Boolean);
  assert.deepEqual(s, [...s].sort((a, b) => a - b));
});
test('no ask: no band; no peers: no percentages, never a made-up number', () => {
  const pe = make({ nopeers: true }).find((c) => c.id === 'peers');
  if (pe) assert.ok(!/\d+\s*%/.test(pe.html));
  const a = make({ noask: true }).find((c) => c.id === 'ask');
  assert.ok(a && !a.html.includes('class="rp-ca"'));   // no ask stated: the dots, no band for 'your ask'
});
test('the six fixed headers appear in the card or pager', () => {
  const l = make(); const all = l.map((c, i) => c.html + PH.frame(l, i, WORDS)).join('\n');
  for (const k of ['exceptional', 'raise', 'deck', 'competitors', 'tried', 'feedback']) assert.ok(all.includes(RN.esc(site.fixed[k])), k);
});
test('an exceptional card is a badge with no number (no 12/10); no picture frame without a picture', () => {
  const exc = make().filter((c) => c.id.startsWith('exc-')); assert.ok(exc.length);
  for (const c of exc) assert.ok(!/rp-twelve|12<small>/.test(c.html) && /rp-pill-g/.test(c.html));
  assert.ok(!/<img/.test(make({ nopic: true })[0].html) && /rp-hold/.test(make({ nopic: true })[0].html));   // no picture: the placeholder square
});
test('deck: every card is a slide, comments are chunked and none is lost', () => {
  const l = make(); const d = l.filter((c) => c.id.startsWith('deck'));
  assert.ok(d.length >= 2);
  const one = (n) => ({ it: { what: 'x'.repeat(n), fix: null, why: null } });
  const items = Array.from({ length: 12 }, () => one(60));
  const ch = PH.chunks(items);
  assert.equal(ch.flat().length, 12);
  assert.ok(ch.length > 1);
  for (const c of ch.slice(0, -1)) assert.ok(c.reduce((s, e) => s + PH.cost(e), 0) <= PH.ROOM + PH.cost(c[c.length - 1]));
  assert.equal(PH.chunks([]).length, 0);
});
test('text is escaped', () => {
  const v = F.view(); v.company = '<b>x</b>'; v.competitors[0].name = '<img src=x onerror=1>';
  const html = PH.cards(v, WORDS, {}).map((c) => c.html).join('');
  assert.ok(!html.includes('<img src=x'));
});
test('pager: first has Previous disabled, last has Next disabled, Previous before Next', () => {
  const l = make(); const a = PH.frame(l, 0, WORDS), z = PH.frame(l, l.length - 1, WORDS);
  assert.match(a, /id="rp-prev"[^>]*disabled/); assert.doesNotMatch(a, /id="rp-next"[^>]*disabled/);
  assert.match(z, /id="rp-next"[^>]*disabled/); assert.doesNotMatch(z, /id="rp-prev"[^>]*disabled/);
  assert.ok(a.indexOf('rp-prev') < a.indexOf('rp-next'));
  assert.equal((a.match(/<button/g) || []).length >= 2, true);
  assert.match(a, new RegExp(`aria-valuemax="${l.length}"`));
  assert.ok(PH.frame(l, 999, WORDS).includes(`aria-valuenow="${l.length}"`));
});

test('a slide with nothing to say gets no card, and Next names the part it opens', () => {
  const list = make({});
  assert.ok(!list.some((c) => c.id.startsWith('deck') && c.html.includes(WORDS.words.deck_empty)));
  const lastRaise = list.map((c) => c.section).lastIndexOf(1), lastDeck = list.map((c) => c.section).lastIndexOf(2);
  assert.ok(PH.frame(list, lastRaise, WORDS).includes(`id="rp-next"`) && new RegExp(`id="rp-next"[^>]*>\\s*${WORDS.fixed.deck}`).test(PH.frame(list, lastRaise, WORDS)));
  assert.ok(new RegExp(`id="rp-next"[^>]*>\\s*${WORDS.fixed.competitors}`).test(PH.frame(list, lastDeck, WORDS)));
  assert.ok(new RegExp(`id="rp-next"[^>]*>\\s*${WORDS.words.deck_next}`).test(PH.frame(list, 0, WORDS)));
});
test('the ask card draws the same line of quarterly averages as the desktop: three amounts, no ask band', () => {
  const v = F.view(); const points = []; for (let d = Date.UTC(2025, 0, 2), i = 0; d <= Date.UTC(2025, 11, 20); d += 3 * 864e5, i++) points.push([new Date(d).toISOString().slice(0, 10), [9e5, 4e6, 2e7][i % 3]]);
  v.raise.rounds = { n: points.length, points, quarters: [['2025-01-01', 30, 5e6], ['2025-04-01', 30, 9e6], ['2025-07-01', 30, 4e6], ['2025-10-01', 27, 6e6]], months: 24, ask: 2e6, stage: 'Seed', sector: 'Consumer' };
  const a = PH.cards(v, WORDS, {}).find((c) => c.id === 'ask').html;
  assert.equal((a.match(/class="rn-cq"/g) || []).length, 3); assert.ok(a.includes('$9M') && a.includes('$4M') && a.includes('$6M'));
  assert.ok(!a.includes('class="rp-ca"') && a.includes('class="rp-chart"'));
});

test('phone: "They have" lines link to their source; the questions card only when someone tried before (6 Dec)', () => {
  const v = F.view({ comps: 1, tried: 1 }); v.competitors[0].has = ['$10M round', '900 customers']; v.competitors[0].hasSrc = ['https://n.example/round', null];
  const all = PH.cards(v, WORDS, { photo: '/p.jpg' }).map((c) => c.html).join('');
  assert.ok(all.includes('href="https://n.example/round"') && !all.includes('900 customers</a>'));
  assert.ok(ids(PH.cards(v, WORDS, { photo: '/p.jpg' })).includes('askf'));
  v.tried = [];
  assert.ok(!ids(PH.cards(v, WORDS, { photo: '/p.jpg' })).includes('askf'));
});
