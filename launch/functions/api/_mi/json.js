// The JSON object inside a model's answer (the text between its first "{" and last "}"). The same as parseModelJson in ../_ready/rules.js,
// kept here so the research bot's door (supabase/functions/ai-bot) can use facts.js without the report's rules.
export function parseModelJson(text) {
  const t = String(text || '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
}
