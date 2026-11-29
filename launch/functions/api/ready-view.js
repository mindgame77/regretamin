// POST /api/ready-view  { id }  with the visitor's own sign-in token: their finished report, as the page may show it.
// The report page opens saved reports through here rather than reading the row itself, so the firm groups the page does not
// show ("knows your sector, not buying now" and "long shots"; founder, 29 Nov 15:04) are not sent to it (forPage). Read-only:
// it never starts a reading or a research, never charges, and returns nothing for a report that is not finished.
import { forPage } from './_ready/pick.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const id = body && typeof body.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  if (!token || !id) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}` };
  // the founder's own row only: the database's row rules decide, with their token
  const rr = await fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}&select=status,result`, { headers: mine }).catch(() => null);
  const row = rr && rr.ok ? (await rr.json())[0] : null;
  if (!row || row.status !== 'done' || !row.result) return json({ error: 'not_found' }, 404);
  return json({ report: forPage(row.result), id });
}
