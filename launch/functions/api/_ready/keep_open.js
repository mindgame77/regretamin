// A slow answer that keeps the line open (30 Nov: every deck reading since 29 Nov 11:21 stopped in "working").
// Cloudflare gives up on a request that has sent nothing for about 100 seconds: the browser gets error 524, the connection
// closes, and the function is stopped mid-way, so nothing is saved, not even "failed". A deck reading now takes longer than
// that (the full record of the deck is written in the same call). So the answer starts at once: the headers go out straight
// away, a space every few seconds keeps the line alive, and the JSON comes at the end. Spaces before JSON are allowed, so the
// page reads it with response.json() as before. The status is always 200 once the slow part has started; errors travel in
// the body as { error }, which the page already reads.
const enc = new TextEncoder();

export function keepOpen(work, onError, { every = 10000 } = {}) {
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  let open = true;
  const write = (s) => (open ? w.write(enc.encode(s)).catch(() => { open = false; }) : Promise.resolve());
  write(' ');
  const tick = setInterval(() => { write(' '); }, every);
  (async () => {
    let res;
    try { res = await work(); } catch (e) { try { res = await onError(e); } catch (e2) { res = null; } }
    clearInterval(tick);
    let body = '{"error":"server_error"}';
    try { if (res) body = await res.text(); } catch (e) { /* keep the plain error */ }
    await write(body);
    if (open) await w.close().catch(() => {});
  })();
  return new Response(readable, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store, no-transform' } });
}
