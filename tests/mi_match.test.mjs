// /api/mi-match (launch/functions/api/mi-match.js): a claim is always released, even when the model fails, the save fails, or the visitor leaves
// (a reload cuts the request; found 1 Dec 2026). The database and the model are faked; nothing is called for real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../launch/functions/api/mi-match.js';

const ID = '11111111-2222-3333-4444-555555555555';
const reply = (o, status = 200) => new Response(o === null ? null : JSON.stringify(o), { status });

function rig(opts = {}) {
  const calls = [], waits = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    url = String(url);
    const fn = (/\/rpc\/(\w+)/.exec(url) || [])[1];
    if (fn) calls.push(fn);
    if (url.includes('/auth/v1/user')) return reply({ id: 'u' });
    if (url.includes('api.anthropic.com')) {
      calls.push('model');
      if (opts.hold) await opts.hold;
      if (opts.modelStatus) return reply({}, opts.modelStatus);
      return reply({ content: [{ type: 'text', text: JSON.stringify({ matches: [{ line: 'l0', facts: ['f0'] }] }) }], usage: {} });
    }
    if (fn === 'mi_facts_state') return reply({ newest: false, facts_report: ID, has_record: false, current: [{ id: 1 }], gone: [] });
    if (fn === 'mi_todo') return reply({ upto: '2026-12-01T00:00:00Z', pending: 1, facts: [{ id: 1, have: 'x' }], lines: [{ id: 5, hash: 'h', text: 't', slug: 'a' }] });
    if (fn === 'mi_claim') return reply(opts.claim === false ? false : true);
    if (fn === 'mi_apply_matches') return opts.applyFails ? reply({ message: 'boom' }, 400) : reply(1);
    if (fn === 'mi_release') return reply(null, 204);
    return reply(null, 404);
  };
  const ctx = {
    env: { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'a' },
    request: new Request('https://x.test/api/mi-match', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ report: ID }) }),
    waitUntil: (p) => waits.push(p)
  };
  return { ctx, calls, waits, done: () => { globalThis.fetch = real; } };
}

test('a normal call saves the matches and releases its claim', async () => {
  const r = rig();
  try {
    const out = await (await onRequestPost(r.ctx)).json();
    assert.equal(out.step, 'match');
    assert.deepEqual(r.calls.filter((c) => /claim|apply|release/.test(c)), ['mi_claim', 'mi_apply_matches', 'mi_release']);
  } finally { r.done(); }
});

test('a model error releases the claim and saves nothing', async () => {
  const r = rig({ modelStatus: 529 });
  try {
    const out = await (await onRequestPost(r.ctx)).json();
    assert.equal(out.error, 'model_529');
    assert.ok(r.calls.includes('mi_release'));
    assert.ok(!r.calls.includes('mi_apply_matches'));
  } finally { r.done(); }
});

test('a failed save releases the claim', async () => {
  const r = rig({ applyFails: true });
  try {
    const out = await (await onRequestPost(r.ctx)).json();
    assert.equal(out.error, 'save_failed');
    assert.ok(r.calls.includes('mi_release'));
  } finally { r.done(); }
});

test('a claim that is not granted is not released (it is not ours) and costs no model call', async () => {
  const r = rig({ claim: false });
  try {
    const out = await (await onRequestPost(r.ctx)).json();
    assert.equal(out.busy, true);
    assert.ok(!r.calls.includes('model') && !r.calls.includes('mi_release'));
  } finally { r.done(); }
});

test('the visitor leaves while the model is working: the work goes on under waitUntil, saves and releases', async () => {
  let go; const hold = new Promise((ok) => { go = ok; });
  const r = rig({ hold });
  try {
    const pending = onRequestPost(r.ctx);                       // the page never reads this answer (reload)
    await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(r.waits.length, 1, 'the call registered itself with waitUntil');
    assert.ok(r.calls.includes('mi_claim') && !r.calls.includes('mi_release'));
    go();                                                        // the model answers after the page has gone
    await Promise.all(r.waits);
    assert.deepEqual(r.calls.filter((c) => /apply|release/.test(c)), ['mi_apply_matches', 'mi_release']);
    void pending;
  } finally { r.done(); }
});
