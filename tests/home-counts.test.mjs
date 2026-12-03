// /api/home-counts: only whole numbers get through, a zero week shows nothing, and the answer is kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, onRequestGet } from '../launch/functions/api/home-counts.js';

test('only whole numbers above zero get through; a week needs its total', () => {
  const c = clean({ deals: { n: 83173, week: 2293 }, firms: { n: 5099, week: 0 }, startups: { n: '43297', week: 251 }, cases: { n: 667, week: 1.5 }, at: 'x', extra: { n: 1 } });
  assert.deepEqual(c, { deals: { n: 83173, week: 2293 }, firms: { n: 5099 }, startups: {}, cases: { n: 667 } });
  assert.deepEqual(clean(null), { deals: {}, firms: {}, startups: {}, cases: {} });
});

test('the database is asked for counts with the public key, and a failure is not kept', async () => {
  const real = globalThis.fetch; let asked = null;
  try {
    globalThis.fetch = async (u, o) => { asked = { u, o }; return new Response(JSON.stringify({ deals: { n: 10, week: 2 }, firms: { n: 3, week: 0 }, startups: { n: 7, week: 1 }, cases: { n: 4, week: 0 } })); };
    const ok = await onRequestGet({ env: { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon' }, request: new Request('https://regretamin.com/api/home-counts') });
    assert.equal(ok.status, 200); assert.match(ok.headers.get('cache-control'), /max-age=900/);
    assert.deepEqual(await ok.json(), { deals: { n: 10, week: 2 }, firms: { n: 3 }, startups: { n: 7, week: 1 }, cases: { n: 4 } });
    assert.ok(asked.u.endsWith('/rest/v1/rpc/v2_home_counts')); assert.equal(asked.o.headers.apikey, 'anon');
    globalThis.fetch = async () => new Response('no', { status: 404 });
    const bad = await onRequestGet({ env: { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon' }, request: new Request('https://regretamin.com/api/home-counts') });
    assert.equal(bad.status, 502); assert.equal(bad.headers.get('cache-control'), 'no-store');
  } finally { globalThis.fetch = real; }
});
