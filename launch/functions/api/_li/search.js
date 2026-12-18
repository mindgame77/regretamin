// People you know: the web check's one call to the model, shared by the page's check (li-check.js) and the background one (li-check-run.js).
import { checkPrompt } from './check.js';

const SEARCHES = 10, TURNS = 3;

// The model with its web search tool. A long search can come back paused: the same conversation is sent again to carry on.
export async function search(env, ask) {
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
    if (!r.ok) {
      // The model's own reason (its error type and the start of its message), so a refusal can be told from a bad request.
      // The provider's error text describes the request's shape, never the people in it; it is cut short all the same.
      let why = '';
      try { const e = await r.json(); why = [e && e.error && e.error.type, e && e.error && e.error.message].filter(Boolean).join(': ').replace(/\s+/g, ' ').slice(0, 160); } catch (x) { why = ''; }
      return { error: `model_${r.status}`, why };
    }
    const out = await r.json();
    content.push(...(out.content || []));
    if (out.stop_reason !== 'pause_turn') break;
  }
  return { content };
}
