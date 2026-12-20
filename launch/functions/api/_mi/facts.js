// My investors, step 3: the startup's facts and how a firm's lines are matched with them (claude/my-investors-step3-readback.md).
// Pure functions and the model call; nothing here touches the database. The endpoint is ../mi-match.js.
// Proof rule: a fact counts only when its quote is really in the deck's record. The model that matches never writes deck words:
// it only says which fact answers which line.
import { parseModelJson } from './json.js';
export { parseModelJson };

const clip = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
// The same squash applyMatches uses, so "really in the record" means the same thing in both places.
export const squash = (x) => String(x || '').toLowerCase().replace(/[‘’“”"'`]/g, '').replace(/[^a-z0-9$%.]+/g, ' ').trim();
const words = (x) => String(x || '').trim().split(/\s+/).filter(Boolean).length;
export const MAX_FACTS = 60;

// ---- 1. Making the facts from the record
export function factsPrompt() {
  return [
    'You turn a startup\'s pitch deck record into a list of facts a venture firm could care about.',
    'A fact is one concrete thing the deck states: a number, a customer, a product detail, a founder\'s background, a milestone, a market claim.',
    'Only what the record says. No guesses, no praise, nothing the record does not state.',
    'For each fact write: "topic" (2 to 4 words, e.g. "monthly revenue"), "have" (a short phrase of at most 8 words that says what the deck shows, e.g. "12K a month, 40 customers"; it is shown after the words "you have", so do not start with "You"),',
    '"quote" (the exact words from the record that show it, at most 25 words, copied character for character) and "slide" (e.g. "Slide 4", as the record gives it).',
    `At most ${MAX_FACTS} facts, the ones a firm is most likely to ask about first. One fact per idea; do not repeat.`,
    'Answer with JSON only: {"facts":[{"topic":"","have":"","quote":"","slide":""}]}',
  ].join('\n');
}
export const factsAsk = (record) => `DECK RECORD:\n${String(record || '').slice(0, 60000)}`;

// Keeps only facts whose quote is really in the record, with no duplicates.
export function readFacts(answer, record) {
  const rec = squash(record), seen = new Set(), out = [];
  for (const f of (answer && Array.isArray(answer.facts) ? answer.facts : [])) {
    const have = clip(f && f.have, 160), quote = clip(f && f.quote, 400), norm = squash(quote);
    if (!have || norm.length < 8 || words(quote) > 40 || !rec.includes(norm) || seen.has(norm)) continue;
    seen.add(norm);
    out.push({ topic: clip(f.topic, 60), have, quote, slide: clip(f.slide, 24), norm });
    if (out.length >= MAX_FACTS) break;
  }
  return out;
}

// ---- 2. A new deck version against the saved facts: same, changed, new, gone
// Step one needs no model: the same normalised quote or the same sentence is the same fact; a gone fact that returns is revived.
export function compareExact(facts, saved, gone) {
  const used = new Set(), revived = new Set(), decided = new Array(facts.length).fill(null);
  const bySaved = (key, val, list, skip) => list.find((s) => !skip.has(s.id) && key(s) === val);
  facts.forEach((f, i) => {
    const s = bySaved((x) => x.norm, f.norm, saved, used) || bySaved((x) => squash(x.have), squash(f.have), saved, used);
    if (s) { used.add(s.id); decided[i] = { kind: 'same', of: s.id }; return; }
    const g = bySaved((x) => x.norm, f.norm, gone || [], revived);
    if (g) { revived.add(g.id); decided[i] = { kind: 'revive', of: g.id }; }
  });
  return {
    decided,
    leftNew: facts.map((f, i) => i).filter((i) => !decided[i]),
    leftSaved: saved.filter((s) => !used.has(s.id)),
  };
}
export function pairPrompt() {
  return [
    'A founder uploaded a new version of the same pitch deck. You get the facts of the new version ("new") and the saved facts of the old one ("old"), each with an id, a topic and a sentence.',
    'For each new fact decide: "same" (the same fact, only worded differently), "changed" (the same topic with a different value, e.g. a number that moved), or leave it out if it is new.',
    'For "same" and "changed" give "of": the id of the old fact it matches. Each old fact can be used once. Be careful: when in doubt, leave it out.',
    'Answer with JSON only: {"pairs":[{"new":"n1","kind":"same|changed","of":"o2"}]}',
  ].join('\n');
}
export function pairAsk(facts, leftNew, leftSaved) {
  return `NEW:\n${JSON.stringify(leftNew.map((i) => ({ id: 'n' + i, topic: facts[i].topic, have: facts[i].have })))}\n\nOLD:\n${JSON.stringify(leftSaved.map((s, k) => ({ id: 'o' + k, topic: s.topic, have: s.have })))}`;
}
const nums = (t) => (String(t || '').match(/\d[\d.,]*\s?(?:k|m|b|%)?/gi) || []).map((x) => x.replace(/[\s,]/g, '').toLowerCase()).sort().join('|');
// The guards on the model's pairs. One old fact is used once. "Same" holds only when both sentences carry the same numbers,
// else it is "changed". An id that does not exist is ignored. Anything unpaired stays new (and the old fact gone): that costs one
// re-match and can never carry a wrong match over.
export function applyPairs(facts, leftNew, leftSaved, answer) {
  const out = new Map(), used = new Set();
  for (const p of (answer && Array.isArray(answer.pairs) ? answer.pairs : [])) {
    const m = /^n(\d+)$/.exec(String(p && p.new)), o = /^o(\d+)$/.exec(String(p && p.of));
    if (!m || !o) continue;
    const i = Number(m[1]), s = leftSaved[Number(o[1])];
    if (!leftNew.includes(i) || !s || used.has(s.id) || out.has(i) || (p.kind !== 'same' && p.kind !== 'changed')) continue;
    const kind = p.kind === 'same' && nums(facts[i].have) === nums(s.have) ? 'same' : 'changed';
    used.add(s.id);
    out.set(i, { kind, of: s.id });
  }
  return out;
}
// What goes to mi_apply_facts: every fact of the new version with its decision.
export function buildApply(facts, exact, paired) {
  return facts.map((f, i) => {
    const d = exact.decided[i] || (paired && paired.get(i)) || { kind: 'new', of: null };
    return { topic: f.topic, have: f.have, quote: f.quote, slide: f.slide, norm: f.norm, kind: d.kind, of: d.of };
  });
}

// ---- 3. Matching a firm's lines against the facts
export function matchPrompt() {
  return [
    'You compare what venture firms say they look for (lines) with what one startup\'s pitch deck shows (facts).',
    'You get FACTS, each with an id and a sentence, and LINES, each with an id and a text.',
    'For each line, list the facts that clearly answer it. Only facts that really answer the line count: no guesses, no "could", no praise.',
    'Most lines will have no match; leave those out.',
    'Answer with JSON only: {"matches":[{"line":"l3","facts":["f2"]}]}',
  ].join('\n');
}
export function matchAsk(facts, lines) {
  if (!facts.length || !lines.length) return '';
  return `FACTS:\n${JSON.stringify(facts.map((f, i) => ({ id: 'f' + i, text: f.have })))}\n\nLINES:\n${JSON.stringify(lines.map((l, i) => ({ id: 'l' + i, text: clip(l.text, 300) })))}`;
}
// The model's aliases back to real ids; anything it made up is dropped.
export function readMatches(answer, facts, lines) {
  const out = [];
  for (const m of (answer && Array.isArray(answer.matches) ? answer.matches : [])) {
    const l = /^l(\d+)$/.exec(String(m && m.line)), line = l && lines[Number(l[1])];
    if (!line) continue;
    for (const f of (Array.isArray(m.facts) ? m.facts : [])) {
      const k = /^f(\d+)$/.exec(String(f)), fact = k && facts[Number(k[1])];
      if (fact) out.push({ line: line.id, fact: fact.id });
    }
  }
  return out;
}

// ---- The model call. Haiku 5.5 once the three-report comparison says it is as good (MI_MODEL); Sonnet until then.
export async function modelCall(env, system, user, maxTokens, ms) {
  const model = /^claude/.test(env.MI_MODEL || '') ? env.MI_MODEL : 'claude-sonnet-5-5';
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms || 25000);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal,
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }) });
    if (!r.ok) return { model, error: `model_${r.status}` };
    const out = await r.json(), u = out.usage || {};
    const text = (out.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const json = parseModelJson(text);
    return json ? { model, json, in: u.input_tokens || 0, out: u.output_tokens || 0 } : { model, error: 'model_answer' };
  } catch (e) { return { model, error: ctl.signal.aborted ? 'timeout' : 'model_unreachable' }; } finally { clearTimeout(timer); }
}
