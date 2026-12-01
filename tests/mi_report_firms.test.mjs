import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../launch/js/my-investors-report.js');
const firm = (i, o = {}) => ({ slug: 'f' + i, name: 'Firm ' + i, city: 'Austin', state: 'TX', country: 'US', light: 'green', activity: 'Active', signals: ['fund'], ...o });
const rule = { fromText: (t) => ({ text: t, cls: 'act-on' }) };
const opts = (o = {}) => ({ report: 'rep-1', logos: new Set(['f1']), logoBase: '/assets/logos/', rule, base: {}, fits: () => true, ...o });

test('only the first 6 rows, numbered; "See N more firms" counts the rest', () => {
  const h = M.sectionHtml({ firms: Array.from({ length: 10 }, (_, i) => firm(i + 1)) }, {}, opts());
  assert.equal((h.match(/class="rm-row"/g) || []).length, 6);
  assert.match(h, /See 4 more firms/);
  assert.match(h, /href="\/investors\/\?startup=rep-1"/);
});
test('6 firms or fewer: no footer; an empty list draws nothing', () => {
  assert.doesNotMatch(M.sectionHtml({ firms: [firm(1), firm(2)] }, {}, opts()), /See all/);
  assert.equal(M.sectionHtml({ firms: [] }, {}, opts()), '');
});
test('rows do not open: no button, no aria-expanded, links only leave the report', () => {
  const h = M.sectionHtml({ firms: [firm(1)] }, { f1: [{ summary: 's', have: ['h'] }, { summary: 't', have: ['h2'] }] }, opts());
  assert.doesNotMatch(h, /<button|aria-expanded/);
});
test('logo only when the live list has one, initials otherwise; the light is not a link', () => {
  const h = M.sectionHtml({ firms: [firm(1), firm(2, { light: 'q' })] }, {}, opts());
  assert.match(h, /<img class="rm-logo" src="\/assets\/logos\/f-f1\.png"/);
  assert.match(h, /rm-logo-i[^>]*>F2</);
  for (const c of h.match(/<span class="rm-fit">.*?<\/span><\/span>/g)) assert.doesNotMatch(c, /<a /);
});
test('want cell: quote if it fits, else summary; +N more links to the firm row on the Investors page', () => {
  const lines = [{ quote: 'We back X', summary: 'Backs X', have: ['40 teams'], src: 'https://e.com/a', type: 'Podcast' }, { summary: 'second', have: ['y'] }];
  const w = M.wantHtml(lines, () => true, {}, 'rep-1', 'f1');
  assert.match(w, /“We back X”/); assert.match(w, /40 teams/);
  assert.match(w, /href="\/investors\/\?startup=rep-1&amp;firm=f1">\+1 more/);
  assert.match(M.wantHtml(lines, () => false, {}, 'rep-1', 'f1'), /WANT<\/span> <span class="rm-wt">Backs X/);
  const one = M.wantHtml([lines[0]], () => true, {}, 'rep-1', 'f1');
  assert.match(one, /Source/); assert.doesNotMatch(one, /more/);
});
test('unsafe source addresses are not linked; text is escaped', () => {
  const w = M.wantHtml([{ summary: '<b>x</b>', src: 'javascript:alert(1)', have: [] }], () => true, {}, 'r', 's');
  assert.doesNotMatch(w, /javascript:/); assert.match(w, /&lt;b&gt;/);
});
test('demo links keep mi-demo', () => assert.match(M.link({ demo: true }, 'r', 's'), /\?mi-demo=1&startup=r&firm=s/));

// The database client's answers have then() but no catch(): calling .catch straight on sb.rpc(...) throws, and the section never asks for its list (live, 1 Dec).
test('no .catch straight on a database call', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../launch/js/my-investors-report.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /sb\.rpc\([^;]*?\}\)\.catch\(/);
  assert.match(src, /Promise\.resolve\(sb\.rpc\('mi_list'/);
});
