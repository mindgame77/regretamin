import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkReading, needsQ } from './reading_check.js';
import { BY_N, assemble } from './rules.js';

const qOf = (n) => (BY_N.get(n) || {}).q || '';
const base = (flags, strengths) => ({ company: { name: 'Invented Co', stage: 'Seed', sector: 'Fintech' }, signals: { parts: { team: 6, idea: 6, competition: 6, traction: 4 } }, flags, strengths });

test('a comment must carry the question of its own checklist row; one that does not is named with what to do', () => {
  const ok = { n: 8, q: BY_N.get(8).q, level: 'red', what: 'Two revenue figures disagree', where: 'Slide 7' };
  const whole = { n: 5, q: ' ' + BY_N.get(5).q.toUpperCase() + ' ', what: 'The story runs in order', where: 'Whole deck' };   // spaces and case do not matter
  assert.deepEqual(checkReading(base([ok], [whole]), qOf), []);
  const bad = checkReading(base([{ ...ok, n: 1 }], [whole]), qOf);
  assert.equal(bad.length, 1); assert.equal(bad[0].code, 'row'); assert.equal(bad[0].list, 'flags'); assert.match(bad[0].say, /How long is the deck\?/);
  assert.equal(checkReading(base([{ ...ok, n: 9999 }], [whole]), qOf)[0].code, 'row');
  assert.equal(checkReading(base([{ ...ok, q: '' }], [whole]), qOf)[0].code, 'row');
});

test('a reading that says nothing about the deck as a whole is incomplete', () => {
  const ok = { n: 8, q: BY_N.get(8).q, level: 'red', what: 'x', where: 'Slide 7' };
  assert.deepEqual(checkReading(base([ok], []), qOf).map((r) => r.code), ['whole_deck']);
});

test('a reading in the old shape (no "signals") is not checked', () => {
  assert.equal(needsQ({ flags: [] }), false);
  assert.deepEqual(checkReading({ flags: [{ n: 1, what: 'x' }] }, qOf), []);
});

test('the report job leaves out a comment on the wrong row and marks the report', () => {
  const right = { n: 8, q: BY_N.get(8).q, level: 'red', what: 'Two revenue figures disagree', where: 'Slide 7', why: 'w', fix: 'f' };
  const wrong = { n: 3, q: BY_N.get(8).q, level: 'yellow', what: 'Sits on the wrong row', where: 'Slide 2', why: 'w', fix: 'f' };
  const r = assemble(base([right, wrong], []), null, { rules: 5 });
  assert.deepEqual([...r.reds, ...r.yellows].map((f) => f.n), [8]);
  assert.deepEqual(r.incomplete, ['whole_deck', 'wrong_row']); assert.equal(r.wrong_row, 1);
  // asked with the prompt of before the rule (no "q" anywhere): nothing is thrown away, the report is marked
  const old = assemble(base([{ ...right, q: undefined }], [{ n: 5, what: 'Runs in order', where: 'Whole deck', why: 'w' }]), null, { rules: 5 });
  assert.equal(old.reds.length, 1); assert.deepEqual(old.incomplete, ['no_q']);
  // the old scoring is not touched
  assert.equal(assemble({ ...base([wrong], []), signals: undefined }, null, {}).incomplete, undefined);
});

test("the bot door carries the same check and the same questions", () => {
  const dir = new URL('../../../../supabase/functions/deck-research-bot/', import.meta.url);
  const strip = (s) => s.replace(/^\/\/.*\n/gm, '').replace(/\s+/g, ' ').trim();
  const mine = strip(fs.readFileSync(new URL('./reading_check.js', import.meta.url), 'utf8')), theirs = strip(fs.readFileSync(new URL('reading_check.ts', dir), 'utf8').replace(/^\/\/ @ts-nocheck\n/, ''));
  assert.equal(theirs, mine);
  const qs = JSON.parse(fs.readFileSync(new URL('checklist_q.json', dir), 'utf8'));
  assert.deepEqual(qs, Object.fromEntries([...BY_N.values()].map((r) => [String(r.n), r.q])));
});
