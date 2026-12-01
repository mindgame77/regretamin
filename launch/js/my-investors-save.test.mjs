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

// ---- step 5: sorting
import { createRequire as _cr } from 'node:module';
{
  const SV = _cr(import.meta.url)('./my-investors-save.js');
  const T = (name, fn) => { try { fn(); console.log('ok  ' + name); } catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } };
  const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(JSON.stringify(a) + ' != ' + JSON.stringify(b)); };
  const F = (slug, name, o) => Object.assign({ slug, name, city: '', state: null, country: 'US', stage2: 0, stage5: 0, sector5: 0, geo5: 0, light: 'green', activity: '' }, o || {});
  const R = (f, state, found) => ({ f, state: state || '', found: !!found });
  const names = (rows) => rows.map((x) => x.f.name);
  T('nextSort: text columns start A to Z, number columns biggest first', () => {
    eq(SV.nextSort(null, 'name'), { key: 'name', asc: true }); eq(SV.nextSort(null, 'place'), { key: 'place', asc: true });
    eq(SV.nextSort(null, 'stage2'), { key: 'stage2', asc: false }); eq(SV.nextSort(null, 'activity'), { key: 'activity', asc: false });
  });
  T('nextSort: same header flips, a third press clears, another header starts fresh', () => {
    eq(SV.nextSort({ key: 'stage2', asc: false }, 'stage2'), { key: 'stage2', asc: true });
    eq(SV.nextSort({ key: 'stage2', asc: true }, 'stage2'), null);
    eq(SV.nextSort({ key: 'name', asc: true }, 'name'), { key: 'name', asc: false });
    eq(SV.nextSort({ key: 'name', asc: false }, 'name'), null);
    eq(SV.nextSort({ key: 'name', asc: false }, 'geo5'), { key: 'geo5', asc: false });
  });
  T('no sort: the rows come back untouched', () => { const rows = [R(F('a', 'B')), R(F('b', 'A'))]; eq(SV.sortRows(rows, null), rows); });
  T('numbers: biggest first, a tie goes by name, ascending flips it', () => {
    const rows = [R(F('a', 'Zed', { stage2: 3 })), R(F('b', 'Amy', { stage2: 3 })), R(F('c', 'Max', { stage2: 9 })), R(F('d', 'Bo', { stage2: 0 }))];
    eq(names(SV.sortRows(rows, { key: 'stage2', asc: false })), ['Max', 'Amy', 'Zed', 'Bo']);
    eq(names(SV.sortRows(rows, { key: 'stage2', asc: true })), ['Bo', 'Amy', 'Zed', 'Max']);
  });
  T('name and place: A to Z, blank place last both ways', () => {
    const rows = [R(F('a', 'Cy', { city: 'Paris', country: 'FR' })), R(F('b', 'Al', { city: '', country: '' })), R(F('c', 'Bo', { city: 'Austin', state: 'TX' }))];
    eq(names(SV.sortRows(rows, { key: 'name', asc: true })), ['Al', 'Bo', 'Cy']);
    eq(names(SV.sortRows(rows, { key: 'name', asc: false })), ['Cy', 'Bo', 'Al']);
    eq(names(SV.sortRows(rows, { key: 'place', asc: true })), ['Bo', 'Cy', 'Al']);
    eq(names(SV.sortRows(rows, { key: 'place', asc: false })), ['Cy', 'Bo', 'Al']);
  });
  T('activity uses the rank given, blank last; want uses the count, none last', () => {
    const rows = [R(F('a', 'A')), R(F('b', 'B')), R(F('c', 'C'))];
    const by = { activity: (f) => ({ a: 2, b: null, c: 1 })[f.slug], want: (f) => ({ a: 0, b: 3, c: 1 })[f.slug] };
    eq(names(SV.sortRows(rows, { key: 'activity', asc: false }, by)), ['A', 'C', 'B']);
    eq(names(SV.sortRows(rows, { key: 'activity', asc: true }, by)), ['C', 'A', 'B']);
    eq(names(SV.sortRows(rows, { key: 'want', asc: false }, by)), ['B', 'C', 'A']);
    eq(names(SV.sortRows(rows, { key: 'want', asc: true }, by)), ['C', 'B', 'A']);
  });
  T('groups stay: saved on top, crossed at the bottom, found rows after the tab own rows', () => {
    const rows = [R(F('a', 'Mid', { stage2: 1 })), R(F('b', 'Sav', { stage2: 0 }), 'saved'), R(F('c', 'Big', { stage2: 9 })), R(F('d', 'Cro', { stage2: 99 }), 'crossed'), R(F('e', 'Fnd', { stage2: 50 }), '', true)];
    eq(names(SV.sortRows(rows, { key: 'stage2', asc: false })), ['Sav', 'Big', 'Mid', 'Fnd', 'Cro']);
  });
  T('a zero is a number, not a blank', () => {
    const rows = [R(F('a', 'A', { stage5: 0 })), R(F('b', 'B', { stage5: 2 }))];
    eq(names(SV.sortRows(rows, { key: 'stage5', asc: true })), ['A', 'B']);
  });
  T('the input is not changed', () => { const rows = [R(F('a', 'B')), R(F('b', 'A'))]; SV.sortRows(rows, { key: 'name', asc: true }); eq(names(rows), ['B', 'A']); });
}

// ---- step 5: the signal hover text is the live list's, word for word (firms.js is read, never changed)
{
  const fs = _cr(import.meta.url)('node:fs'), path = _cr(import.meta.url)('node:path');
  const dir = path.dirname(new URL(import.meta.url).pathname);
  const live = fs.readFileSync(path.join(dir, 'firms.js'), 'utf8'), mine = fs.readFileSync(path.join(dir, 'my-investors.js'), 'utf8');
  const block = (src) => { const m = /const SIGNALS = \[([\s\S]*?)\n\s*\];/.exec(src); return m ? m[1].split('\n').map((l) => l.trim()).filter((l) => l.startsWith('[')).map((l) => l.replace(/,$/, '')) : []; };
  const norm = (l) => l.replace(/\\uD83D\\uDE80/g, '🚀').replace(/\\uD83D\\uDCC9/g, '📉').replace(/\\uD83D\\uDCAF/g, '💯').replace(/\\uD83D\\uDD17/g, '🔗').replace(/\\uD83C\\uDFC6/g, '🏆').replace(/\\uD83C\\uDFAF/g, '🎯').replace(/\\uD83D\\uDCB0/g, '💰');
  const tips = (src) => src.split('\n').map((l) => l.trim()).filter((l) => /g\[0\] === '(up|lead)'|g\[0\] === 'up' \|\|/.test(l)).map((l) => l.replace(/^if \(\(?/, '').replace(/\s+/g, ' '));
  const T2 = (name, fn) => { try { fn(); console.log('ok  ' + name); } catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } };
  T2('my signal list is the live list (icons, names, texts)', () => {
    const a = block(live).map(norm), b = block(mine).map(norm);
    if (a.length !== 7) throw new Error('live list not found');
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('differs:\n' + a.join('\n') + '\n---\n' + b.join('\n'));
  });
  T2('my number tips are the live list\'s two lines', () => {
    const a = tips(live), b = tips(mine);
    if (a.length !== 2 || JSON.stringify(a) !== JSON.stringify(b)) throw new Error('differs:\n' + a.join('\n') + '\n---\n' + b.join('\n'));
  });
}

// ---- step 5, round 2: Fit sorts gold, green, blue, question mark, red; no light last
{
  const SV = _cr(import.meta.url)('./my-investors-save.js');
  const names = (rows) => rows.map((x) => x.f.name);
  const R = (name, light) => ({ f: { slug: name, name, light, city: '', country: 'US' }, state: '' });
  const rows = [R('R', 'red'), R('Q', 'q'), R('N', null), R('B', 'blue'), R('G', 'green'), R('Au', 'gold')];
  const t = (name, fn) => { try { fn(); console.log('ok  ' + name); } catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } };
  t('fit: first press is gold, green, blue, ?, red, no light last', () => {
    const s = SV.nextSort(null, 'fit');
    if (!s.asc) throw new Error('first press should be ascending');
    const got = names(SV.sortRows(rows, s));
    if (JSON.stringify(got) !== JSON.stringify(['Au', 'G', 'B', 'Q', 'R', 'N'])) throw new Error(got.join());
  });
  t('fit: pressed again it reverses, no light still last', () => {
    const got = names(SV.sortRows(rows, { key: 'fit', asc: false }));
    if (JSON.stringify(got) !== JSON.stringify(['R', 'Q', 'B', 'G', 'Au', 'N'])) throw new Error(got.join());
  });
}
