// People you know: the background check's handler, with the database and the model replaced by stand-ins. Invented names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../li-check-run.js';

const env = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', ANTHROPIC_API_KEY: 'k' };
const KEY = 'a'.repeat(64);
const item = (slug) => ({ slug, person: 'Lea Winter', title: 'Founder', company: 'Stay', kind: 'founder', target_id: 11, target: 'Stay', site: 'stay.example' });
const yes = { content: [{ type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://stay.example/team' }] },
  { type: 'text', text: JSON.stringify({ answers: [{ i: 1, verdict: 'yes', url: 'https://stay.example/team' }] }) }] };
function db(todos) {
  const calls = [];
  const fetch = async (url, opt) => {
    const fn = url.split('/rpc/')[1], args = JSON.parse(opt.body); calls.push({ fn, args });
    if (fn === 'li_bg_todo') { const t = todos.shift(); return { ok: t !== undefined, json: async () => t }; }
    if (fn === 'li_bg_verdicts') return { ok: true, json: async () => args.p_items.length };
    return { ok: false, json: async () => null };
  };
  return { fetch, calls };
}

test('no key, or a short one: forbidden, and the database is never asked', async () => {
  const d = db([]);
  assert.equal((await run(env, '', d)).status, 403); assert.equal((await run(env, 'short', d)).status, 403); assert.equal(d.calls.length, 0);
});
test('a key the database does not know: forbidden', async () => {
  const d = db([null]);
  assert.equal((await run(env, KEY, Object.assign(d, { search: async () => yes }))).status, 403);
});
test('nobody waiting: nothing is asked of the model', async () => {
  const d = db([{ items: [] }]); let asked = 0;
  const r = await run(env, KEY, Object.assign(d, { search: async () => { asked++; return yes; } }));
  assert.deepEqual(await r.json(), { checked: 0, confirmed: 0 }); assert.equal(asked, 0);
});
test('two rounds for the same account, answers saved for that account with the key', async () => {
  const d = db([{ user: 'u1', items: [item('a')] }, { user: 'u1', items: [item('b')] }]);
  const r = await run(env, KEY, Object.assign(d, { search: async () => yes, now: () => 0 }));
  assert.deepEqual(await r.json(), { checked: 2, confirmed: 2 });
  assert.deepEqual(d.calls.map((c) => c.fn), ['li_bg_todo', 'li_bg_verdicts', 'li_bg_todo', 'li_bg_verdicts']);
  assert.equal(d.calls[2].args.p_user, 'u1'); assert.equal(d.calls[1].args.p_user, 'u1'); assert.equal(d.calls[1].args.p_key, KEY);
  assert.equal(d.calls[1].args.p_items[0].status, 'yes');
});
test('a slow first round: no second one in the same call', async () => {
  const d = db([{ user: 'u1', items: [item('a')] }, { user: 'u1', items: [item('b')] }]); let t = 0;
  const r = await run(env, KEY, Object.assign(d, { search: async () => { t = 40000; return yes; }, now: () => t }));
  assert.deepEqual(await r.json(), { checked: 1, confirmed: 1 });
});
test('the model cannot be reached: nothing is saved', async () => {
  const d = db([{ user: 'u1', items: [item('a')] }]);
  const r = await run(env, KEY, Object.assign(d, { search: async () => ({ error: 'model_529' }) }));
  assert.equal((await r.json()).error, 'model_529'); assert.ok(!d.calls.some((c) => c.fn === 'li_bg_verdicts'));
});
