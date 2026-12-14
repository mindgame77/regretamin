import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, TOOLS, callTool } from './_core.js';
import { serve } from './index.js';
import { wellKnown } from '../_middleware.js';

const fakeRpc = (answers, calls = []) => async (fn, args) => { calls.push([fn, args]); const a = answers[fn]; return typeof a === 'function' ? a(args) : a; };

test('initialize and lists', async () => {
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, {});
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.ok(r.result.instructions.includes('Regretamin'));
  const t = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, {});
  assert.equal(t.result.tools.length, 5);
  assert.ok(TOOLS.every((x) => x.annotations.readOnlyHint));
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }, {}), null);
  const p = await handle({ jsonrpc: '2.0', id: 3, method: 'prompts/get', params: { name: 'check_before_meeting', arguments: { firm: 'Accel' } } }, {});
  assert.ok(p.result.messages[0].content.text.includes('Accel'));
});

test('check_firm: several matches are free', async () => {
  const calls = [];
  const rpc = fakeRpc({ firm_suggest: [{ slug: 'a1', name: 'Alpha One' }, { slug: 'a2', name: 'Alpha Two' }] }, calls);
  const r = await callTool('check_firm', { firm: 'alpha' }, rpc);
  assert.ok(r.content[0].text.includes('Several firms'));
  assert.ok(!calls.some(([fn]) => fn === 'mcp_charge'));
});

test('check_firm: found is charged 1 quarter', async () => {
  const calls = [];
  const rpc = fakeRpc({ firm_suggest: [{ slug: 'accel', name: 'Accel' }, { slug: 'accelr8', name: 'Accelr8' }],
    mcp_firm: { slug: 'accel', name: 'Accel', page: 'https://regretamin.com/vc/accel/', activity: { deals_now: 46, deals_prev: 41, led_now: 19 }, stages: ['Seed'] },
    mcp_charge: { status: 'ok', left: 39.75 } }, calls);
  const r = await callTool('check_firm', { firm: 'Accel' }, rpc);
  assert.ok(r.content[0].text.includes('46 deals'));
  assert.ok(r.content[0].text.includes('This lookup: 0.25 credits. Left: 39.75 credits.'));
  assert.deepEqual(calls.find(([fn]) => fn === 'mcp_charge')[1].p_quarters, 1);
});

test('out of credits answers with the pricing link', async () => {
  const rpc = fakeRpc({ mcp_rounds: { stage: 'Seed', rounds: 5, p25: 1e6, median: 2e6, p75: 3e6, months: 24 }, mcp_charge: { status: 'out', left: 0 } });
  const r = await callTool('similar_rounds', { stage: 'Seed' }, rpc);
  assert.ok(r.content[0].text.includes('/plans/'));
});

test('no token gives 401 with resource metadata', async () => {
  const res = await serve(new Request('https://regretamin.com/mcp', { method: 'POST', body: '{}' }), { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'k' });
  assert.equal(res.status, 401);
  assert.ok(res.headers.get('www-authenticate').includes('resource_metadata="https://regretamin.com/.well-known/oauth-protected-resource/mcp"'));
});

test('protected resource metadata names Supabase', async () => {
  const r = await wellKnown(new URL('https://regretamin.com/.well-known/oauth-protected-resource/mcp'), { SUPABASE_URL: 'https://x.supabase.co' });
  const j = await r.json();
  assert.deepEqual(j.authorization_servers, ['https://x.supabase.co/auth/v1']);
  assert.equal(j.resource, 'https://regretamin.com/mcp');
});
