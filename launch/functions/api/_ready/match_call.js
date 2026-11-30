// The "You have" model call (round 4), shared by the research and by older reports when they are first opened.
import { matchPrompt } from './research.js';

// The "You have" call: a small model call with no tools and a time limit, so it never holds up the research.
export async function matchCall(env, ask) {
  const model = /^claude/.test(env.READY_MATCH_MODEL || '') ? env.READY_MATCH_MODEL : 'claude-sonnet-5-5';
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal,
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1500, system: matchPrompt(), messages: [{ role: 'user', content: ask }] }) });
    if (!r.ok) return { model, error: `model_${r.status}` };
    const out = await r.json(), u = out.usage || {};
    return { model, text: (out.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''), in: u.input_tokens || 0, out: u.output_tokens || 0 };
  } catch (e) { return { model, error: ctl.signal.aborted ? 'timeout' : 'model_unreachable' }; } finally { clearTimeout(timer); }
}

