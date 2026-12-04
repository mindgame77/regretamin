// The parts of the new report page that wait for the founder. Each is one small thing to fill in or change, here and nowhere else.
// Nothing in this file is a number or a word the reader sees as a fact: it only decides what is shown.

// "A top university always counts and is always shown" (build plan). Founder, 3 Dec 2026: the top 25 from our own data, not the reading's
// opinion and not all 120 universities we know.
// How the 25 were counted (3 Dec 2026, live database, read only): for each known university (v2_founder_org_aliases, kind 'uni'), the number
// of startups with a shown deal that have a founder who studied there (v2_founder_facts 'university'); the 25 with the most. Stanford 1,043
// ... Brown 135; the 26th had 133. Count again when the founder data grows a lot, and replace the list here and nowhere else.
//   full:  names that count wherever a card says them.
//   short: names people really write ("MIT", "Wharton"). They count only on a card about studying (its kind is University, or its words say
//          degree, studied, PhD and the like), because "Columbia", "Duke" or "Berkeley" alone can be a place or a company. Names that are
//          mostly places (Chicago, Washington, Michigan, Brown, Illinois) have no short form.
// TRUST_READING false: the reading calling a card "University" is not enough any more; the card must name one of the 25.
export const TOP_UNIVERSITIES = [
  {"name": "Stanford", "full": ["Stanford University", "Stanford Graduate School of Business"], "short": ["Stanford"]},
  {"name": "Harvard", "full": ["Harvard University", "Harvard Business School", "Harvard College", "Harvard Law School", "Harvard Medical School"], "short": ["Harvard", "HBS"]},
  {"name": "MIT", "full": ["Massachusetts Institute of Technology", "MIT Sloan"], "short": ["MIT"]},
  {"name": "UC Berkeley", "full": ["University of California, Berkeley", "UC Berkeley"], "short": ["Berkeley"]},
  {"name": "UPenn", "full": ["University of Pennsylvania", "Wharton School"], "short": ["UPenn", "Penn", "Wharton"]},
  {"name": "Columbia", "full": ["Columbia University", "Columbia Business School"], "short": ["Columbia"]},
  {"name": "Cornell", "full": ["Cornell University"], "short": ["Cornell"]},
  {"name": "Yale", "full": ["Yale University"], "short": ["Yale"]},
  {"name": "Cambridge", "full": ["University of Cambridge", "Cambridge University"], "short": ["Cambridge"]},
  {"name": "Oxford", "full": ["University of Oxford", "Oxford University"], "short": ["Oxford"]},
  {"name": "Carnegie Mellon", "full": ["Carnegie Mellon University"], "short": ["Carnegie Mellon", "CMU"]},
  {"name": "Princeton", "full": ["Princeton University"], "short": ["Princeton"]},
  {"name": "Michigan", "full": ["University of Michigan"], "short": ["Michigan"]},
  {"name": "UCLA", "full": ["University of California, Los Angeles"], "short": ["UCLA"]},
  {"name": "Duke", "full": ["Duke University"], "short": ["Duke"]},
  {"name": "Northwestern", "full": ["Northwestern University"], "short": ["Northwestern", "Kellogg"]},
  {"name": "Tel Aviv University", "full": ["Tel Aviv University"], "short": []},
  {"name": "NYU", "full": ["New York University"], "short": ["NYU"]},
  {"name": "USC", "full": ["University of Southern California"], "short": ["USC"]},
  {"name": "Illinois", "full": ["University of Illinois at Urbana-Champaign", "University of Illinois Urbana-Champaign", "University of Illinois"], "short": ["UIUC"]},
  {"name": "Georgia Tech", "full": ["Georgia Institute of Technology"], "short": ["Georgia Tech"]},
  {"name": "Chicago", "full": ["University of Chicago"], "short": ["UChicago", "Booth"]},
  {"name": "Washington", "full": ["University of Washington"], "short": []},
  {"name": "Johns Hopkins", "full": ["Johns Hopkins University"], "short": ["Johns Hopkins"]},
  {"name": "Brown", "full": ["Brown University"], "short": []}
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

// The five area scores of the strip under the result block, and how much each counts in the total (founder, 4 Dec 2026;
// project doc claude/report-scores.md). One place: the page's "How we score" card reads the weights from here through the view.
export const SCORE_AREAS = [
  { id: 'team', weight: 2 },
  { id: 'idea', weight: 1 },
  { id: 'moat', weight: 2 },
  { id: 'competition', weight: 1 },
  { id: 'traction', weight: 1.5 },
];
// The summary in the result block: at most 3 lines, never more (founder, 4 Dec), each short enough to stay on one line.
export const SUMMARY_LINES = 3;
export const SUMMARY_LINE_MAX = 48;   // a phone 375 wide shows about 46 characters on a line; the board's lines are 43 to 44
