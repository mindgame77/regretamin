// POST /api/ready-view  { id }  with the visitor's own sign-in token: their finished report, as the page may show it.
// The report page opens saved reports through here rather than reading the row itself, so the firm groups the page does not
// show ("knows your sector, not buying now" and "long shots"; founder, 29 Nov 15:04) are not sent to it (forPage). Read-only:
// it never starts a reading or a research, never charges, and returns nothing for a report that is not finished.
import { forPage } from './_ready/pick.js';
import { fillOld } from './_ready/fill.js';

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
  // a report saved before 29 Nov 15:24 counted the hidden groups in "N more firms that fit": the database answers the right number
  // (ready_picks_more; until it exists, the saved number stays)
  const r = row.result;
  let more = null;
  if (r.v === 3 && !r.research && r.firms_more != null) {
    const q = await fetch(`${SB}/rest/v1/rpc/ready_picks_more`, { method: 'POST', headers: { ...mine, 'content-type': 'application/json' }, body: JSON.stringify({ p_report: id }) }).catch(() => null);
    const n = q && q.ok ? await q.json().catch(() => null) : null;
    if (Number.isInteger(n)) more = n;
  }
  // reports researched before 29 Nov get what each firm looks for and the round amounts, for the page only (_ready/fill.js)
  const rpc = async (fn, args) => { try { const q = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...mine, 'content-type': 'application/json' }, body: JSON.stringify(args) }); return q.ok ? await q.json() : null; } catch (e) { return null; } };
  return json({ report: await fillOld(forPage(r, more), rpc), id });
}
