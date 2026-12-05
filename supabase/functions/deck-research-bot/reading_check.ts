// @ts-nocheck
// Checks on a deck reading before it becomes a report (founder, 4 Dec). Pure: the caller gives the checklist questions, so the same
// code runs in the report job (rules.js assemble) and at the research bot's door (supabase/functions/deck-research-bot, which carries a
// copy of this file and of the questions; reading_check.test.mjs fails when the copies differ).
//
// Why: comments were numbered 1, 2, 3 in sequence instead of with their real checklist numbers, so they sat on the wrong rows (row 1 is
// "How long is the deck?" and its text was about a revenue forecast), and a report could say nothing about the deck as a whole.
//
// A reading in the five-part shape (it has "signals") must give, on every flag and strength, "q": the checklist question of its row "n".
//   - q is not that row's question  -> the item is rejected (reason "row")
//   - nothing carries where "Whole deck" -> the reading is incomplete (reason "whole_deck")
export const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
export const needsQ = (reading) => !!(reading && typeof reading === 'object' && reading.signals && typeof reading.signals === 'object');
export const qOk = (item, qOf) => { const q = qOf(Number(item && item.n)); return !!q && norm(item && item.q) === norm(q); };
export const isWhole = (item) => /^whole deck$/i.test(String(item && item.where || '').trim());

// reasons: [{ code: 'row' | 'whole_deck', list: 'flags' | 'strengths', i, n, say }]: plain sentences the bot can act on.
export function checkReading(reading, qOf) {
  const r = reading && typeof reading === 'object' ? reading : {}, out = [];
  if (!needsQ(r)) return out;
  const lists = { flags: Array.isArray(r.flags) ? r.flags : [], strengths: Array.isArray(r.strengths) ? r.strengths : [] };
  for (const [list, items] of Object.entries(lists)) items.forEach((it, i) => {
    if (qOk(it, qOf)) return;
    const q = qOf(Number(it && it.n));
    out.push({ code: 'row', list, i, n: it && it.n != null ? it.n : null,
      say: q ? `${list}[${i}]: "q" must be the question of checklist row ${Number(it.n)}, copied exactly: "${q}". Give the row whose question this comment answers.`
        : `${list}[${i}]: "n" is not a checklist row. Use the number and the question of the row this comment answers.` });
  });
  if (![...lists.flags, ...lists.strengths].some(isWhole)) out.push({ code: 'whole_deck', list: null, i: null, n: null,
    say: 'No flag or strength has "where": "Whole deck". Say one thing about the deck as a whole (its story, order, length, how it reads); a strength when it is fine.' });
  return out;
}
