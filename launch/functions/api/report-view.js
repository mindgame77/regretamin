// POST /api/report-view  { id }  with the visitor's own sign-in token: the new report page's data (onboarding step 2).
// Read-only: it never starts a reading, never charges, never writes. The page gets only what its blocks show (_report/view.js).
//  - the private switch (REPORT_ONE, the same as /api/report): off = 404, as if the address did not exist;
//  - the founder's own row only (the database's row rules decide, with their token);
//  - the report must be a finished new-flow report AND paid as 'full': the database says so from credit_log (report_paid), not a
//    field of the row, which its owner can edit. Not paid = 404 and nothing else: no part of an unpaid report is sent.
import { switchState, mayUse, isNewFlowDone } from './_report/job.js';
import { buildView } from './_report/view.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const sw = switchState(env);
  if (!sw.on) return json({ error: 'not_found' }, 404);
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const id = body && typeof body.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  if (!token || !id) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine }).catch(() => null);
  if (!who || !who.ok) return json({ error: 'sign_in' }, 401);
  const user = await who.json();
  if (!mayUse(sw, user)) return json({ error: 'not_found' }, 404);

  const rr = await fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}&select=id,status,result`, { headers: mine }).catch(() => null);
  const row = rr && rr.ok ? (await rr.json())[0] : null;
  if (!row || !isNewFlowDone(row)) return json({ error: 'not_found' }, 404);
  const rpc = async (fn, args) => { try { const q = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return q.ok ? await q.json() : null; } catch (e) { return null; } };
  if ((await rpc('report_paid', { p_report: id })) !== true) return json({ error: 'not_found' }, 404);
  const numbers = await rpc('report_view_numbers', { p_report: id });   // null (not found, or the function is not installed yet): the blocks that need it show their empty state
  return json({ view: buildView(id, row.result, numbers), id });
}
