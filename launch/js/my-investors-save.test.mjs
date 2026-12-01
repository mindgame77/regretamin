// My investors, step 4: the order, the search and the buttons. Invented names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('./my-investors-save.js');

const f = (slug, light, stage2 = 0, name) => ({ slug, name: name || slug, light, stage2 });
const firms = [f('g1', 'gold', 9), f('g2', 'green', 8), f('b1', 'blue', 5), f('q1', 'q', 0), f('r1', 'red', 7)];
const slugs = (o) => o.map((x) => x.f.slug);

test('no saves: the engine order', () => {
  assert.deepEqual(slugs(S.order(firms, [], [])), ['g1', 'g2', 'b1', 'q1', 'r1']);
});
test('saved first, crossed last, the rest keeps the engine order', () => {
  const o = S.order(firms, [], [{ slug: 'b1', state: 'saved' }, { slug: 'g1', state: 'crossed' }]);
  assert.deepEqual(slugs(o), ['b1', 'g2', 'q1', 'r1', 'g1']);
  assert.deepEqual(o.map((x) => x.state), ['saved', '', '', '', 'crossed']);
});
test('saved ones keep their light order; a saved red firm sits with the saved', () => {
  assert.deepEqual(slugs(S.order(firms, [], [{ slug: 'r1', state: 'saved' }, { slug: 'q1', state: 'saved' }, { slug: 'g2', state: 'saved' }])), ['g2', 'q1', 'r1', 'g1', 'b1']);
});
test('a saved firm off the list joins the top after the lit saved ones, with no light', () => {
  const extra = [f('x1', null, 3, 'Off One'), f('x2', null, 6, 'Off Two')];
  const o = S.order(firms, extra, [{ slug: 'x1', state: 'saved' }, { slug: 'x2', state: 'saved' }, { slug: 'b1', state: 'saved' }]);
  assert.deepEqual(slugs(o).slice(0, 3), ['b1', 'x2', 'x1']);               // lit first, then no light, most recent deals first
  assert.ok(o.slice(0, 3).every((x) => x.state === 'saved'));
  assert.equal(o.length, 7);
});
test('an off-list firm that is not saved is never added; one already on the list is not doubled', () => {
  assert.equal(S.order(firms, [f('x1', null), f('g1', 'gold')], [{ slug: 'x1', state: 'crossed' }]).length, 5);
  assert.equal(S.order(firms, [f('g1', null)], [{ slug: 'g1', state: 'saved' }]).filter((x) => x.f.slug === 'g1').length, 1);
});
test('order does not change its inputs', () => {
  const a = JSON.stringify(firms); S.order(firms, [], [{ slug: 'g1', state: 'saved' }]); assert.equal(JSON.stringify(firms), a);
});

test('search folds case and accents, and needs something to find', () => {
  assert.ok(S.matches('unal', 'Ünal Capital') && S.matches('  CAPITAL ', 'Ünal Capital'));
  assert.ok(!S.matches('', 'Anything') && !S.matches('zz', 'Anything'));
});
test('search: matching rows of the tab in its order, then found firms outside it with no light', () => {
  const named = [f('a', 'green', 5, 'Alpha Ventures'), f('b', 'blue', 4, 'Beta Ventures'), f('c', 'gold', 3, 'Gamma Partners')];
  const ordered = S.order(named, [], [{ slug: 'b', state: 'saved' }]);
  const found = [f('b', 'blue', 4, 'Beta Ventures'), f('z', null, 2, 'Zeta Ventures'), f('y', null, 1, 'Other Fund')];
  const r = S.search('ventures', ordered, found, [{ slug: 'z', state: 'crossed' }]);
  assert.deepEqual(r.map((x) => x.f.slug), ['b', 'a', 'z']);                // b is saved so it leads; z comes from the server; y does not match
  assert.equal(r[2].found, true); assert.equal(r[2].state, 'crossed'); assert.equal(r[2].f.light, null);
});

test('buttons: pressed state, labels, and what a press does', () => {
  const none = S.cell('', 'Alpha <b>'), saved = S.cell('saved', 'Alpha'), crossed = S.cell('crossed', 'Alpha');
  assert.ok(none.includes('aria-label="Save Alpha &lt;b&gt;"') && !none.includes('<b>'));
  assert.ok(saved.includes('class="mi-bm on" data-act="saved" aria-pressed="true"') && saved.includes('aria-pressed="false"'));
  assert.ok(crossed.includes('class="mi-xx on"'));
  assert.equal(S.next('', 'saved'), 'saved'); assert.equal(S.next('saved', 'saved'), null);
  assert.equal(S.next('saved', 'crossed'), 'crossed'); assert.equal(S.next('crossed', 'crossed'), null);
  assert.deepEqual(S.apply([{ slug: 'a', state: 'saved' }, { slug: 'b', state: 'crossed' }], 'a', null), [{ slug: 'b', state: 'crossed' }]);
  assert.deepEqual(S.apply([{ slug: 'a', state: 'saved' }], 'b', 'crossed'), [{ slug: 'b', state: 'crossed' }, { slug: 'a', state: 'saved' }]);
});
