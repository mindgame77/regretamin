// POST /api/mi-match  { report, extra? }  with the visitor's own sign-in token. My investors, step 3 ("They want / You have").
// Since 20 Dec 2026 the research bot does the AI work (founder: "Move both jobs to Grogbot"): supabase/functions/ai-bot writes the
// deck's facts and matches them with the firms' lines, checked with ./_mi/facts.js and saved through the same mi_* functions.
// This endpoint only says how far that is and wakes the bot when work waits (at most once a minute per report):
//   {done: true}                       nothing waits (no facts in this deck, or every line is judged)
//   {done: false, waiting: 'facts' | 'match', pending}   the bot has work here; the page looks again in a few seconds
// It never calls a model. Deck content is never logged.
import { pingEvent } from './li-ping.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const id = body && typeof body.report === 'string' && /^[0-9a-f-]{36}$/i.test(body.report) ? body.report : null;
  if (!token || !id) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine }).catch(() => null);
  if (!who || !who.ok) return json({ error: 'sign_in' }, 401);
  const rpc = async (fn, args) => {
    try { const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  };

  const st = await rpc('mi_facts_state', { p_report: id });
  if (!st) return json({ error: 'not_found' }, 404);          // not the owner, research not paid, or no startup name: nothing is served
  let waiting = null, pending = 0;
  if (st.newest && st.facts_report !== id) { if (st.has_record) waiting = 'facts'; }
  else if ((st.current || []).length) {
    const t = await rpc('mi_todo', { p_report: id, p_limit: 1, p_extra: [] });   // the same list the bot works from
    pending = t && Number(t.pending) > 0 ? Number(t.pending) : 0;
    if (pending) waiting = 'match';
  }
  if (!waiting) return json({ done: true });
  const work = wake(env, id);
  if (typeof ctx.waitUntil === 'function') ctx.waitUntil(work.then(() => null, () => null)); else await work;
  return json({ done: false, waiting, pending });
}

// At most one ping a minute per report (the page looks every few seconds). Without the Workers cache every look pings.
async function wake(env, id) {
  const c = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const key = new Request(`https://ai-bot.ping/${id}`);
  if (c && (await c.match(key).catch(() => null))) return false;
  if (c) await c.put(key, new Response('1', { headers: { 'cache-control': 'max-age=60' } })).catch(() => null);
  return pingEvent(env, 'ai_jobs');
}
