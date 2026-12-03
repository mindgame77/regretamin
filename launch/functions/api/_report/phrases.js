// The result block's phrases (founder, 2 Dec 2026; project doc claude/plans/score-phrases.md). The wording is copied from the
// founder's document and is not edited here. Ranges: "6" covers 6.0 to 6.9, the "9" range also covers exactly 10, and exactly 6.9
// has its own phrase. A report gets one phrase of its range at random and keeps it (see choose and the saved pick); a picture belongs to
// its phrase, and where a phrase has two pictures one is chosen at random, once, with it.
// Phrase ids are the range and a letter in the order below ('2a', '2b'); '6.9' is the exact case. Pictures are listed in phrase_pics.js.
export const PHRASES = {
  '0': ['Is this the right file?'],
  '1': ['Your mum would invest.'],
  '2': ["A lot of red. It's a start.", "There's a deck in here somewhere."],
  '3': ["Not yet. You're close.", 'Good bones, bad pitch.'],
  '4': ['Almost decent.', 'Halfway there. The harder half.'],
  '5': ['Middling. Investors hate middling.', 'Meeting-worthy, if the investor is in a good mood.'],
  '6': ['Not bad.', "Decent. Don't get comfortable.", 'Pitch to your warm intros.'],
  '7': ['Pretty good. Annoyingly close to great.', 'Investors will lean in a little.'],
  '8': ['This one gets replies.', 'Few decks look like this.'],
  '9': ['WOW!', 'Go raise!', 'You can pitch to anyone.'],
  '6.9': ['66, 67, 68, 69 :)'],
};
export const idOf = (key, i) => (key === '6.9' ? '6.9' : key + 'abc'[i]);

// The score is 0 to 10 with one decimal. Exactly 6.9 is its own case.
export function rangeKey(score) {
  if (score == null || score === '' || !Number.isFinite(Number(score))) return null;
  const s = Math.round(Number(score) * 10) / 10;
  if (s < 0 || s > 10) return null;
  return s === 6.9 ? '6.9' : String(Math.min(9, Math.floor(s)));
}

// One random choice: the phrase, and the picture of that phrase when it has any. `rand` is Math.random, or a fixed one in a test.
export function choose(key, pics, rand = Math.random) {
  const list = PHRASES[key];
  if (!list) return null;
  const p = Math.min(list.length - 1, Math.floor(rand() * list.length)), have = (pics && pics[idOf(key, p)]) || [];
  return { k: key, p, q: have.length ? Math.min(have.length - 1, Math.floor(rand() * have.length)) : null };
}
// A pick saved with the report still fits the lists today? (The founder may add or remove a phrase or a picture later.)
export function valid(pick, key, pics) {
  const list = PHRASES[key], have = (pick && list && pics && pics[idOf(key, pick.p)]) || [];
  return !!(pick && list && pick.k === key && Number.isInteger(pick.p) && pick.p >= 0 && pick.p < list.length
    && (pick.q == null ? have.length === 0 : Number.isInteger(pick.q) && pick.q >= 0 && pick.q < have.length));
}
export function show(pick, pics) {
  const list = PHRASES[pick.k], have = (pics && pics[idOf(pick.k, pick.p)]) || [];
  return { text: list[pick.p], pic: pick.q != null && have[pick.q] ? '/assets/scores/' + have[pick.q] : null };
}
