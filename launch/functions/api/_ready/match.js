// The "You have" step of the deck report: which firm statements the deck's record really answers. Pure; used by the report
// (./research.js re-exports it) and by the research bot's door (supabase/functions/ai-bot), which does the step since 21 Dec 2026.
const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
export function matchPrompt() {
  return [
    'You compare what venture firms say they look for with what one startup\'s pitch deck actually shows.',
    'You get the deck\'s record (what the deck says) and a list of statements, each with an id.',
    'For each statement, decide if the deck shows something that answers it. Only facts the deck states count: no guesses,',
    'no "could", no praise, nothing the deck does not say.',
    'If it does, write "have": one plain sentence of at most 14 words, addressed to the founder ("You ran ...", "Your product ..."),',
    'and "quote": the exact words from the record that show it (at most 25 words, copied character for character).',
    'If it does not, leave the statement out. Most statements will have no match; that is fine.',
    'Answer with JSON only: {"matches":[{"id":"...","have":"...","quote":"..."}]}',
  ].join('\n');
}
export function matchAsk(record, investors) {
  const items = [];
  for (const f of investors || []) for (const w of f.wants || []) if (w.id) items.push({ id: `${f.slug}:${w.id}`, firm: f.name, statement: w.text });
  return items.length ? `DECK RECORD:\n${String(record || '').slice(0, 60000)}\n\nSTATEMENTS:\n${JSON.stringify(items)}` : '';
}
const squash = (x) => String(x || '').toLowerCase().replace(/[\u2018\u2019\u201c\u201d"'`]/g, '').replace(/[^a-z0-9$%.]+/g, ' ').trim();
// Puts the model's lines on the statements; a line counts only when its quote is really in the record.
export function applyMatches(investors, answer, record) {
  const rec = squash(record), got = new Map();
  for (const m of (answer && Array.isArray(answer.matches) ? answer.matches : [])) {
    const have = clip(m && m.have, 120), q = squash(m && m.quote);
    if (!have || q.length < 8 || !rec.includes(q)) continue;
    got.set(String(m.id), have);
  }
  let n = 0;
  const out = (investors || []).map((f) => (f.wants ? { ...f, wants: f.wants.map((w) => { const h = got.get(`${f.slug}:${w.id}`); if (h) n++; return h ? { ...w, have: h } : w; }) } : f));
  return { investors: out, matched: n };
}

