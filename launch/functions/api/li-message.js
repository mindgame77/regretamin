// POST /api/li-message {firm, url, report}  with the visitor's own sign-in token. People you know: the intro message.
// The research bot writes it (20 Dec 2026, founder: "Move both jobs to Grogbot"); the site calls no model. li_msg_context gives
// what is there (and refuses a person who is not the caller's at that firm); a message already kept is returned as it is; no free
// messages and no credits answers "out"; otherwise li_msg_ask keeps the press as a waiting row and the bot is pinged
// (supabase/functions/ai-bot writes it, checks it with _li/message.js and saves it through li_msg_save, which charges).
// The page calls again every few seconds: "writing" until the message is there. Nothing about a person is logged.
import { pingEvent } from './li-ping.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ status: 'error', error: 'not_configured' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ status: 'sign_in' }, 401);
  let body; try { body = await ctx.request.json(); } catch (e) { body = null; }
  const firm = body && typeof body.firm === 'string' ? body.firm.slice(0, 200) : '';
  const url = body && typeof body.url === 'string' ? body.url.slice(0, 300) : '';
  const report = body && typeof body.report === 'string' && /^[0-9a-f-]{36}$/i.test(body.report) ? body.report : null;
  if (!firm || !url) return json({ status: 'bad' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const rpc = async (fn, args) => {
    try { const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  };
  const c = await rpc('li_msg_context', { p_firm_slug: firm, p_url: url, p_report: report });
  if (!c || !Array.isArray(c.people) || !c.people.length) return json({ status: 'bad' }, 404);
  if (c.message) return json({ status: 'ok', message: c.message, free_left: c.free_left });
  const a = await rpc('li_msg_ask', { p_firm_slug: firm, p_url: url, p_report: report });
  if (!a) return json({ status: 'error', error: 'ask_failed' });
  if (a.status === 'ok') return json({ status: 'ok', message: a.message, free_left: c.free_left });
  if (a.status !== 'writing') return json({ status: a.status === 'out' ? 'out' : 'error', error: a.status });
  if (a.new) {                                              // a new press wakes the bot; the page's later looks do not
    const ping = pingEvent(env, 'ai_jobs');
    if (typeof ctx.waitUntil === 'function') ctx.waitUntil(ping.then(() => null, () => null)); else await ping;
  }
  return json({ status: 'writing' });
}
