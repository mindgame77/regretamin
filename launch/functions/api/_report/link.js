// The link to a deck (onboarding step 3). Only a PDF, at most 20 MB, from a public address, with a time limit; everything else is refused.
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

// Fetches the PDF: redirects followed by hand (each one checked again), a time limit, a size limit, the first bytes checked.
// Returns { bytes, name } or { error: 'bad_link' | 'not_pdf' | 'too_large' | 'unreachable' }.
export async function fetchPdf(raw, doFetch = fetch) {
  let u = publicUrl(raw);
  if (!u) return { error: 'bad_link' };
  u = directUrl(u);
  const stop = AbortSignal.timeout(TIME_MS);
  try {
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
