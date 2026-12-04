// POST /api/report-link  { url }  with the visitor's own sign-in token (onboarding step 3).
// A founder who gave a link instead of a file: after sign-in (never before), the server fetches that link and, only if it is a PDF of at
// most 20 MB from a public address, saves it in the founder's own private folder of the decks bucket. The page then makes the report row
// from the returned path exactly as it does for a dropped file. Behind the same private switch as /api/report; nothing live uses it.
import { switchState, mayUse } from './_report/job.js';
import { fetchPdf } from './_report/link.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const ERRORS = { bad_link: 400, not_pdf: 422, too_large: 413, unreachable: 502 };

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const sw = switchState(env);
  if (!sw.on) return json({ error: 'not_found' }, 404);
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const url = body && typeof body.url === 'string' && body.url.length <= 2000 ? body.url : null;
  if (!token || !url) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}` };
  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine });
  if (!who.ok) return json({ error: 'sign_in' }, 401);
  const user = await who.json();
  if (!mayUse(sw, user)) return json({ error: 'not_found' }, 404);

  const got = await fetchPdf(url);
  if (got.error) return json({ error: got.error, ...(got.why ? { why: String(got.why).slice(0, 60) } : {}) }, ERRORS[got.error] || 400);   // why: a short code for us, never page content
  const safe = got.name.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80) || 'deck.pdf';
  const path = `${user.id}/link-${Date.now()}-${safe}`;
  const up = await fetch(`${SB}/storage/v1/object/decks/${path}`, { method: 'POST', headers: { ...mine, 'content-type': 'application/pdf', 'x-upsert': 'false' }, body: got.bytes });
  if (!up.ok) return json({ error: 'upload' }, 502);
  return json({ path, name: got.name, size: got.bytes.length });
}
