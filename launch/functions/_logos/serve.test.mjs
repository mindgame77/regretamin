// /assets/logos/* from the R2 bucket (14 Dec 2026). A stand-in bucket with invented logos; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serveLogo, logoResponse, listNames, LISTS } from './serve.js';
import { onRequest } from '../assets/logos/[[path]].js';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
function bucket(names, o = {}) {
  const files = new Map(names.map((n) => [n, n.endsWith('.json') ? new TextEncoder().encode(o.json || '{"acme":"123"}') : PNG]));
  const calls = { get: 0, list: 0 };
  return {
    calls,
    async get(k) { calls.get++; const b = files.get(k); return b ? { body: new Blob([b]).stream(), arrayBuffer: async () => b.buffer, httpEtag: '"e-' + k + '"', httpMetadata: { contentType: k.endsWith('.png') ? 'image/png' : 'application/json' } } : null; },
    async list({ prefix, cursor, limit }) {
      calls.list++; const all = [...files.keys()].filter((k) => k.startsWith(prefix)).sort(); const from = cursor ? Number(cursor) : 0;
      const page = all.slice(from, from + Math.min(limit, o.page || 1000));
      return { objects: page.map((key) => ({ key })), truncated: from + page.length < all.length, cursor: String(from + page.length) };
    },
  };
}
function fakeCache() { const m = new Map(); return { m, async match(r) { const x = m.get(r.url); return x ? x.clone() : undefined; }, async put(r, res) { m.set(r.url, res); } }; }
const NAMES = ['f-sequoia.png', 'f-a16z.png', 'f-y-combinator.png', 'c-stripe.png', 'u-stanford.png', 's-42.png', 'startups.json'];
const ctx = (path, o = {}) => ({ request: new Request('https://regretamin.com/assets/logos/' + path + (o.q || ''), { method: o.method || 'GET' }), env: o.env === undefined ? { LOGOS: o.b || bucket(NAMES) } : o.env, params: { path: path.split('/') }, waitUntil: o.wait });

test('a picture comes from the bucket with its type, a day of cache and its etag', async () => {
  globalThis.caches = { default: fakeCache() };
  const r = await serveLogo(ctx('f-sequoia.png'));
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
  assert.equal(r.headers.get('cache-control'), 'public, max-age=86400'); assert.equal(r.headers.get('etag'), '"e-f-sequoia.png"');
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [...PNG]);
  for (const n of ['u-stanford.png', 'c-stripe.png', 's-42.png']) assert.equal((await serveLogo(ctx(n))).status, 200, n);
});

test('a missing logo is a 404, so pages show initials as before', async () => {
  globalThis.caches = { default: fakeCache() };
  const r = await serveLogo(ctx('f-nobody.png')); assert.equal(r.status, 404); assert.equal(r.headers.get('cache-control'), 'public, max-age=3600');
});

test('firms.json and companies.json are the f- and c- names in the bucket, sorted, in the old shape', async () => {
  globalThis.caches = { default: fakeCache() };
  const f = await serveLogo(ctx('firms.json', { q: '?v=r2' }));
  assert.equal(f.headers.get('content-type'), 'application/json'); assert.equal(f.headers.get('cache-control'), 'public, max-age=600');
  assert.deepEqual(await f.json(), ['a16z', 'sequoia', 'y-combinator']);
  assert.deepEqual(await (await serveLogo(ctx('companies.json'))).json(), ['stripe']);
  assert.deepEqual(LISTS, { 'firms.json': 'f-', 'companies.json': 'c-', 'startup-ids.json': 's-' });
});

test('startups.json is the file kept in the bucket', async () => {
  globalThis.caches = { default: fakeCache() };
  assert.deepEqual(await (await serveLogo(ctx('startups.json'))).json(), { acme: '123' });
});

test('more than one page of names: all of them', async () => {
  const many = []; for (let i = 0; i < 2500; i++) many.push(`f-firm-${String(i).padStart(4, '0')}.png`);
  const b = bucket(many, { page: 1000 });
  const names = await listNames(b, 'f-'); assert.equal(names.length, 2500); assert.equal(b.calls.list, 3);
});

test('the edge cache answers the second time; the ?v= tag does not split it', async () => {
  const c = fakeCache(); globalThis.caches = { default: c }; const b = bucket(NAMES); const waits = [];
  await serveLogo(ctx('f-sequoia.png', { b, wait: (p) => waits.push(p) })); await Promise.all(waits);
  await serveLogo(ctx('f-sequoia.png', { b, q: '?v=x' }));
  assert.equal(b.calls.get, 1);
  await serveLogo(ctx('firms.json', { b, q: '?v=1' })); await serveLogo(ctx('firms.json', { b, q: '?v=2' }));
  assert.equal(b.calls.list, 1);
});

test('only plain logo names: no folders, no other files, no other methods', async () => {
  globalThis.caches = { default: fakeCache() };
  for (const p of ['../secrets.png', 'a/b.png', 'F-Sequoia.png', 'f-x.svg', 'f-x.png.exe', '.png', '']) {
    const c = ctx(p); if (p === '') c.params = {}; assert.equal((await serveLogo(c)).status, 404, p);
  }
  assert.equal((await serveLogo(ctx('f-sequoia.png', { method: 'POST' }))).status, 405);
  const h = await serveLogo(ctx('f-sequoia.png', { method: 'HEAD' })); assert.equal(h.status, 200); assert.equal(await h.text(), '');
});

test('no bucket bound: 404, never an error page', async () => {
  globalThis.caches = { default: fakeCache() };
  assert.equal((await serveLogo(ctx('f-sequoia.png', { env: {} }))).status, 404);
  assert.equal((await logoResponse('firms.json', null)).status, 404);
});

test('the route file hands everything to serveLogo', async () => {
  globalThis.caches = { default: fakeCache() };
  assert.equal((await onRequest(ctx('f-a16z.png'))).status, 200);
});

test('startup-ids.json: the ids of every s-*.png in the bucket, as numbers, in order (read by v2_startup_logos_sync)', async () => {
  globalThis.caches = { default: fakeCache() };
  const b = bucket(['s-42.png', 's-7.png', 's-1000.png', 's-x.png', 'f-sequoia.png', 'startups.json']);
  const r = await serveLogo(ctx('startup-ids.json', { b }));
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), [7, 42, 1000]);
});
