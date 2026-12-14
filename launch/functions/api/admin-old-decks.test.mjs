// The one-time "Delete old deck files" function (3 Dec 2026). A stand-in storage service with invented files; nothing real is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { handle, oldFiles, onRequest } from './admin-old-decks.js';
const require = createRequire(import.meta.url);
const UI = require('../../js/admin-decks.js');

const SB = 'https://db.example', ENV = { SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_KEY: 'svc-key' };
const U1 = '11111111-aaaa-4aaa-8aaa-111111111111', U2 = '22222222-bbbb-4bbb-8bbb-222222222222';
const R_LIVE = 'aaaaaaaa-0000-4000-8000-00000000aaaa', R_GONE1 = 'bbbbbbbb-0000-4000-8000-00000000bbbb', R_GONE2 = 'cccccccc-0000-4000-8000-00000000cccc';
const MB = 1048576;

// The stand-in: ready_reports rows, bucket contents, an admin flag; records every call. Folders have id null, as the real service lists them.
function world(o) {
  o = o || {};
  const w = {
    admin: o.admin !== false, reports: o.reports || [{ id: R_LIVE, deck_path: `${U1}/live-deck.pdf` }],
    buckets: o.buckets || {
      decks: [`${U1}/live-deck.pdf`, `${U1}/old-deck-a.pdf`, `${U2}/old-deck-b.pdf`, `${U2}/old-deck-c.pdf`],
      'deck-slides': [`${U1}/${R_LIVE}/1.jpg`, `${U1}/${R_LIVE}/2.jpg`, `${U1}/${R_GONE1}/1.jpg`, `${U2}/${R_GONE2}/1.jpg`, `${U2}/${R_GONE2}/2.jpg`],
    },
    size: (b, n) => (b === 'decks' ? 40 * MB : 100000), calls: [], deleted: [], failList: o.failList || false, failReports: o.failReports || false, throwDelete: o.throwDelete || false,
  };
  w.fetch = async (url, init) => {
    init = init || {}; const method = init.method || 'GET'; w.calls.push({ url, method, headers: init.headers || {}, body: init.body });
    const ok = (j, s = 200) => new Response(JSON.stringify(j), { status: s });
    if (url.endsWith('/rpc/analytics_is_admin')) return ok(init.headers.authorization === 'Bearer good' ? w.admin : false);
    if (url.includes('/rest/v1/ready_reports')) { if (w.failReports) return ok({ message: 'x' }, 500); const [a, b] = (init.headers.range || '0-999').split('-').map(Number); return ok(w.reports.slice(a, b + 1)); }
    let m = url.match(/\/storage\/v1\/object\/list\/([a-z-]+)$/);
    if (m) {
      if (w.failList) return ok({}, 500);
      const { prefix, limit, offset } = JSON.parse(init.body); const all = w.buckets[m[1]].filter((n) => !w.deleted.includes(m[1] + '|' + n));
      const level = prefix ? prefix.split('/').length : 0, seen = new Map();
      for (const n of all) {
        if (prefix && !n.startsWith(prefix + '/')) continue; const parts = n.split('/'); if (parts.length <= level) continue;
        const nm = parts[level]; if (parts.length === level + 1) seen.set(nm, { name: nm, id: 'o-' + n, metadata: { size: w.size(m[1], n) } }); else if (!seen.has(nm)) seen.set(nm, { name: nm, id: null });
      }
      return ok([...seen.values()].slice(offset, offset + limit));
    }
    m = url.match(/\/storage\/v1\/object\/([a-z-]+)$/);
    if (m && method === 'DELETE') {
      if (w.throwDelete) throw new Error('network');
      const { prefixes } = JSON.parse(init.body); const gone = prefixes.filter((n) => w.buckets[m[1]].includes(n) && !w.deleted.includes(m[1] + '|' + n));
      gone.forEach((n) => w.deleted.push(m[1] + '|' + n)); return ok(gone.map((n) => ({ name: n })));
    }
    return ok({}, 404);
  };
  return w;
}
const req = (body, o) => { o = o || {}; return new Request('https://regretamin.com/api/admin-old-decks', { method: o.method || 'POST', headers: { authorization: o.auth === undefined ? 'Bearer good' : o.auth, 'content-type': 'application/json' }, body: o.method === 'GET' ? undefined : JSON.stringify(body) }); };
const run = async (w, body, o) => { const r = await handle(req(body, o), ENV, w.fetch); return { status: r.status, j: await r.json() }; };
const deletes = (w) => w.calls.filter((c) => c.method === 'DELETE');
const OLD_DECKS = 3, OLD_SLIDES = 3, OLD = OLD_DECKS + OLD_SLIDES, OLD_BYTES = OLD_DECKS * 40 * MB + OLD_SLIDES * 100000;

test('anyone but an admin gets "not found": no token, wrong token, not an admin, wrong method, a failing check; nothing is read or listed', async () => {
  for (const [name, w, body, o] of [
    ['no token', world(), { mode: 'count' }, { auth: '' }], ['not an admin', world({ admin: false }), { mode: 'delete', expect: OLD }, {}],
    ['bad token', world(), { mode: 'count' }, { auth: 'Bearer bad' }], ['get', world(), { mode: 'count' }, { method: 'GET' }]]) {
    const r = await run(w, body, o); assert.equal(r.status, 404, name); assert.deepEqual(r.j, { error: 'not found' }, name);
    assert.ok(!w.calls.some((c) => /ready_reports|storage/.test(c.url)), name + ': nothing was read'); assert.equal(deletes(w).length, 0);
  }
  const broken = async () => { throw new Error('down'); };
  assert.equal((await handle(req({ mode: 'count' }), ENV, broken)).status, 404, 'a failing admin check is "not found"');
  assert.equal((await handle(req({ mode: 'count' }), { SUPABASE_URL: SB }, world().fetch)).status, 404, 'no database address');
});

test('the admin check uses the caller\'s own token, and the service key is used only after it', async () => {
  const w = world(); await run(w, { mode: 'count' });
  assert.equal(w.calls[0].url, `${SB}/rest/v1/rpc/analytics_is_admin`); assert.equal(w.calls[0].headers.authorization, 'Bearer good'); assert.equal(w.calls[0].headers.apikey, 'anon');
  assert.ok(w.calls.slice(1).every((c) => c.headers.authorization === 'Bearer svc-key'));
  const none = await handle(req({ mode: 'count' }), { SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon' }, world().fetch);
  assert.equal(none.status, 503, 'an admin with no service key set: not configured, nothing changed');
});

test('count: how many old files and their size; changes nothing', async () => {
  const w = world(), r = await run(w, { mode: 'count' });
  assert.equal(r.status, 200); assert.deepEqual(r.j, { files: OLD, bytes: OLD_BYTES });
  assert.equal(deletes(w).length, 0); assert.ok(w.calls.every((c) => c.method !== 'DELETE' && c.method !== 'PATCH' && c.method !== 'PUT'));
});

test('the rule: a deck is old when no report has it as deck_path; slides are old when no report has the id in the path', () => {
  const reports = { ids: new Set([R_LIVE]), paths: new Set([`${U1}/live-deck.pdf`]) };
  const listed = { decks: [{ name: `${U1}/live-deck.pdf`, size: 1 }, { name: `${U1}/other.pdf`, size: 2 }], 'deck-slides': [{ name: `${U1}/${R_LIVE}/1.jpg`, size: 3 }, { name: `${U1}/${R_GONE1}/1.jpg`, size: 4 }, { name: 'stray.jpg', size: 5 }] };
  assert.deepEqual(oldFiles(reports, listed).map((o) => o.size), [2, 4, 5]);   // stray.jpg: no report id in its path, same as the count script
});

test('delete with the count just shown: deletes exactly the old files and nothing of an existing report', async () => {
  const w = world(), r = await run(w, { mode: 'delete', expect: OLD });
  assert.deepEqual(r.j, { deleted: OLD, failed: 0 });
  assert.deepEqual(w.deleted.sort(), [`decks|${U1}/old-deck-a.pdf`, `decks|${U2}/old-deck-b.pdf`, `decks|${U2}/old-deck-c.pdf`, `deck-slides|${U1}/${R_GONE1}/1.jpg`, `deck-slides|${U2}/${R_GONE2}/1.jpg`, `deck-slides|${U2}/${R_GONE2}/2.jpg`].sort());
  assert.ok(!w.deleted.some((d) => d.includes('live-deck') || d.includes(R_LIVE)), 'the existing report\'s files are untouched');
  assert.deepEqual((await run(w, { mode: 'count' })).j, { files: 0, bytes: 0 }, 'afterwards there are none');
});

test('delete when the count differs from the one shown: stop, delete nothing, say the new count', async () => {
  for (const expect of [OLD - 1, OLD + 1, 0, '6', null, undefined, 6.5]) {
    const w = world(), r = await run(w, { mode: 'delete', expect });
    assert.equal(r.status, 409, String(expect)); assert.equal(r.j.error, 'changed'); assert.equal(r.j.files, OLD); assert.equal(deletes(w).length, 0);
  }
});

test('anything that cannot be read in full: nothing is deleted (reports, listing)', async () => {
  for (const o of [{ failReports: true }, { failList: true }]) {
    const w = world(o), r = await run(w, { mode: 'delete', expect: OLD });
    assert.equal(r.status, 502); assert.deepEqual(r.j, { error: 'could_not_read' }); assert.equal(deletes(w).length, 0);
  }
});

test('a bad request, and a failing delete, are reported as counts', async () => {
  assert.equal((await run(world(), { mode: 'wipe' })).status, 400); assert.equal((await run(world(), {})).status, 400);
  const w = world({ throwDelete: true }), r = await run(w, { mode: 'delete', expect: OLD });
  assert.deepEqual(r.j, { deleted: 0, failed: OLD });
});

test('more than one page of reports and of files: all of them are read, and deletes go in chunks', async () => {
  const many = []; for (let i = 0; i < 250; i++) many.push(`${U2}/old-${i}.pdf`);
  const reports = []; for (let i = 0; i < 1500; i++) reports.push({ id: `dddddddd-0000-4000-8000-${String(i).padStart(12, '0')}`, deck_path: `${U1}/k-${i}.pdf` });
  const keep = reports.map((r) => r.deck_path);
  const w = world({ reports, buckets: { decks: [...keep, ...many], 'deck-slides': [] } });
  assert.deepEqual((await run(w, { mode: 'count' })).j.files, 250);
  const r = await run(w, { mode: 'delete', expect: 250 }); assert.equal(r.j.deleted, 250); assert.ok(deletes(w).length >= 3, 'chunks of 100');
  assert.ok(w.deleted.every((d) => d.includes('/old-')), 'only the old ones');
});

test('responses and logs carry counts only: no file names, paths or user ids', async () => {
  const logs = []; const log = console.log; console.log = (...a) => logs.push(a.join(' '));
  try {
    for (const body of [{ mode: 'count' }, { mode: 'delete', expect: 1 }, { mode: 'delete', expect: OLD }]) {
      const w = world(); const r = await handle(req(body), ENV, w.fetch); const t = await r.text();
      for (const s of [U1, U2, R_LIVE, R_GONE1, R_GONE2, '.pdf', '.jpg', 'old-deck']) assert.ok(!t.includes(s), 'response: ' + s);
    }
    const w2 = world({ throwDelete: true }); await handle(req({ mode: 'delete', expect: OLD }), ENV, w2.fetch);
  } finally { console.log = log; }
  assert.ok(logs.length >= 1); for (const l of logs) { assert.match(l, /^admin-old-decks: deleted \d+, failed \d+$/); }
});

test('only onRequest is a route, and it answers every method as the same function', async () => {
  const mod = await import('./admin-old-decks.js'); assert.deepEqual(Object.keys(mod).filter((k) => /^onRequest/.test(k)), ['onRequest']);
  assert.equal(typeof onRequest, 'function');
  assert.ok(!/console\.(log|error|warn)\([^)]*(name|path|prefix|user)/i.test(fs.readFileSync(new URL('./admin-old-decks.js', import.meta.url), 'utf8')), 'no log of names');
});

// ---- the Admin page line ----------------------------------------------------------------------------------------------------------------
function fakeHost() { const h = { html: '', clicks: [], set innerHTML(v) { this.html = v; }, get innerHTML() { return this.html; }, querySelector(sel) { return /go/.test(sel) && /adm-olddecks-go/.test(this.html) ? { addEventListener: (e, fn) => this.clicks.push(fn) } : null; } }; return h; }
const stub = (seq) => { const calls = []; return { calls, fetch: async (url, init) => { calls.push(JSON.parse(init.body)); const [status, j] = seq.shift(); return { ok: status < 300, status, json: async () => j }; } }; };

test('the page line: "Old deck files: N files, X MB" and a button; asks once; shows "Deleted N files"; the button goes at 0', async () => {
  const s = stub([[200, { files: 53, bytes: 164305809 }], [200, { deleted: 53, failed: 0 }], [200, { files: 0, bytes: 0 }]]), host = fakeHost(), asked = [];
  await UI.mount(host, { token: 't', fetch: s.fetch, confirm: (m) => { asked.push(m); return true; } });
  assert.match(host.html, /Old deck files: 53 files, 157 MB/); assert.match(host.html, /Delete old deck files/); assert.equal(host.clicks.length, 1);
  await host.clicks[0]();
  assert.deepEqual(asked, ['Delete 53 files for good? This cannot be undone.']);
  assert.deepEqual(s.calls, [{ mode: 'count' }, { mode: 'delete', expect: 53 }, { mode: 'count' }]);
  assert.match(host.html, /Deleted 53 files/); assert.match(host.html, /Old deck files: 0 files/); assert.ok(!/Delete old deck files/.test(host.html), 'no button at 0');
});

test('the page line: "No" in the question deletes nothing; a changed count shows the new count and deletes nothing', async () => {
  let s = stub([[200, { files: 6, bytes: 100 }]]), host = fakeHost();
  await UI.mount(host, { token: 't', fetch: s.fetch, confirm: () => false }); await host.clicks[0]();
  assert.deepEqual(s.calls, [{ mode: 'count' }], 'no delete call');
  s = stub([[200, { files: 6, bytes: 100 }], [409, { error: 'changed', files: 7, bytes: 200 }]]); host = fakeHost();
  await UI.mount(host, { token: 't', fetch: s.fetch, confirm: () => true }); await host.clicks[0]();
  assert.match(host.html, /Old deck files: 7 files/); assert.ok(!/Deleted/.test(host.html)); assert.equal(s.calls.length, 2);
});

test('the page line: no file names; one file reads "1 file"; a failed count says so', async () => {
  const host = fakeHost(); await UI.mount(host, { token: 't', fetch: stub([[200, { files: 1, bytes: 2097152 }]]).fetch, confirm: () => true });
  assert.match(host.html, /Old deck files: 1 file, 2 MB/);
  const bad = fakeHost(); await UI.mount(bad, { token: 't', fetch: stub([[404, { error: 'not found' }]]).fetch, confirm: () => true }); assert.match(bad.html, /could not count/);
});
