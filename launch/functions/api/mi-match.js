// POST /api/mi-match  { report, extra? }  with the visitor's own sign-in token. My investors, step 3 ("They want / You have").
// One bounded piece of work per call; the page calls again until it says done. Everything is saved through the functions of
// supabase/migrations/20261130210000_my_investors_matching.sql, which check that the caller owns the report and has paid its research
// (the same gate as mi_list). A call that finds nothing to do costs nothing.
//   1. the newest researched version has no facts yet: the model writes them from the deck's record; only facts whose quote is really in the
//      record are kept; against the saved facts: same, changed, new, gone (./_mi/facts.js); saved;
//   2. otherwise: the next batch of lines the saved facts have not been judged against is matched (new fact x all lines, new line x all facts).
// Needs the Cloudflare secret ANTHROPIC_API_KEY. MI_MODEL may name another Claude model (default Sonnet 5.5 until the Haiku comparison is done).
// Deck content is never logged: the only things written out are counts.
import { factsPrompt, factsAsk, readFacts, compareExact, pairPrompt, pairAsk, applyPairs, buildApply, matchPrompt, matchAsk, readMatches, modelCall } from './_mi/facts.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const BATCH = 150;

// Found 1 Dec 2026 from the database log: the founder's page was reloaded while a call was waiting for the model, the browser cut the request, the
// worker was stopped with it, the `finally` below never ran, and the claim stayed for its whole lease (60 s). Every call after that said "busy".
// So the work now runs under ctx.waitUntil: if the visitor leaves, the call still finishes, saves what the model said and releases its claim.
export async function onRequestPost(ctx) {
  const work = run(ctx);
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work.then(() => null, () => null));
  return work;
}

async function run(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_key' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const id = body && typeof body.report === 'string' && /^[0-9a-f-]{36}$/i.test(body.report) ? body.report : null;
  const extra = body && Array.isArray(body.extra) ? body.extra.filter((s) => typeof s === 'string' && /^[a-z0-9-]{1,120}$/.test(s)).slice(0, 600) : [];
  if (!token || !id) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine });
  if (!who.ok) return json({ error: 'sign_in' }, 401);
  const rpc = async (fn, args) => {
    try { const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  };

  const st = await rpc('mi_facts_state', { p_report: id });
  if (!st) return json({ error: 'not_found' }, 404);          // not the owner, research not paid, or no startup name: nothing is served

  // 1. The facts of this version
  if (st.newest && st.facts_report !== id && st.has_record) {
    if ((await rpc('mi_claim', { p_report: id, p_kind: 'facts', p_secs: 90 })) !== true) return json({ done: false, busy: true });
    try {
      const rr = await fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}&select=record:result->>record`, { headers: mine });
      const record = rr.ok ? ((await rr.json())[0] || {}).record : '';
      if (!record) return json({ done: true, facts: 0 });
      const made = await modelCall(env, factsPrompt(), factsAsk(record), 6000, 50000);
      if (made.error) return json({ error: made.error, done: true });
      const facts = readFacts(made.json, record);
      if (!facts.length) return json({ error: 'no_facts', done: true });
      const exact = compareExact(facts, st.current || [], st.gone || []);
      let paired = null;
      if (exact.leftNew.length && exact.leftSaved.length) {
        const p = await modelCall(env, pairPrompt(), pairAsk(facts, exact.leftNew, exact.leftSaved), 2000, 25000);
        if (!p.error) paired = applyPairs(facts, exact.leftNew, exact.leftSaved, p.json);   // a failed pairing leaves them new and the old ones gone: safe
      }
      const out = await rpc('mi_apply_facts', { p_report: id, p_facts: buildApply(facts, exact, paired) });
      if (!out) return json({ error: 'save_failed', done: true });
      return json({ done: false, step: 'facts', counts: out });
    } finally { await rpc('mi_release', { p_report: id, p_kind: 'facts' }); }
  }

  // 2. The next batch of lines
  if (!(st.current || []).length) return json({ done: true, facts: 0 });
  const todo = await rpc('mi_todo', { p_report: id, p_limit: BATCH, p_extra: extra });
  if (!todo) return json({ error: 'not_found' }, 404);
  if (!(todo.lines || []).length) return json({ done: true });
  if ((await rpc('mi_claim', { p_report: id, p_kind: 'match', p_secs: 45 })) !== true) return json({ done: false, busy: true });
  try {
    const ask = matchAsk(todo.facts, todo.lines);
    const got = await modelCall(env, matchPrompt(), ask, 4000, 25000);
    if (got.error) return json({ error: got.error, done: true });             // nothing is marked as checked: the next open tries again
    const matches = readMatches(got.json, todo.facts, todo.lines);
    const n = await rpc('mi_apply_matches', { p_report: id, p_upto: todo.upto, p_lines: todo.lines.map((l) => ({ id: l.id, hash: l.hash })), p_matches: matches });
    if (n == null) return json({ error: 'save_failed', done: true });
    return json({ done: Number(todo.pending) <= todo.lines.length, step: 'match', lines: todo.lines.length, matched: n });
  } finally { await rpc('mi_release', { p_report: id, p_kind: 'match' }); }
}
