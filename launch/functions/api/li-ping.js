// POST /api/li-ping  with the visitor's own sign-in token. People you know: wakes the research bot right after an upload,
// so it can take the people to check at once (it has 10 seconds before the second bot may take them; see li_bot_todo).
// The same webhook and signature as the deck ping (DECK_BOT_WEBHOOK_URL, DECK_BOT_WEBHOOK_SECRET), with
// body {"event":"people_check","sent_at"}: no account, no names. Not set, or the bot is down: nothing changes, the people wait
// in the queue for whoever is next. Only a signed-in visitor can send it.
import { signBody } from './_report/bot.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ pinged: false }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ pinged: false }, 401);
  const who = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON, authorization: `Bearer ${token}` } }).catch(() => null);
  if (!who || !who.ok) return json({ pinged: false }, 401);
  return json({ pinged: await pingPeopleCheck(env) });
}

export const pingPeopleCheck = (env, f) => pingEvent(env, 'people_check', f);
// The same ping with another event: "ai_jobs" when a deck's facts, the "You have" matching or an intro message wait for the bot
// (supabase/functions/ai-bot). No account, no names.
export async function pingEvent(env, event, f) {
  const url = env && env.DECK_BOT_WEBHOOK_URL;
  if (!url) return false;
  try {
    const body = JSON.stringify({ event, sent_at: new Date().toISOString() });
    const headers = { 'content-type': 'application/json' };
    if (env.DECK_BOT_WEBHOOK_SECRET) { const t = Math.floor(Date.now() / 1000); headers['x-regretamin-signature'] = `t=${t},v1=${await signBody(env.DECK_BOT_WEBHOOK_SECRET, `${t}.${body}`)}`; }
    const r = await (f || fetch)(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(5000) });
    return !!r.ok;
  } catch (e) { return false; }
}
