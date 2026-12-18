// POST /api/li-check  with the visitor's own sign-in token. People you know: the web check.
// One small batch per call; the page calls again until it says done. li_todo names the caller's people our database cannot
// confirm (a founder of a startup we hold no founders for, a firm name two of our firms carry); the model searches the web for
// each; li_verdicts saves the answers, once. li_people then shows only the confirmed ones. The founder sees nothing of this.
// Needs the Cloudflare secret ANTHROPIC_API_KEY. LI_MODEL may name another Claude model.
// Nothing about a person is logged: the answer carries counts only.
import { checkPrompt, checkAsk, readAnswers } from './_li/check.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const BATCH = 4, SEARCHES = 10, TURNS = 3;

export async function onRequestPost(ctx) {
  const work = run(ctx);
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work.then(() => null, () => null));   // a closed page does not lose paid answers
  return work;
}

async function run(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_key' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'sign_in' }, 401);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine });
  if (!who.ok) return json({ error: 'sign_in' }, 401);
  const rpc = async (fn, args) => {
    try { const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  };
  await rpc('li_touch', {});                       // our own data moves: the kept list of people is worked out again once a day
  const todo = await rpc('li_todo', { p_limit: BATCH });
  if (!Array.isArray(todo)) return json({ error: 'not_ready', done: true });
  if (!todo.length) return json({ done: true, checked: 0, confirmed: 0 });

  const got = await search(env, checkAsk(todo));
  // The model could not be reached: nothing is saved, so the next visit tries these people again.
  if (got.error) return json({ error: got.error, done: true });
  const answers = readAnswers(got.content, todo);
  const saved = await rpc('li_verdicts', { p_items: answers });
  if (saved == null) return json({ error: 'save_failed', done: true });
  return json({ done: false, checked: answers.length, people: new Set(todo.map((t) => t.slug)).size, confirmed: answers.filter((a) => a.status === 'yes').length });
}

// The model with its web search tool. A long search can come back paused: the same conversation is sent again to carry on.
async function search(env, ask) {
  const model = /^claude/.test(env.LI_MODEL || '') ? env.LI_MODEL : 'claude-sonnet-5-5';
  const content = [];
  for (let turn = 0; turn < TURNS; turn++) {
    const messages = [{ role: 'user', content: ask }];
    if (content.length) messages.push({ role: 'assistant', content });
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: 3000, system: checkPrompt(), messages,
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: SEARCHES, blocked_domains: ['linkedin.com'] }] }),
      });
    } catch (e) { return { error: 'model_unreachable' }; }
    if (!r.ok) return { error: `model_${r.status}` };
    const out = await r.json();
    content.push(...(out.content || []));
    if (out.stop_reason !== 'pause_turn') break;
  }
  return { content };
}
