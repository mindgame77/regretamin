// POST /api/li-message {firm, url, report}  with the visitor's own sign-in token. People you know: write the intro message.
// li_msg_context gives the facts (and refuses a person who is not the caller's at that firm); a message already kept is
// returned as it is; no free messages and no credits answers "out" before anything is written; the model writes it;
// li_msg_save keeps it and takes 0.25 credit after the 10 free ones. A message that was not kept is never sent back.
// The writer is Grok (founder, 19 Dec 2026: "every time site calls grok"): the Cloudflare secret XAI_API_KEY, model XAI_MODEL
// (default grok-4.7). Without that key the old writer is used (ANTHROPIC_API_KEY, LI_MODEL). When the writer refuses, the answer
// carries its short reason (`why`: status and the service's own error text, never the facts sent). Nothing about a person is logged.
import { messagePrompt, messageAsk, tidyMessage, grokBody, grokText, whyText } from './_li/message.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ status: 'error', error: 'not_configured' }, 503);
  if (!env.XAI_API_KEY && !env.ANTHROPIC_API_KEY) return json({ status: 'error', error: 'no_key' }, 503);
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
  if (!(c.free_left > 0) && !(c.credits >= 0.25)) return json({ status: 'out' });

  const wrote = await write(env, messageAsk(c));
  const message = tidyMessage(wrote.text);
  if (!message) return json({ status: 'error', error: wrote.why ? 'writer_refused' : 'no_message', ...(wrote.why ? { why: wrote.why } : {}) });
  const work = rpc('li_msg_save', { p_firm_slug: firm, p_url: url, p_report: report, p_body: message });
  if (typeof ctx.waitUntil === 'function') ctx.waitUntil(work.then(() => null, () => null));   // a closed page still keeps what was written
  const saved = await work;
  if (!saved || saved.status !== 'ok') return json({ status: saved && saved.status === 'out' ? 'out' : 'error', error: (saved && saved.status) || 'save_failed' });
  return json({ status: 'ok', message: saved.message, free_left: saved.free_left });
}

async function write(env, ask) {
  const grok = !!env.XAI_API_KEY;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = grok
      ? await fetch('https://api.x.ai/v1/chat/completions', { method: 'POST', signal: ctl.signal,
        headers: { authorization: `Bearer ${env.XAI_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify(grokBody(env.XAI_MODEL, messagePrompt(), ask)) })
      : await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal,
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: /^claude/.test(env.LI_MODEL || '') ? env.LI_MODEL : 'claude-sonnet-5-5', max_tokens: 300, system: messagePrompt(), messages: [{ role: 'user', content: ask }] }) });
    if (!r.ok) return { text: '', why: whyText(grok ? 'grok' : 'claude', r.status, await r.text().catch(() => '')) };
    const out = await r.json();
    return { text: grok ? grokText(out) : (out.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('') };
  } catch (e) { return { text: '', why: (grok ? 'grok' : 'claude') + ' unreachable' }; } finally { clearTimeout(timer); }
}
