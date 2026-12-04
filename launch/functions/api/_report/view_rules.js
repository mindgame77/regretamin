// The parts of the new report page that wait for the founder. Each is one small thing to fill in or change, here and nowhere else.
// Nothing in this file is a number or a word the reader sees as a fact: it only decides what is shown.

// "A top university always counts and is always shown" (build plan). Founder, 4 Dec 2026: the eight Ivy League schools plus the top 25 of
// the QS World University Rankings (as written in docs/deck-research/03_scoring.md: QS 2027). 29 schools; four Ivies are outside the QS
// top 25 and count anyway. (3 Dec to 4 Dec the list was the 25 universities with the most funded founders in our own data.)
// One list, here and nowhere else. When QS publishes a new ranking, replace the QS part and keep all eight Ivies.
// A graduate or professional school of a listed university counts (Harvard Business School); a specialist school that is not on the
// list does not count on its own.
//   full:  names that count wherever a card says them.
//   short: names people really write ("MIT", "Wharton"). They count only on a card about studying (its kind is University, or its words say
//          degree, studied, PhD and the like), because "Columbia", "Berkeley" or "Imperial" alone can be a place or a company. Names that
//          are mostly places or common words (Chicago, Melbourne, Brown), or that mean something else too (ETH the coin, Penn State,
//          NTU in Taiwan), have no short form.
// TRUST_READING false: the reading calling a card "University" is not enough; the card must name a school on the list.
export const TOP_UNIVERSITIES = [
  {"name": "MIT", "full": ["Massachusetts Institute of Technology", "MIT Sloan"], "short": ["MIT"]},
  {"name": "Imperial College London", "full": ["Imperial College London", "Imperial College"], "short": ["Imperial"]},
  {"name": "Stanford", "full": ["Stanford University", "Stanford Graduate School of Business"], "short": ["Stanford"]},
  {"name": "Oxford", "full": ["University of Oxford", "Oxford University"], "short": ["Oxford"]},
  {"name": "Harvard", "full": ["Harvard University", "Harvard Business School", "Harvard College", "Harvard Law School", "Harvard Medical School"], "short": ["Harvard", "HBS"]},
  {"name": "Cambridge", "full": ["University of Cambridge", "Cambridge University"], "short": ["Cambridge"]},
  {"name": "Caltech", "full": ["California Institute of Technology", "Caltech"], "short": []},
  {"name": "ETH Zurich", "full": ["ETH Zurich", "ETH Zürich"], "short": []},
  {"name": "UCL", "full": ["University College London"], "short": ["UCL"]},
  {"name": "NUS", "full": ["National University of Singapore"], "short": ["NUS"]},
  {"name": "The University of Hong Kong", "full": ["University of Hong Kong"], "short": ["HKU"]},
  {"name": "NTU Singapore", "full": ["Nanyang Technological University"], "short": []},
  {"name": "Peking University", "full": ["Peking University"], "short": ["PKU"]},
  {"name": "Tsinghua University", "full": ["Tsinghua University", "Tsinghua"], "short": []},
  {"name": "UPenn", "full": ["University of Pennsylvania", "Wharton School"], "short": ["UPenn", "Wharton"]},
  {"name": "Cornell", "full": ["Cornell University"], "short": ["Cornell"]},
  {"name": "Yale", "full": ["Yale University"], "short": ["Yale"]},
  {"name": "CUHK", "full": ["Chinese University of Hong Kong"], "short": ["CUHK"]},
  {"name": "UNSW Sydney", "full": ["University of New South Wales", "UNSW Sydney"], "short": ["UNSW"]},
  {"name": "Johns Hopkins", "full": ["Johns Hopkins University"], "short": ["Johns Hopkins"]},
  {"name": "UC Berkeley", "full": ["University of California, Berkeley", "UC Berkeley"], "short": ["Berkeley", "UCB"]},
  {"name": "EPFL", "full": ["École polytechnique fédérale de Lausanne", "Ecole polytechnique federale de Lausanne", "EPFL"], "short": []},
  {"name": "Melbourne", "full": ["University of Melbourne"], "short": []},
  {"name": "Chicago", "full": ["University of Chicago"], "short": ["UChicago", "Booth"]},
  {"name": "TUM", "full": ["Technical University of Munich", "Technische Universität München", "TU Munich"], "short": ["TUM"]},
  {"name": "Brown", "full": ["Brown University"], "short": []},
  {"name": "Columbia", "full": ["Columbia University", "Columbia Business School"], "short": ["Columbia"]},
  {"name": "Dartmouth", "full": ["Dartmouth College", "Tuck School of Business"], "short": ["Dartmouth", "Tuck"]},
  {"name": "Princeton", "full": ["Princeton University"], "short": ["Princeton"]}
];
export const TRUST_READING = false;

// What "What's exceptional" shows. Two or four cards, never three, never more than four (build plan). Written here so the
// numbers are in one place.
export const EXCEPTIONAL = { allowed: [2, 4], max: 4 };
// The small label on the card of the strongest thing. Founder, 3 Dec 2026: no "Lead with this" tag. The card shows its kind like the other
// cards (the reading gives one since 3 Dec), and no tag at all when there is none.
export const LEAD_KIND = '';

// Your raise: five firms in the table, then the "more" row (build plan, answer 9 of step 0).
export const RAISE_FIRMS = 5;

// The Investors list a founder opens from "See all N firms". N is gold plus green only.
export const INVESTORS_PATH = '/investors/';

// The result block's phrases and pictures are in phrases.js and phrase_pics.js.

// The five parts of the deck score, and how much each counts at each stage (founder, 4 Dec 2026; docs/deck-research/03_scoring.md).
// Pre-seed: the team matters most. Seed: traction and defensibility, and the team still matters. One place: the scoring
// (_ready/score5.js) and the page's "How we score" card both read the weights from here.
export const SCORE_AREAS = [
  { id: 'team', pre: 2, seed: 1.5 },
  { id: 'idea', pre: 1, seed: 1 },
  { id: 'moat', pre: 1, seed: 2 },
  { id: 'competition', pre: 1, seed: 1 },
  { id: 'traction', pre: 1, seed: 2 },
];
// A deck later than seed is scored with the seed weights until the later-stage rules are written.
export const weightsFor = (stage) => Object.fromEntries(SCORE_AREAS.map((a) => [a.id, /^pre/i.test(String(stage || '')) ? a.pre : a.seed]));
// The summary in the result block: one short paragraph of at most 160 characters (docs/deck-research/06_output_format.md), shown on
// at most 3 lines, never more (founder, 4 Dec).
export const SUMMARY_LINES = 3;
export const SUMMARY_MAX = 160;
