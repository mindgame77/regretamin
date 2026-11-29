// "You have" on the firm cards (round 4): never a line without the words in the deck's record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wantsOf, matchAsk, applyMatches, matchPrompt, investorTips, WANTS_MAX } from './research.js';

const record = 'Founder ran a dealer service desk for nine years, booking 30,000 repair calls by hand. Signed pilot with a 40-store dealer group.';
const inv = [{ slug: 'a', name: 'A', wants: wantsOf([{ id: 1, text: 'Operators', src: 'https://x' }, { id: 2, text: 'Technical founders', src: 'ftp://x' }]) }];

test('statements: at most four, http(s) sources only', () => {
  assert.equal(wantsOf(Array.from({ length: 7 }, (_, i) => ({ id: i, text: 't' + i }))).length, WANTS_MAX);
  assert.equal(inv[0].wants[1].src, null);
  const tips = investorTips([{ slug: 'a', name: 'A' }], [{ slug: 'a', wants: [{ id: 1, text: 'x', src: 'https://y' }] }], 'x', {});
  assert.equal(tips[0].wants.length, 1, 'a firm with only statements still has its tips');
});

test('a match counts only when its quote is in the record', () => {
  const ans = { matches: [
    { id: 'a:1', have: 'You ran a dealer service desk for nine years.', quote: 'ran a dealer service desk for nine years' },
    { id: 'a:2', have: 'You have a technical co-founder.', quote: 'our CTO built the platform' } ] };
  const got = applyMatches(inv, ans, record);
  assert.equal(got.matched, 1);
  assert.equal(got.investors[0].wants[0].have, 'You ran a dealer service desk for nine years.');
  assert.equal(got.investors[0].wants[1].have, undefined, 'an invented match is dropped');
  assert.equal(applyMatches(inv, null, record).matched, 0, 'a failed call: They want alone');
  assert.equal(applyMatches(inv, { matches: [{ id: 'a:1', have: 'x', quote: 'nine' }] }, record).matched, 0, 'a quote too short to prove anything');
});

test('the prompt forbids guesses and asks for the record\'s own words', () => {
  const p = matchPrompt();
  assert.ok(/no guesses/.test(p) && /no praise/.test(p) && /exact words from the record/.test(p) && /leave the statement out/.test(p));
  const a = matchAsk(record, inv);
  assert.ok(a.includes('DECK RECORD') && a.includes('"id":"a:1"'));
  assert.equal(matchAsk(record, [{ slug: 'b', name: 'B' }]), '', 'no statements: no call');
});
