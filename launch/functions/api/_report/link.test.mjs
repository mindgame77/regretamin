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

// ---- SlideShare (4 Dec 2026) ---------------------------------------------------------------------------------------------------
import { isSlideshare, slidePics, picUrl, jpegSize, pdfOfJpegs, fetchSlideshare, embedPics, fetchPdf as fetchAny, isPdf as isPdfBytes2, SLIDES_MAX } from './link.js';
// the smallest thing jpegSize accepts: start marker, a frame header saying w x h with 3 components, end marker
const ssJpeg = (w, h) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
const ssPage = (n, key = 'deckkey-161004152759') => Array.from({ length: n }, (_, i) => `<img src="https://image.slidesharecdn.com/${key}/85/Invented-Deck-${i + 1}-320.jpg">`).join('') + '<img src="https://image.slidesharecdn.com/otherdeck-1/85/Related-1-320.jpg">';
const ssRes = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, body: null, arrayBuffer: async () => (typeof body === 'string' ? new TextEncoder().encode(body) : body).buffer });

test('SlideShare: the page lists the slide pictures; one per slide, in order, the first deck only', () => {
  const pics = slidePics(ssPage(3) + ssPage(3));
  assert.deepEqual(pics.map((p) => p.n), [1, 2, 3]); assert.equal(pics[0].key, 'deckkey-161004152759');
  assert.equal(picUrl(pics[1], 2048), 'https://image.slidesharecdn.com/deckkey-161004152759/75/Invented-Deck-2-2048.jpg');
  assert.equal(picUrl(pics[1], 320), 'https://image.slidesharecdn.com/deckkey-161004152759/85/Invented-Deck-2-320.jpg');
  const listed = slidePics('<img srcset="https://image.slidesharecdn.com/k1/85/D-1-320.jpg 320w, https://image.slidesharecdn.com/k1/90/D-1-2048.jpg 2048w">')[0];
  assert.equal(picUrl(listed, 2048), 'https://image.slidesharecdn.com/k1/90/D-1-2048.jpg');   // the page's own address wins over the built one
  assert.deepEqual(slidePics('<p>no deck here</p>'), []);
  assert.ok(isSlideshare(new URL('https://www.slideshare.net/a/b'))); assert.ok(isSlideshare(new URL('https://es.slideshare.net/a/b'))); assert.ok(!isSlideshare(new URL('https://slideshare.net.evil.example/a')));
});

test('SlideShare: a JPEG tells its size; the PDF holds one page a slide and starts as a PDF must', () => {
  assert.deepEqual(jpegSize(ssJpeg(2048, 1152)), { w: 2048, h: 1152, gray: false }); assert.equal(jpegSize(new Uint8Array([1, 2, 3, 4])), null);
  const pdf = pdfOfJpegs([{ w: 2048, h: 1152, gray: false, bytes: ssJpeg(2048, 1152) }, { w: 638, h: 479, gray: false, bytes: ssJpeg(638, 479) }]);
  const t = new TextDecoder('latin1').decode(pdf);
  assert.ok(isPdfBytes2(pdf)); assert.ok(t.includes('/Count 2')); assert.equal((t.match(/\/Type \/Page /g) || []).length, 2); assert.ok(t.includes('/Filter /DCTDecode') && t.trimEnd().endsWith('%%EOF'));
  const xref = Number(t.match(/startxref\n(\d+)/)[1]); assert.equal(t.slice(xref, xref + 4), 'xref');   // the table is where the file says it is
  const off3 = Number(t.slice(xref).split('\n')[5].slice(0, 10)); assert.equal(t.slice(off3, off3 + 7), '3 0 obj');
});

test('SlideShare: a link becomes a PDF through the same door as a PDF link; only SlideShare and its picture host are read', async () => {
  const asked = [];
  const net = async (url) => {
    asked.push(url); const u = new URL(url);
    if (u.hostname === 'www.slideshare.net') return ssRes(200, ssPage(3));
    if (u.hostname === 'image.slidesharecdn.com' && /-2048\.jpg$/.test(u.pathname)) return ssRes(404, '');
    if (u.hostname === 'image.slidesharecdn.com' && /-638\.jpg$/.test(u.pathname)) return ssRes(200, ssJpeg(638, 479));
    return ssRes(500, '');
  };
  const got = await fetchAny('https://www.slideshare.net/someone/invented-deck', net);
  assert.equal(got.error, undefined); assert.ok(isPdfBytes2(got.bytes)); assert.equal(got.slides, 3); assert.equal(got.name, 'invented-deck.pdf');
  assert.ok(asked.every((a) => /^https:\/\/(www\.slideshare\.net|image\.slidesharecdn\.com)\//.test(a))); assert.equal(asked.length, 5);   // the page, slide 1 at 2048 (missing), then three at 638
  assert.equal((await fetchAny('https://www.slideshare.net/x/y', async () => ssRes(200, '<p>nothing</p>'))).error, 'not_pdf');
  assert.equal((await fetchAny('https://www.slideshare.net/x/y', async (url) => (/slideshare\.net/.test(url) ? ssRes(200, ssPage(SLIDES_MAX + 1)) : ssRes(200, ssJpeg(638, 479))))).error, 'too_large');
  assert.equal((await fetchAny('https://www.slideshare.net/x/y', async () => ssRes(302, '', { location: 'https://evil.example/deck' }))).error, 'bad_link');   // a redirect off SlideShare is refused
  assert.equal((await fetchAny('https://www.slideshare.net/x/y', async (url) => (/slideshare\.net/.test(url) ? ssRes(200, ssPage(2)) : ssRes(200, 'not a picture')))).error, 'unreachable');
});

test('SlideShare: the data block names every slide even when the markup shows only the first', () => {
  const block = '"slides":{"host":"https://image.slidesharecdn.com","title":"Invented-Deck","imageLocation":"deckkey-161004152759","imageSizes":[{"quality":85,"width":320},{"quality":85,"width":638},{"quality":75,"width":2048}]},"x":1,"totalSlides":14,';
  const pics = slidePics('<img src="https://image.slidesharecdn.com/deckkey-161004152759/75/Invented-Deck-1-2048.jpg">' + block);
  assert.equal(pics.length, 14);
  assert.equal(picUrl(pics[13], 2048), 'https://image.slidesharecdn.com/deckkey-161004152759/75/Invented-Deck-14-2048.jpg');
  assert.equal(picUrl(pics[13], 638), 'https://image.slidesharecdn.com/deckkey-161004152759/85/Invented-Deck-14-638.jpg');
  assert.equal(slidePics(block.replace('"totalSlides":14', '"totalSlides":9999')).length, 0);   // a silly count is not believed
});

test('SlideShare: a failure carries a short reason code and never page content', async () => {
  const a = await fetchAny('https://www.slideshare.net/x/y', async () => ssRes(200, '<title>Just a moment...</title>'));
  assert.equal(a.error, 'not_pdf'); assert.match(a.why, /^no_slides_\d+_check_e200$/);
  const b = await fetchAny('https://www.slideshare.net/x/y', async () => ssRes(403, 'no'));
  assert.equal(b.error, 'unreachable'); assert.equal(b.why, 'page_403');
});

test('SlideShare: when the page lists no slides, the embed address is asked', async () => {
  const embed = JSON.stringify({ total_slides: 3, slide_image_baseurl: 'https://image.slidesharecdn.com/deckkey-161004152759/85/slide-', slide_image_baseurl_suffix: '-638.jpg' });
  assert.equal(embedPics(embed).length, 3);
  assert.equal(picUrl(embedPics(embed)[2], 638), 'https://image.slidesharecdn.com/deckkey-161004152759/85/slide-3-638.jpg');
  assert.equal(embedPics('{"total_slides":3,"slide_image_baseurl":"https://evil.example/x/85/slide-"}').length, 0);
  assert.equal(embedPics('not json').length, 0);
  const asked = [];
  const net = async (url) => {
    const u = new URL(url); asked.push(u.hostname + u.pathname);
    if (u.pathname === '/api/oembed/2') return ssRes(200, embed);
    if (u.hostname === 'www.slideshare.net') return ssRes(200, '<p>short page</p>');
    if (u.hostname === 'image.slidesharecdn.com' && /-2048\.jpg$/.test(u.pathname)) return ssRes(200, ssJpeg(2048, 1536));
    return ssRes(500, '');
  };
  const got = await fetchAny('https://www.slideshare.net/someone/invented-deck', net);
  assert.ok(!got.error, got.error + ' ' + got.why); assert.ok(isPdfBytes2(got.bytes));
  assert.ok(asked.includes('image.slidesharecdn.com/deckkey-161004152759/75/slide-3-2048.jpg'));
});
