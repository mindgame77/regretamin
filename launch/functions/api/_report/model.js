// The model calls of the one-report job (POST /api/report, onboarding step 1).
// These three are COPIES of what ready.js (askClaude, askGemini) and research.js (search) do today. They are copied, not imported,
// because those files are live and export only their handler; the old path must stay untouched until the switch-on (build plan).
// If one of the originals changes before then, this copy must change with it: _report/report.test.mjs has a test that fails
// when the prompt or the model names drift apart.
import { systemPrompt } from '../_ready/rules.js';
import { researchPrompt, SEARCHES, MAX_TOKENS, TURNS, markLastText } from '../_ready/research.js';

// The main reading also writes the deck's full record (28 Nov 20:50), so it gets twice the room it had (16,000 before).
export const MAIN_TOKENS = 32000;

// The model is one replaceable part: each maker's call takes the deck's link and the question, and gives back the text.
export async function askClaude(env, deckUrl, ask, system = systemPrompt(), maxTokens = MAIN_TOKENS) {
  const model = /^claude/.test(env.READY_MODEL || '') ? env.READY_MODEL : 'claude-opus-5-5';
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: maxTokens, system,  // no temperature: Opus 5.5 refuses the setting (26 Nov)
        messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'url', url: deckUrl } }, { type: 'text', text: ask }] }] }),
    });
  } catch (e) { return { error: 'model_unreachable' }; }
  if (!r.ok) return { error: `model_${r.status}: ${(await r.text().catch(() => '')).slice(0, 500)}` };
  const out = await r.json(), u = out.usage || {};
  return { model, text: (out.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''), usage: { in: u.input_tokens, out: u.output_tokens } };
}

// Gemini: the deck goes by its link (the maker fetches files up to 15 MB itself); if that is refused, the file is sent inside the request.
export async function askGemini(env, deckUrl, ask, system = systemPrompt(), maxTokens = MAIN_TOKENS) {
  const model = /^gemini/.test(env.READY_MODEL || '') ? env.READY_MODEL : 'gemini-4-neon';
  const call = (filePart) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [filePart, { text: ask }] }],
      generationConfig: { maxOutputTokens: maxTokens, responseMimeType: 'application/json' } }),
  });
  let r;
  try {
    r = await call({ fileData: { mimeType: 'application/pdf', fileUri: deckUrl } });
    if (!r.ok && r.status !== 401 && r.status !== 429) {
      const deck = await fetch(deckUrl);
      if (!deck.ok) return { error: 'deck_missing' };
      r = await call({ inlineData: { mimeType: 'application/pdf', data: base64(new Uint8Array(await deck.arrayBuffer())) } });
    }
  } catch (e) { return { error: 'model_unreachable' }; }
  if (!r.ok) return { error: `model_${r.status}: ${(await r.text().catch(() => '')).slice(0, 500)}` };
  const out = await r.json(), u = out.usageMetadata || {};
  const parts = (((out.candidates || [])[0] || {}).content || {}).parts || [];
  return { model, text: parts.filter((x) => typeof x.text === 'string' && !x.thought).map((x) => x.text).join(''),
    usage: { in: u.promptTokenCount, out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) } };
}

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// The model with its web search tool. A long search can come back paused: the same conversation is sent again to carry on.
export async function searchWeb(env, ask) {
  const model = /^claude/.test(env.READY_MODEL || '') ? env.READY_MODEL : 'claude-opus-5-5';
  const content = [], usage = { in: 0, out: 0, cache_read: 0, cache_write: 0 };
  let searches = 0;
  // Prompt caching (28 Nov 20:50): the stable part of each request (the instructions, the question with the deck's record, and the
  // turns so far) carries a cache mark, so a carried-on turn is billed at the cached rate. The marks change nothing the model sees.
  const mark = { type: 'ephemeral' };
  const system = [{ type: 'text', text: researchPrompt(), cache_control: mark }];
  const question = [{ type: 'text', text: ask, cache_control: mark }];
  for (let turn = 0; turn < TURNS; turn++) {
    const messages = [{ role: 'user', content: question }];
    if (content.length) messages.push({ role: 'assistant', content: markLastText(content, mark) });
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: MAX_TOKENS, system, messages,   // no temperature: Opus 5.5 refuses the setting
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: SEARCHES }] }),
      });
    } catch (e) { return { error: 'model_unreachable' }; }
    if (!r.ok) return { error: `model_${r.status}: ${(await r.text().catch(() => '')).slice(0, 500)}` };
    const out = await r.json(), u = out.usage || {};
    content.push(...(out.content || []));
    usage.in += u.input_tokens || 0; usage.out += u.output_tokens || 0;
    usage.cache_read += u.cache_read_input_tokens || 0; usage.cache_write += u.cache_creation_input_tokens || 0;
    searches += (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
    if (out.stop_reason !== 'pause_turn') break;
  }
  return { model, content, usage, searches };
}
