// The research bot path of the one-report job (POST /api/report): the deck reading and the web research are done by the owner's
// research bot instead of the model API (founder, 4 Dec 2026). The rest of the run (picker, charge, draft, the five-part score,
// the "You have" call, the save) is the same code as the API path, so the report page reads the same report.
//
// The switch is per account: DECK_ENGINE_BOT (a Cloudflare variable) is a comma-separated list of e-mail addresses whose new
// reports go to the bot. Not set or empty = the API for everyone (the default). "on"/"all" is not accepted on purpose: only listed
// accounts ever take this path.
//
// The bot writes the SAME answers the model calls would give (RUNBOOK: /home/box/agent-data/regretamin-deck-bot/RUNBOOK.md):
//   reading    = the deck reading's JSON object (the shape the job's prompts.reading_system asks for)
//   sectors    = the sector call's JSON object ({"sectors":[{"name","why"}],"closest":false}), or null (the reading's sectors are used)
//   research   = the web research's JSON object (competitors, tried_before, founders_before, founder_facts, traction_found)
//   pages_seen = [{url,title}]: every page the bot really opened; a research row whose source is not one of them is dropped,
//                exactly as a row whose source the API's search did not return
//   searches   = how many searches the bot ran
// These stand in for askClaude / askGemini / searchWeb with the same return shapes. The "You have" match stays the small API call.
import { sectorPrompt } from '../_ready/sectors.js';

export const BOT_MODEL = 'grok-bot';
export const BOT_WAIT_MINUTES = 15;   // the bot has this long; then the same report is made by the API (report_bot_queue says 'fallback')

// Does this signed-in visitor's new report go to the bot? Only when their e-mail is listed in DECK_ENGINE_BOT.
export function botFor(env, user) {
  const v = String((env && env.DECK_ENGINE_BOT) || '').trim().toLowerCase();
  if (!v) return false;
  const mail = String((user && user.email) || '').trim().toLowerCase();
  return !!mail && v.split(/[\s,;]+/).filter((x) => x.includes('@')).includes(mail);
}

const text = (o) => (o && typeof o === 'object' ? JSON.stringify(o) : typeof o === 'string' ? o : '');

export function botEngine(answers) {
  const a = answers && typeof answers === 'object' ? answers : {};
  const usage = { in: null, out: null };
  return {
    // the deck reading and the sector call (the sector call is the one asked with sectorPrompt())
    ask: async (env, deckUrl, ask, system) => {
      if (system === sectorPrompt()) return a.sectors ? { model: BOT_MODEL, text: text(a.sectors), usage } : { error: 'bot_no_sectors' };
      return a.reading ? { model: BOT_MODEL, text: text(a.reading), usage } : { error: 'bot_answer_missing' };
    },
    // the web research, in the shape searchWeb returns: the pages seen as search results, then the answer as the last text
    search: async () => {
      if (!a.research) return { error: 'bot_answer_missing' };
      const pages = (Array.isArray(a.pages_seen) ? a.pages_seen : []).filter((p) => p && typeof p.url === 'string')
        .slice(0, 500).map((p) => ({ type: 'web_search_result', url: p.url, title: String(p.title || '') }));
      const content = [{ type: 'web_search_tool_result', tool_use_id: 'bot', content: pages }, { type: 'text', text: text(a.research) }];
      const n = Number(a.searches);
      return { model: BOT_MODEL, content, searches: Number.isInteger(n) && n >= 0 ? n : null, usage: { in: null, out: null, cache_read: null, cache_write: null } };
    },
  };
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function signBody(secret, body) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)));
}

// The webhook that wakes the bot: DECK_BOT_WEBHOOK_URL (a Cloudflare secret). Not set: the job only waits in the queue (and the
// API makes the report after BOT_WAIT_MINUTES). Body: {"event":"deck_job","job_id","report_id","sent_at"}. When
// DECK_BOT_WEBHOOK_SECRET is set, header x-regretamin-signature: sha256=<hex HMAC-SHA256 of the raw body with that secret>.
// Never holds the founder's page up: 5 seconds at most, and a failure changes nothing.
export async function pingBot(env, jobId, reportId) {
  const url = env && env.DECK_BOT_WEBHOOK_URL;
  if (!url || !jobId) return false;
  try {
    const body = JSON.stringify({ event: 'deck_job', job_id: jobId, report_id: reportId || null, sent_at: new Date().toISOString() });
    const headers = { 'content-type': 'application/json' };
    if (env.DECK_BOT_WEBHOOK_SECRET) headers['x-regretamin-signature'] = `sha256=${await signBody(env.DECK_BOT_WEBHOOK_SECRET, body)}`;
    const r = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(5000) });
    return r.ok;
  } catch (e) { return false; }
}
