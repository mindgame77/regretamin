import test from 'node:test';
import assert from 'node:assert/strict';
import { competitorsToCheck, recheckFirms } from './recheck.js';
import { callPicker } from './picker_call.js';

const F = (slug, score, extra = {}) => ({ slug, name: slug.toUpperCase(), match: 'narrow', score, sectors: ['Fintech'], n24: 10, n24_sector: 5, n12: 4, ever: true, ...extra });
const SC = { claimed: 'Seed', reads: 'Seed', differs: false };

test('competitors to check: the research\'s first (with websites), then the deck\'s, no repeats, 20 at most', () => {
  const c = competitorsToCheck({ competitors: [{ name: 'Stripe', site: 'stripe.com' }, { name: 'Adyen', site: 'adyen.com' }] },
    { competitors_named: ['stripe', 'Wise', ...Array.from({ length: 30 }, (_, i) => 'R' + i)], competitor_sites: [null, 'wise.com'] });
  assert.deepEqual(c.names.slice(0, 3), ['Stripe', 'Adyen', 'Wise']); assert.deepEqual(c.sites.slice(0, 3), ['stripe.com', 'adyen.com', 'wise.com']);
  assert.equal(c.names.length, 20);
});

test('a shown firm that holds a same-market competitor stays visible, marked and moved below the others', () => {
  const shown = [{ slug: 'a', name: 'A', tier: 'best', reasons: [{ k: 'sector', text: 'x' }] }, { slug: 'b', name: 'B', tier: 'strong', reasons: [] }];
  const answer = { firms: [F('c', 50), F('d', 40), F('b', 30)], conflicts: { a: ['Stripe'] }, latest: [] };
  const r = recheckFirms(shown, answer, { scores: { deck: 9 }, company: { stage: 'Seed', sectors: ['Fintech'] } }, SC);
  assert.deepEqual(r.firms.map((f) => [f.slug, f.tier, f.position]), [['b', 'best', 1], ['c', 'strong', 2], ['d', 'strong', 3], ['a', 'held', 4]]);
  assert.equal(r.firms[3].reasons[0].text, 'Holds a competitor: Stripe.');
  assert.deepEqual(r.recheck.held, [{ slug: 'a', holds: ['Stripe'] }]);
});

test('no conflict: the 2 shown firms keep places 1 and 2, the new picks follow; under 8 everything is "aim"', () => {
  const shown = [{ slug: 'a', name: 'A' }, { slug: 'b', name: 'B' }];
  const answer = { firms: [F('c', 50), F('a', 45), F('d', 40), F('e', 30), F('f', 20), F('g', 10)], conflicts: {}, latest: [] };
  const lo = recheckFirms(shown, answer, { scores: { deck: 6 }, company: { stage: 'Seed' } }, SC);
  assert.deepEqual(lo.firms.map((f) => f.slug), ['a', 'b', 'c', 'd', 'e']); assert.ok(lo.firms.every((f) => f.tier === 'aim'));
});

test('the picker call: a time-out is tried again up to twice, and the tries are counted', async () => {
  const real = globalThis.fetch;
  try {
    let n = 0;
    globalThis.fetch = async () => { n++; if (n < 3) { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } return new Response(JSON.stringify({ firms: [] }), { status: 200 }); };
    const a = await callPicker('https://db', {}, {}); assert.equal(a.tries, 3); assert.ok(a.answer); assert.equal(a.misses.length, 2);
    n = 0;
    globalThis.fetch = async () => { n++; return new Response('{"message":"canceling statement due to statement timeout","code":"57014"}', { status: 500 }); };
    const b = await callPicker('https://db', {}, {}); assert.equal(b.tries, 3); assert.equal(b.answer, null); assert.match(b.reason, /try 3/);
    n = 0;
    globalThis.fetch = async () => { n++; return new Response('{"message":"no such function"}', { status: 404 }); };
    const c = await callPicker('https://db', {}, {}); assert.equal(c.tries, 1); assert.equal(n, 1);   // not a time-out: no retry
  } finally { globalThis.fetch = real; }
});
