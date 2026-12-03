// Task 2 (3 Dec): the closed old endpoints answer 410 to every method, before any sign-in check, database call, model call or charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const FILES = ['ready.js', 'ready-view.js', 'ready-demo.js', 'research.js'];
const mods = {};
for (const f of FILES) mods[f] = await import(new URL('./' + f, import.meta.url).href);
const readAll = fs.readdirSync(new URL('./', import.meta.url)).filter((f) => /^ready.*\.js$|^research\.js$/.test(f));

test('every /api/ready* file and /api/research is closed (none was forgotten)', () => {
  assert.deepEqual(readAll.sort(), [...FILES].sort());
});

test('each closed address exports one route, onRequest, and no method handler that could run first', () => {
  for (const f of FILES) {
    const names = Object.keys(mods[f]).filter((k) => /^onRequest/.test(k));
    assert.deepEqual(names, ['onRequest'], f);
  }
});

test('410 with a plain message to every method; no network call, no database call, no model call, no credit taken', async () => {
  const calls = []; const realFetch = globalThis.fetch;
  globalThis.fetch = async (...a) => { calls.push(String(a[0])); throw new Error('no network in this test'); };
  try {
    // an env that WOULD work: keys for the database and both models, and a good sign-in token
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', SUPABASE_SERVICE_KEY: 's', ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g' };
    for (const f of FILES) for (const method of ['POST', 'GET', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const body = method === 'GET' || method === 'OPTIONS' ? undefined : JSON.stringify({ id: '11111111-1111-1111-1111-111111111111' });
      const request = new Request('https://regretamin.com/api/' + f.replace('.js', ''), { method, headers: { authorization: 'Bearer good', 'content-type': 'application/json' }, body });
      const res = await mods[f].onRequest({ request, env, waitUntil() { throw new Error('nothing may run in the background'); } });
      assert.equal(res.status, 410, `${f} ${method}`);
      const j = await res.json();
      assert.equal(j.error, 'gone'); assert.match(j.message, /closed/);
      assert.equal(res.headers.get('cache-control'), 'no-store');
    }
    assert.deepEqual(calls, [], 'no request left the function');
  } finally { globalThis.fetch = realFetch; }
});

test('the closed answer does not read the request, the sign-in or the environment', async () => {
  const touch = []; const env = new Proxy({}, { get(_, k) { touch.push('env.' + String(k)); return undefined; } });
  const request = new Proxy(new Request('https://regretamin.com/api/ready', { method: 'POST' }), { get(t, k) { touch.push('request.' + String(k)); const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
  for (const f of FILES) await mods[f].onRequest({ request, env });
  assert.deepEqual(touch, []);
});

test('nothing on the site still calls them: no built-page script, no shipped script, no function other than the old files', () => {
  const root = new URL('../../../', import.meta.url);
  const shipped = fs.readdirSync(new URL('launch/js/', root)).filter((f) => f.endsWith('.js') && !/^ready(-report)?\.js$/.test(f) && !f.endsWith('.test.js'));
  for (const f of shipped) assert.ok(!/\/api\/(ready|research)/.test(fs.readFileSync(new URL('launch/js/' + f, root), 'utf8')), f);
  const build = fs.readFileSync(new URL('launch/build.py', root), 'utf8');
  assert.ok(!/'js\/ready\.js'|'js\/ready-report\.js'/.test(build), 'the old page scripts are not copied into the site');
});
