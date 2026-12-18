// POST /api/li-check-run  with header x-li-key. People you know: the web check in the background (18 Dec 2026).
// The page's own check (li-check.js) only runs while the founder has the page open. This one is called once a minute by the
// database (pg_cron -> public.li_bg_tick -> pg_net) while any account still has people to check, so a founder who uploads and
// leaves still finds everyone confirmed when they come back. Same question to the model, same rule for a "yes".
// Auth: the key the database sends is checked by the database itself (Vault secret 'li_bg_key') inside li_bg_todo and
// li_bg_verdicts; a wrong key gets nothing. No visitor can use this: without the key it answers 403.
// One account per call, up to two batches of four people, then it answers; the next minute carries on.
// It takes the people from the end of the list, the page takes them from the start, so the two never ask about the same person twice.
// Nothing about a person is logged or returned: counts only.
import { checkAsk, readAnswers } from './_li/check.js';
import { search } from './_li/search.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const BATCH = 4, ROUNDS = 2, NO_NEW_ROUND_AFTER_MS = 25000;

export async function onRequestPost(ctx) {
  const work = run(ctx.env || {}, ctx.request.headers.get('x-li-key') || '');
  if (typeof ctx.waitUntil === 'function') ctx.waitUntil(work.then(() => null, () => null));   // a dropped connection does not lose paid answers
  return work;
}

export async function run(env, key, deps) {
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_key' }, 503);
  if (!key || key.length < 32) return json({ error: 'forbidden' }, 403);
  const f = (deps && deps.fetch) || fetch, ask = (deps && deps.search) || search, now = (deps && deps.now) || Date.now;
  const head = { apikey: ANON, authorization: `Bearer ${ANON}`, 'content-type': 'application/json' };
  const rpc = async (fn, args) => {
    try { const r = await f(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: head, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  };
  const t0 = now();
  let user = null, checked = 0, confirmed = 0;
  for (let round = 0; round < ROUNDS; round++) {
    if (round > 0 && now() - t0 > NO_NEW_ROUND_AFTER_MS) break;
    const todo = await rpc('li_bg_todo', { p_key: key, p_limit: BATCH, p_user: user });
    if (todo == null) return round === 0 ? json({ error: 'forbidden' }, 403) : json({ checked, confirmed });
    if (!todo.user || !Array.isArray(todo.items) || !todo.items.length) break;      // nobody is waiting
    user = todo.user;
    const got = await ask(env, checkAsk(todo.items));
    if (got.error) return json({ error: got.error, why: got.why || '', checked, confirmed });           // nothing saved: these people are tried again later
    const answers = readAnswers(got.content, todo.items);
    const saved = await rpc('li_bg_verdicts', { p_key: key, p_user: user, p_items: answers });
    if (saved == null) return json({ error: 'save_failed', checked, confirmed });
    checked += answers.length; confirmed += answers.filter((a) => a.status === 'yes').length;
  }
  return json({ checked, confirmed });
}
