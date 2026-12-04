// The link to a deck (onboarding step 3). Only a PDF, at most 20 MB, from a public address, with a time limit; everything else is refused.
// One exception since 4 Dec 2026: a SlideShare deck, whose slide pictures are put into a PDF here (fetchSlideshare).
// The pure rules live here so they can be tested without a network. The page checks the same shape before sign-in (js/rn-home.js checkLink);
// this is the server's own check, and it is the one that counts.
export const MAX_BYTES = 20 * 1024 * 1024;
export const MAX_HOPS = 3;
export const TIME_MS = 15000;

// A host that is a name on the public internet: no numbers, no local names, no port other than 443, no sign-in in the address.
export function publicUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (u.port && u.port !== '443') return null;
  const h = u.hostname.toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)) return null;                          // also refuses [::1] and the like
  if (/^\d+(\.\d+){3}$/.test(h) || /^\d+$/.test(h.split('.').pop())) return null;     // an address, not a name
  if (/(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/.test(h)) return null;
  return u;
}

// A public Google Drive file or a Dropbox file: the page address is turned into the direct download address.
// Everything else is used as it is (and must then answer with a PDF).
export function directUrl(u) {
  const h = u.hostname.toLowerCase();
  if (h === 'drive.google.com' || h === 'docs.google.com') {
    const m = u.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/) || (u.pathname === '/open' || u.pathname === '/uc' ? [null, u.searchParams.get('id')] : null);
    if (h === 'docs.google.com' && !/^\/file\//.test(u.pathname)) return u;           // a Google Doc, Sheet or Slides page is not a PDF
    if (m && m[1] && /^[A-Za-z0-9_-]{10,}$/.test(m[1])) return new URL(`https://drive.google.com/uc?export=download&id=${m[1]}`);
    return u;
  }
  if (h === 'www.dropbox.com' || h === 'dropbox.com') {
    const d = new URL(u.toString()); d.hostname = 'dl.dropboxusercontent.com'; d.searchParams.delete('dl'); d.searchParams.set('raw', '1');
    return d;
  }
  return u;
}
export const isPdf = (bytes) => !!bytes && bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;

// Reads the body up to the limit; stops at once when it is longer.
export async function readLimited(res, max = MAX_BYTES) {
  const len = Number(res.headers.get('content-length'));
  if (len > max) return { error: 'too_large' };
  if (!res.body) { const b = new Uint8Array(await res.arrayBuffer()); return b.length > max ? { error: 'too_large' } : { bytes: b }; }
  const reader = res.body.getReader(); const parts = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) { try { await reader.cancel(); } catch (e) {} return { error: 'too_large' }; }
    parts.push(value);
  }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return { bytes: out };
}

// ---- a SlideShare deck (founder, 4 Dec 2026: "just add slideshare so it would work"; no new words on the page) ------------------
// SlideShare shows a deck as one picture per slide, not as a PDF. The deck's page lists the pictures; we fetch them and put them
// into a PDF, one slide a page, and from there it is a deck like any other. Only slideshare.net pages and its own picture host
// are read, with the same time and size limits as a PDF link, and at most SLIDES_MAX slides.
export const SLIDES_MAX = 40;                 // also keeps one request well under the 50 fetches a Cloudflare function may make
export const SLIDE_BYTES = 3 * 1024 * 1024;   // one slide picture
export const PAGE_BYTES = 3 * 1024 * 1024;    // the deck's page
const PIC_HOST = 'image.slidesharecdn.com';
export const isSlideshare = (u) => /(^|\.)slideshare\.net$/.test(u.hostname.toLowerCase());
// The slide pictures a page lists: one address per slide number, in order. Any size the page shows is taken as the pattern.
export function slidePics(html) {
  const by = new Map(), re = /https:\/\/image\.slidesharecdn\.com\/([A-Za-z0-9_-]+)\/(\d+)\/([^"'\s<>\\)]*?)-(\d+)-(320|638|1024|2048)\.jpg/g;
  let m, key = null;
  while ((m = re.exec(String(html || '')))) {
    if (key == null) key = m[1];
    if (m[1] !== key) continue;                                   // the first deck on the page; "related decks" further down are not it
    const n = Number(m[4]);
    if (!(n >= 1 && n <= 500)) continue;
    if (!by.has(n)) by.set(n, { key: m[1], name: m[3], n, at: {} });
    by.get(n).at[m[5]] = by.get(n).at[m[5]] || m[0];              // the address exactly as the page wrote it, by size
  }
  const found = [...by.values()].sort((a, b) => a.n - b.n);
  // SlideShare also publishes the deck as a small data block: the picture host, the folder, the title, the sizes and the slide count.
  // It names every slide even when the page's own markup shows only the first few, so it wins when it lists more.
  const t = String(html || '');
  const d = t.match(/"slides":\{"host":"https:\/\/image\.slidesharecdn\.com","title":"([^"\\]{1,200})","imageLocation":"([A-Za-z0-9_-]{3,120})","imageSizes":\[([^\]]{0,400})\]/);
  const total = Number((t.match(/"totalSlides":(\d{1,4})/) || [])[1]);
  if (d && total >= 1 && total <= 500 && total > found.length) {
    const at = {};
    for (const m2 of d[3].matchAll(/\{"quality":(\d{1,3}),"width":(\d{2,5})\}/g)) at[m2[2]] = m2[1];
    return Array.from({ length: total }, (_, i) => ({ key: d[2], name: d[1], n: i + 1,
      at: Object.fromEntries(Object.entries(at).map(([w, q]) => [w, `https://${PIC_HOST}/${d[2]}/${q}/${d[1]}-${i + 1}-${w}.jpg`])) }));
  }
  return found;
}
// The address of one slide at a size: the one the page wrote when it lists that size, else built the way SlideShare names them
// (2048 wide under /75/, the smaller ones under /85/).
export const picUrl = (p, size) => (p.at && p.at[size]) || `https://${PIC_HOST}/${p.key}/${size === 2048 ? 75 : 85}/${p.name}-${p.n}-${size}.jpg`;
// Width and height of a JPEG, from its frame header; null when it is not a JPEG we can place.
export function jpegSize(b) {
  if (!b || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const k = b[i + 1];
    if (k === 0xff) { i++; continue; }
    if (k === 0xd8 || k === 0x01 || (k >= 0xd0 && k <= 0xd7)) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2) return null;
    if ((k >= 0xc0 && k <= 0xc3) || (k >= 0xc5 && k <= 0xc7) || (k >= 0xc9 && k <= 0xcb) || (k >= 0xcd && k <= 0xcf)) {
      const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8], comps = b[i + 9];
      return w > 0 && h > 0 && (comps === 1 || comps === 3) ? { w, h, gray: comps === 1 } : null;   // CMYK pictures are refused
    }
    i += 2 + len;
  }
  return null;
}
// A PDF with one JPEG a page. The pictures go in as they are (a PDF can hold a JPEG directly), so nothing is redrawn or recompressed.
export function pdfOfJpegs(pics) {
  const enc = new TextEncoder(), parts = [], offs = []; let at = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); at += b.length; };
  const obj = (n, body) => { offs[n] = at; put(`${n} 0 obj\n`); for (const x of [].concat(body)) put(x); put('\nendobj\n'); };
  put('%PDF-1.4\n%âãÏÓ\n');
  const N = pics.length, kids = pics.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${N} /Kids [${kids}] >>`);
  pics.forEach((p, i) => {
    const page = 3 + i * 3, img = page + 1, cont = page + 2, W = 960, H = Math.round(960 * p.h / p.w * 100) / 100;
    const draw = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /I ${img} 0 R >> >> /Contents ${cont} 0 R >>`);
    obj(img, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace ${p.gray ? '/DeviceGray' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`, p.bytes, '\nendstream']);
    obj(cont, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const total = 2 + N * 3, xref = at;
  put(`xref\n0 ${total + 1}\n0000000000 65535 f \n`);
  for (let n = 1; n <= total; n++) put(String(offs[n]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(at); let o = 0; for (const b of parts) { out.set(b, o); o += b.length; }
  return out;
}
// The whole deck: the page, then every slide picture at the best size the first slide has. Errors as for a PDF link:
// 'not_pdf' when the page shows no deck we can read, 'too_large' when it has more slides or bytes than we take.
// SlideShare's own public address for embedding a deck: it answers with where the slide pictures are and how many there are.
export function embedPics(text) {
  let j; try { j = JSON.parse(String(text || '')); } catch (e) { return []; }
  const m = String(j && j.slide_image_baseurl || '').match(/^(?:https:)?\/\/image\.slidesharecdn\.com\/([A-Za-z0-9_-]{3,120})\/\d{1,3}\/([A-Za-z0-9_-]{1,200})-$/);
  const total = Number(j && j.total_slides);
  if (!m || !Number.isInteger(total) || total < 1 || total > 500) return [];
  return Array.from({ length: total }, (_, i) => ({ key: m[1], name: m[2], n: i + 1 }));
}

export async function fetchSlideshare(u, doFetch = fetch, stop = AbortSignal.timeout(TIME_MS)) {
  const get = (url, accept) => doFetch(url, { redirect: 'manual', signal: stop, headers: { accept, 'user-agent': 'Mozilla/5.0 (compatible; Regretamin deck reader)' } });
  let page = null;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const res = await get(u.toString(), 'text/html,*/*;q=0.5');
    if (res.status >= 300 && res.status < 400) {
      const next = publicUrl(new URL(res.headers.get('location') || '', u).toString());
      if (!next || !isSlideshare(next) || hop === MAX_HOPS) return { error: 'bad_link' };
      u = next; continue;
    }
    if (!res.ok) return { error: 'unreachable', why: `page_${res.status}` };
    const got = await readLimited(res, PAGE_BYTES);
    if (got.error) return { error: 'not_pdf', why: 'page_too_long' };
    page = new TextDecoder().decode(got.bytes); break;
  }
  let list = slidePics(page), ask = '';
  if (!list.length) {                                            // the page did not list the slides (our server is often given a short page): ask the embed address
    try {
      const res = await get(`https://www.slideshare.net/api/oembed/2?url=${encodeURIComponent(u.toString())}&format=json`, 'application/json');
      ask = `_e${res.status}`;
      if (res.ok) { const got = await readLimited(res, 65536); if (!got.error) list = embedPics(new TextDecoder().decode(got.bytes)); }
    } catch (e) { ask = '_efail'; }
  }
  // why: how long the page was and whether it looked like a deck page or a robot check; never its content
  if (!list.length) return { error: 'not_pdf', why: `no_slides_${page == null ? 'nopage' : page.length}_${/Just a moment|cf-chall|captcha/i.test(page || '') ? 'check' : /slidesharecdn/.test(page || '') ? 'cdn' : 'plain'}${ask}` };
  if (list.length > SLIDES_MAX) return { error: 'too_large', why: `slides_${list.length}` };
  const one = async (p, size) => {
    const res = await get(picUrl(p, size), 'image/jpeg');
    if (!res.ok) return null;
    const got = await readLimited(res, SLIDE_BYTES); if (got.error) return null;
    const dim = jpegSize(got.bytes); return dim ? { ...dim, bytes: got.bytes } : null;
  };
  let size = 0, first = null;
  for (const s of [2048, 638, 320]) { first = await one(list[0], s); if (first) { size = s; break; } }
  if (!first) return { error: 'unreachable', why: 'first_picture' };
  const pics = [first]; let bytes = first.bytes.length;
  for (let i = 1; i < list.length; i += 6) {                     // six at a time
    const got = await Promise.all(list.slice(i, i + 6).map((p) => one(p, size)));
    for (const g of got) { if (!g) return { error: 'unreachable', why: 'a_picture' }; bytes += g.bytes.length; if (bytes > MAX_BYTES - 65536) return { error: 'too_large' }; pics.push(g); }
  }
  const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || 'deck').replace(/[^A-Za-z0-9._ -]+/g, '-').slice(-100) || 'deck';
  return { bytes: pdfOfJpegs(pics), name: `${last}.pdf`, slides: pics.length };
}

// Fetches the PDF: redirects followed by hand (each one checked again), a time limit, a size limit, the first bytes checked.
// Returns { bytes, name } or { error: 'bad_link' | 'not_pdf' | 'too_large' | 'unreachable' }.
export async function fetchPdf(raw, doFetch = fetch) {
  let u = publicUrl(raw);
  if (!u) return { error: 'bad_link' };
  u = directUrl(u);
  const stop = AbortSignal.timeout(TIME_MS);
  try {
    if (isSlideshare(u)) return await fetchSlideshare(u, doFetch, stop);   // a deck shown as slide pictures: made into a PDF
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const res = await doFetch(u.toString(), { redirect: 'manual', signal: stop, headers: { accept: 'application/pdf,*/*;q=0.5', 'user-agent': 'Regretamin deck reader' } });
      if (res.status >= 300 && res.status < 400) {
        const next = publicUrl(new URL(res.headers.get('location') || '', u).toString());
        if (!next || hop === MAX_HOPS) return { error: 'bad_link' };
        u = next; continue;
      }
      if (!res.ok) return { error: 'unreachable' };
      const got = await readLimited(res);
      if (got.error) return got;
      if (!isPdf(got.bytes)) return { error: 'not_pdf' };
      const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      const name = /\.pdf$/i.test(last) ? last : 'deck.pdf';
      return { bytes: got.bytes, name: name.replace(/[^A-Za-z0-9._ -]+/g, '-').slice(-120) };
    }
  } catch (e) { return { error: 'unreachable' }; }
  return { error: 'bad_link' };
}
