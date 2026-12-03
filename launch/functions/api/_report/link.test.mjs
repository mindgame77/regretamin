import test from 'node:test';
import assert from 'node:assert/strict';
import { publicUrl, directUrl, isPdf, readLimited, fetchPdf, MAX_BYTES } from './link.js';
import { onRequestPost } from '../report-link.js';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 10]);
const res = (body, init = {}) => new Response(body, init);

test('only https names on the public internet', () => {
  assert.ok(publicUrl('https://decks.acme-invented.io/a.pdf'));
  for (const bad of ['http://a.io/x.pdf', 'ftp://a.io/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://localhost/x', 'https://printer.local/x', 'https://u:p@a.io/x', 'https://a.io:8443/x', 'https://[::1]/x', 'https://2130706433/x', 'https://svc.internal/x', 'not a url', ''])
    assert.equal(publicUrl(bad), null, bad);
});
test('Drive and Dropbox links become direct downloads; other pages are left alone', () => {
  assert.equal(directUrl(publicUrl('https://drive.google.com/file/d/abcDEF123456xyz/view?usp=sharing')).toString(), 'https://drive.google.com/uc?export=download&id=abcDEF123456xyz');
  assert.equal(directUrl(publicUrl('https://drive.google.com/open?id=abcDEF123456xyz')).searchParams.get('id'), 'abcDEF123456xyz');
  assert.equal(directUrl(publicUrl('https://docs.google.com/presentation/d/abcDEF123456xyz/edit')).hostname, 'docs.google.com');
  const d = directUrl(publicUrl('https://www.dropbox.com/s/abc/deck.pdf?dl=0'));
  assert.equal(d.hostname, 'dl.dropboxusercontent.com'); assert.equal(d.searchParams.get('raw'), '1'); assert.equal(d.searchParams.get('dl'), null);
  assert.equal(directUrl(publicUrl('https://a.io/x.pdf')).toString(), 'https://a.io/x.pdf');
});
test('the first bytes decide, not the name', () => {
  assert.ok(isPdf(PDF)); assert.ok(!isPdf(new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c]))); assert.ok(!isPdf(new Uint8Array(3)));
});
test('the size limit stops a long body', async () => {
  assert.equal((await readLimited(res('x'.repeat(50)), 10)).error, 'too_large');
  assert.equal((await readLimited(res('x', { headers: { 'content-length': String(MAX_BYTES + 1) } }))).error, 'too_large');
  assert.equal((await readLimited(res(PDF))).bytes.length, PDF.length);
});
test('fetchPdf: a PDF, a page, a redirect to a private address, a loop, a failure', async () => {
  assert.equal((await fetchPdf('https://a.io/deck.pdf', async () => res(PDF))).name, 'deck.pdf');
  assert.equal((await fetchPdf('https://a.io/x', async () => res(PDF))).name, 'deck.pdf');
  assert.equal((await fetchPdf('https://a.io/x.pdf', async () => res('<html>'))).error, 'not_pdf');
  assert.equal((await fetchPdf('https://a.io/x.pdf', async () => res('', { status: 302, headers: { location: 'https://127.0.0.1/x' } }))).error, 'bad_link');
  assert.equal((await fetchPdf('https://a.io/x.pdf', async () => res('', { status: 302, headers: { location: '/x.pdf' } }))).error, 'bad_link');   // loops end after 3 hops
  assert.equal((await fetchPdf('https://a.io/x.pdf', async () => res('', { status: 404 }))).error, 'unreachable');
  assert.equal((await fetchPdf('https://a.io/x.pdf', async () => { throw new Error('down'); })).error, 'unreachable');
  assert.equal((await fetchPdf('http://a.io/x.pdf', async () => res(PDF))).error, 'bad_link');
  let calls = 0; const hop = await fetchPdf('https://a.io/a', async (u) => (calls++ === 0 ? res('', { status: 301, headers: { location: 'https://b.io/deck.pdf' } }) : res(PDF)));
  assert.equal(hop.bytes.length, PDF.length);
});

const ctx = (env, headers, body, mocks) => ({ env, request: new Request('https://x/api/report-link', { method: 'POST', headers, body: JSON.stringify(body) }) });
test('the endpoint: off, signed out, not allowed, refused link, saved', async () => {
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (u, init) => {
    seen.push(String(u));
    if (String(u).includes('/auth/v1/user')) return init.headers.authorization === 'Bearer good' ? res(JSON.stringify({ id: 'u-1', email: 'a@x.io' })) : res('', { status: 401 });
    if (String(u).includes('/storage/v1/object/decks/')) return res('{}');
    if (String(u) === 'https://a.io/deck.pdf') return res(PDF);
    if (String(u) === 'https://a.io/page') return res('<html>');
    return res('', { status: 404 });
  };
  try {
    const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'k', REPORT_ONE: 'a@x.io' };
    assert.equal((await onRequestPost(ctx({ REPORT_ONE: 'off' }, { authorization: 'Bearer good' }, { url: 'https://a.io/deck.pdf' }))).status, 404);
    assert.equal((await onRequestPost(ctx(env, {}, { url: 'https://a.io/deck.pdf' }))).status, 400);
    assert.equal((await onRequestPost(ctx(env, { authorization: 'Bearer bad' }, { url: 'https://a.io/deck.pdf' }))).status, 401);
    assert.equal((await onRequestPost(ctx({ ...env, REPORT_ONE: 'other@x.io' }, { authorization: 'Bearer good' }, { url: 'https://a.io/deck.pdf' }))).status, 404);
    const n = seen.length;
    assert.equal((await onRequestPost(ctx(env, { authorization: 'Bearer good' }, { url: 'https://127.0.0.1/a.pdf' }))).status, 400);
    assert.equal((await onRequestPost(ctx(env, { authorization: 'Bearer good' }, { url: 'https://a.io/page' }))).status, 422);
    assert.ok(!seen.slice(n).some((u) => u.includes('/storage/')), 'nothing is stored for a refused link');
    const ok = await onRequestPost(ctx(env, { authorization: 'Bearer good' }, { url: 'https://a.io/deck.pdf' }));
    const j = await ok.json();
    assert.equal(ok.status, 200); assert.ok(j.path.startsWith('u-1/')); assert.equal(j.size, PDF.length);
  } finally { globalThis.fetch = real; }
});
