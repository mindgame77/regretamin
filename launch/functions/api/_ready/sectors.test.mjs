import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTOR_LINES, NARROW_NAMES, checkSectors, sectorPrompt } from './sectors.js';
import { NARROW } from './pick.js';

test('the fixed list: 45 sectors, each with a line, the same list the picker uses', () => {
  assert.equal(SECTOR_LINES.length, 45); assert.ok(SECTOR_LINES.every(([n, d]) => n && d && d.length > 20));
  assert.deepEqual(NARROW, NARROW_NAMES);
  for (const n of NARROW_NAMES) assert.ok(sectorPrompt().includes(`- ${n}: `));
});

test('a sector outside the list is dropped; the rest kept in order with their reasons', () => {
  const r = checkSectors({ sectors: [{ name: 'Payments', why: 'Slide 3: card acquiring.' }, { name: 'Neobanking', why: 'x' }, { name: 'fintech', why: 'Slide 5.' }], closest: false });
  assert.deepEqual(r.sectors, [{ name: 'Payments', why: 'Slide 3: card acquiring.' }, { name: 'Fintech', why: 'Slide 5.' }]);
  assert.deepEqual(r.dropped, ['Neobanking']);
});

test('more than five: the first five are kept, the cut is counted', () => {
  const r = checkSectors({ sectors: ['Fintech', 'Payments', 'Wealth', 'Insurtech', 'Crypto', 'Commerce', 'Marketing'].map((name) => ({ name, why: 'y' })) });
  assert.deepEqual(r.sectors.map((x) => x.name), ['Fintech', 'Payments', 'Wealth', 'Insurtech', 'Crypto']); assert.equal(r.cut, 2);
});

test('none, or nothing from the list: null, so the report falls back to the main reading', () => {
  assert.equal(checkSectors({ sectors: [] }), null);
  assert.equal(checkSectors({ sectors: [{ name: 'Underwater basket weaving' }] }), null);
  assert.equal(checkSectors(null), null); assert.equal(checkSectors({}), null);
});

test('duplicates count once; "Other" only when it is the only one; the closest flag is kept', () => {
  assert.deepEqual(checkSectors({ sectors: [{ name: 'Media' }, { name: 'media' }, { name: 'Other' }] }).sectors.map((x) => x.name), ['Media']);
  const o = checkSectors({ sectors: [{ name: 'Other', why: 'nothing fits' }], closest: true });
  assert.deepEqual(o.sectors.map((x) => x.name), ['Other']); assert.equal(o.closest, true);
});
