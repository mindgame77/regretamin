// /api/mi-match (launch/functions/api/mi-match.js) since 20 Dec 2026: the research bot does the AI work (supabase/functions/ai-bot).
// The endpoint never calls a model; it says what waits for the bot and wakes it at most once a minute per report.
// The database and the bot's webhook are faked; nothing is called for real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../launch/functions/api/mi-match.js';

const ID = '11111111-2222-3333-4444-555555555555';
const reply = (o, status = 200) => new Response(o === null ? null : JSON.stringify(o), { status });

function rig(state, todo) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    url = String(url);
    const fn = (/\/rpc\/(\w+)/.exec(url) || [])[1];
    if (fn) calls.push(fn);
    if (url.includes('/auth/v1/user')) return reply({ id: 'u' });
    if (url.includes('bot.test')) { calls.push('ping'); return reply({ ok: true }); }
    if (/anthropic|x\.ai/.test(url)) { calls.push('model'); return reply({}, 500); }
    if (fn === 'mi_facts_state') return reply(state);
    if (fn === 'mi_todo') return reply(todo || { pending: 0, lines: [] });
    return reply(null, 404);
  };
  const ctx = {
    env: { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'k', DECK_BOT_WEBHOOK_URL: 'https://bot.test/hook' },
    request: new Request('https://x.test/api/mi-match', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ report: ID }) }),
  };
  return { ctx, calls, done: () => { globalThis.fetch = real; } };
}

test('a deck with no facts yet waits for the bot, which is woken; no model is called', async () => {
  const r = rig({ newest: true, facts_report: null, has_record: true, current: [], gone: [] });
  try {
    const j = await (await onRequestPost(r.ctx)).json();
    assert.deepEqual(j, { done: false, waiting: 'facts', pending: 0 });
    assert.ok(r.calls.includes('ping')); assert.ok(!r.calls.includes('model'));
  } finally { r.done(); }
});
test('facts saved and lines not yet judged: waiting for the matching', async () => {
  const r = rig({ newest: true, facts_report: ID, has_record: true, current: [{ id: 1 }], gone: [] }, { pending: 42, lines: [{ id: 5 }] });
  try {
    const j = await (await onRequestPost(r.ctx)).json();
    assert.equal(j.waiting, 'match'); assert.equal(j.pending, 42); assert.equal(j.done, false); assert.ok(!r.calls.includes('model'));
  } finally { r.done(); }
});
test('nothing waits: done, and the bot is not woken', async () => {
  for (const [state, todo] of [[{ newest: true, facts_report: ID, has_record: true, current: [{ id: 1 }], gone: [] }, { pending: 0, lines: [] }],
                               [{ newest: true, facts_report: ID, has_record: true, current: [], gone: [] }, null],
                               [{ newest: true, facts_report: null, has_record: false, current: [], gone: [] }, null]]) {
    const r = rig(state, todo);
    try {
      assert.deepEqual(await (await onRequestPost(r.ctx)).json(), { done: true });
      assert.ok(!r.calls.includes('ping')); assert.ok(!r.calls.includes('model'));
    } finally { r.done(); }
  }
});
test('not the owner (or research not paid): 404 and nothing else', async () => {
  const r = rig(null);
  try { assert.equal((await onRequestPost(r.ctx)).status, 404); assert.ok(!r.calls.includes('ping')); } finally { r.done(); }
});
