// My investors, step 3: facts, same / changed / new / gone, and the matching answers. Invented text only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFacts, compareExact, applyPairs, buildApply, pairAsk, matchAsk, readMatches, squash } from './facts.js';

const record = 'Slide 3. We earn $12K a month from 40 customers. Slide 4. Two founders, both ex-operators. Slide 5. A pilot is running with one dealer group.';
const f = (topic, have, quote) => ({ topic, have, quote, slide: 'Slide 3' });

test('a fact counts only when its quote is really in the record', () => {
  const got = readFacts({ facts: [f('revenue', '12K a month', 'We earn $12K a month'), f('made up', 'You have a patent', 'We hold three patents'),
    f('dupe', '12K a month', 'we earn $12K a month'), f('short', 'x', 'abc'), f('', '', 'Two founders, both ex-operators')] }, record);
  assert.deepEqual(got.map((x) => x.topic), ['revenue']);
  assert.equal(got[0].norm, squash('We earn $12K a month'));
  assert.deepEqual(readFacts(null, record), []);
});

test('exact step: same quote or same sentence is the same fact; a gone fact that returns is revived; no model call', () => {
  const facts = readFacts({ facts: [f('revenue', '12K a month', 'We earn $12K a month'), f('team', 'Two founders', 'Two founders, both ex-operators'), f('pilot', 'You run a pilot', 'A pilot is running')] }, record);
  const saved = [{ id: 's1', topic: 'revenue', have: '12K a month', norm: facts[0].norm }, { id: 's2', topic: 'staff', have: 'Two founders', norm: 'other words' }, { id: 's3', topic: 'x', have: 'old', norm: 'gone fact' }];
  const x = compareExact(facts, saved, [{ id: 'g1', norm: facts[2].norm }]);
  assert.deepEqual(x.decided.map((d) => d && d.kind + ':' + d.of), ['same:s1', 'same:s2', 'revive:g1']);
  assert.deepEqual(x.leftNew, []);
  assert.deepEqual(x.leftSaved.map((s) => s.id), ['s3']);                                   // never mentioned: it will be gone
  const again = compareExact([facts[0], facts[0]], saved, []);                              // an old fact is used once
  assert.deepEqual(again.decided.map((d) => d && d.of), ['s1', null]);
});

test('pairing: changed number is changed, reworded is same, guards hold', () => {
  const facts = [{ topic: 'revenue', have: 'You earn 15K a month', quote: 'q1', norm: 'q1' }, { topic: 'team', have: 'Two founders', quote: 'q2', norm: 'q2' },
    { topic: 'new', have: 'You have 40 customers', quote: 'q3', norm: 'q3' }, { topic: 'x', have: 'You have 3 offices', quote: 'q4', norm: 'q4' }];
  const leftSaved = [{ id: 's1', topic: 'revenue', have: '12K a month' }, { id: 's2', topic: 'team', have: 'Your team is two founders' }, { id: 's3', topic: 'office', have: 'You have 3 offices' }];
  assert.match(pairAsk(facts, [0, 1, 2, 3], leftSaved), /"id":"n0".*"id":"o0"/s);
  const got = applyPairs(facts, [0, 1, 2, 3], leftSaved, { pairs: [
    { new: 'n0', kind: 'same', of: 'o0' },        // the number moved: the guard makes it changed
    { new: 'n1', kind: 'same', of: 'o1' },        // no numbers differ: same
    { new: 'n3', kind: 'changed', of: 'o0' },     // old fact already used: ignored
    { new: 'n2', kind: 'same', of: 'o9' },        // no such old fact
    { new: 'n7', kind: 'same', of: 'o2' },        // no such new fact
    { new: 'n3', kind: 'bogus', of: 'o2' }] });
  assert.deepEqual([...got.entries()], [[0, { kind: 'changed', of: 's1' }], [1, { kind: 'same', of: 's2' }]]);
  const exact = { decided: [null, null, null, null] };
  assert.deepEqual(buildApply(facts, exact, got).map((x) => x.kind + ':' + (x.of || '-')), ['changed:s1', 'same:s2', 'new:-', 'new:-']);
  assert.deepEqual(buildApply(facts, exact, null).map((x) => x.kind), ['new', 'new', 'new', 'new']);   // a failed pairing: all new
});

test('matches: aliases map back to real ids, made-up ids are dropped', () => {
  const facts = [{ id: 'uuid-a', have: '12K a month' }, { id: 'uuid-b', have: 'Two founders' }];
  const lines = [{ id: 11, text: 'Revenue traction' }, { id: 22, text: 'Technical founders' }];
  assert.match(matchAsk(facts, lines), /"id":"f1".*"id":"l1"/s);
  assert.equal(matchAsk([], lines), '');
  assert.deepEqual(readMatches({ matches: [{ line: 'l0', facts: ['f0', 'f5'] }, { line: 'l1', facts: ['f1', 'f0'] }, { line: 'l9', facts: ['f0'] }, { line: 'x', facts: ['f0'] }] }, facts, lines),
    [{ line: 11, fact: 'uuid-a' }, { line: 22, fact: 'uuid-b' }, { line: 22, fact: 'uuid-a' }]);
  assert.deepEqual(readMatches({}, facts, lines), []);
});
