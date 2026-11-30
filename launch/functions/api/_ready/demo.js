// Invented example reports for the report page, one per state the designs show (report redesign, build plan step 1).
// A made-up company (Hayloft) and made-up firms: no real deck, no real report, no real firm data. They are served only on
// preview hosts (*.pages.dev), by /api/ready-demo, and the page shows them at /ready/?demo=<name> with no sign-in.

const STAGE = 'Pre-seed';

const firm = (slug, name, city, country, tier, x = {}) => ({
  slug: 'demo-' + slug, name, city, country, tier, match: 'narrow', score: 50, geo: country === 'US' ? 'country' : 'region', hq_same: country === 'US',
  n24: 18, n24_stage: 12, n24_fit: 5, n24_country: 9, n24_sector: 8, n_country: 14, last_deal: '2026-10-02',
  marks: [], reasons: [], say: '', summary: null, apply: null, sectors: ['AI agents'], ...x,
});

// Every group the firms section can hold, in the order the page shows them.
const FIRMS_READY = [
  firm('northfield', 'Northfield Capital', 'Des Moines', 'US', 'best', { position: 1, n24: 22, n24_stage: 19, n24_fit: 7, n24_sector: 15, marks: ['Your field is its main field', 'Almost only first cheques'],
    say: 'Almost only first cheques. Keep the ask at pre-seed size. AI agents is its main field. Skip the basics and go deep.', apply: 'https://example.com/apply/northfield',
    summary: { text: 'We back operators who have done the job they are automating.', who: 'Example Partner', title: 'Partner', year: 2025 },
    rounds: { n: 14, lo: 400000, hi: 1500000 } }),
  firm('grainbelt', 'Grainbelt Ventures', 'Kansas City', 'US', 'strong', { position: 2, geo: 'country', hq_same: true, n24_country: 9, n24: 15, n24_stage: 11, n24_fit: 4, marks: ['Your field is its main field'], say: 'AI agents is its main field. Skip the basics and go deep.', apply: 'https://example.com/apply/grainbelt' }),
  firm('tillwater', 'Tillwater Partners', 'Omaha', 'US', 'strong', { position: 3, n24: 31, n24_stage: 20, n24_fit: 6, marks: ['Investing fast right now'], say: 'It is investing fast right now. Go now.', apply: 'https://example.com/apply/tillwater' }),
  firm('harrow', 'Harrow Fund', 'Toronto', 'CA', 'strong', { position: 4, geo: 'region', hq_same: false, n24_country: 3, n24: 12, n24_stage: 7, n24_fit: 2, say: 'Show the US dealer numbers first.', apply: 'https://example.com/apply/harrow',
    reasons: [{ k: 'model', text: 'It backed the same model in Brazil: Campo Agent.' }] }),
  firm('ridgeline', 'Ridgeline Seed', 'Denver', 'US', 'rest', { position: 5, n24: 9, n24_stage: 6, n24_fit: 1 }),
  firm('copperline', 'Copperline Ventures', 'Minneapolis', 'US', 'feedback', { position: 6, n24: 20, n24_stage: 9, n24_fit: 0, stopped: ['AI agents'],
    reasons: [{ k: 'feedback', text: 'It backed AI agents before and has stopped. Ask for feedback, not money.' }] }),
  firm('longacre', 'Longacre Fund', 'Chicago', 'US', 'long', { position: 7, n24: 140, n24_stage: 2, n24_fit: 1, n24_sector: 60, long_shot: true, stage_share: 0.02 }),
  firm('silo', 'Silo Ventures', 'Austin', 'US', 'held', { position: 8, n24: 25, n24_stage: 10, n24_fit: 3, holds: ['FieldFix', 'PartsPilot'], reasons: [{ k: 'held', text: 'Holds a competitor: FieldFix, PartsPilot.' }] }),
];

// Below a deck score of 8 every firm is "aim" (who to aim at once the deck is fixed), plus long shots and held firms.
const aim = (f) => (['best', 'strong', 'rest'].includes(f.tier) ? { ...f, tier: 'aim', say: f.say ? f.say.replace(/\s*Go now\.$/, '') : '' } : f);
const FIRMS_LOW = FIRMS_READY.filter((f) => f.tier !== 'feedback').map(aim);

const RESEARCH = {
  v: 2, at: '2026-11-20T10:00:00Z', stage: STAGE,
  competitors: [
    { name: 'FieldFix', site: 'fieldfix.example', src: 'https://example.com/fieldfix', what: 'Repair scheduling software for farm equipment dealers, sold per service bay.',
      raised: { text: '$12M Series A', date: '2025-06-12', ours: true }, facts: [{ k: 'work', v: 'Ex-Deere, Ex-AGCO', n: 'founders worked at' }], strong: [{ what: '400 dealerships use it', src: 'https://example.com/fieldfix-customers' }],
      news: [{ what: '2025: raised a $12M Series A led by Example Capital', src: 'https://example.com/fieldfix-news' }], backers: { ours: true, list: [{ name: 'Silo Ventures', slug: 'demo-silo' }, { name: 'Example Angels' }] },
      move: 'Hayloft books the repair and orders the part in one call; FieldFix only fills the calendar.' },
    { name: 'Tracto', site: 'tracto.example', src: 'https://example.com/tracto', what: 'Telematics boxes for tractors that warn before a breakdown.',
      raised: { text: '$4.5M seed', date: '2024-03-01', ours: false }, facts: [], strong: [], news: [{ what: '2024: partnered with a large dealer group in Iowa', src: 'https://example.com/tracto-news' }],
      backers: { ours: false, list: [{ name: 'Example Seed Fund' }] }, move: 'Tracto tells you a part will fail; Hayloft gets it fixed. Pitch it as a partner.' },
    { name: 'PartsPilot', site: 'partspilot.example', src: 'https://example.com/partspilot', what: 'AI assistant that finds the right replacement part from a photo.',
      raised: null, facts: [], strong: [{ what: 'Used in 60 parts counters', src: 'https://example.com/partspilot-counters' }], news: [], backers: { ours: false, list: [] },
      move: 'Parts lookup is one step of the repair. Hayloft owns the whole booking.' },
  ],
  investors: [
    // What they look for (round 4): Northfield one statement with "You have"; Grainbelt four, three matched; Tillwater one, no
    // match; Harrow and Ridgeline nothing known (no column).
    { slug: 'demo-northfield', name: 'Northfield Capital', apply: 'https://example.com/apply/northfield', badges: [{ k: 'spec', v: 'Laser Focus', n: 'Most deals in one field' }, { k: 'lead', v: 'Often leads', n: 'led 6 of its 11 deals last year: ask it to lead' }, { k: 'chq', v: '$250K to $1M', n: 'Cheque size' }],
      wants: [{ id: '1', quoted: true, text: 'Back operators who have done the job they are automating.', who: 'Example Partner', title: 'Partner', year: 2025, src: 'https://example.com/northfield/thesis', have: 'You ran a dealer service desk for nine years.' }] },
    { slug: 'demo-grainbelt', name: 'Grainbelt Ventures', badges: [{ k: 'lead', v: 'Sometimes leads', n: 'led 1 of its 8 deals last year' }],
      wants: [{ id: '2', quoted: true, text: 'Founders who already sell to the customer.', who: 'Example Partner', title: 'Partner', year: 2024, src: 'https://example.com/grainbelt/a', have: 'You signed a pilot with a 40-store dealer group.' },
        { id: '3', quoted: true, text: 'A technical co-founder from day one.', who: 'Grainbelt Ventures', title: 'Firm', year: 2025, src: 'https://example.com/grainbelt/b' },
        { id: '4', quoted: true, text: 'Software that replaces paperwork.', who: 'Example Partner', title: 'Partner', year: 2023, src: 'https://example.com/grainbelt/c', have: 'Your agent books the repair and orders the part in one call.' },
        { id: '5', quoted: true, text: 'Rural markets the big funds skip.', who: 'Example Partner', title: 'Partner', year: 2023, src: 'https://example.com/grainbelt/d', have: 'You sell to farm equipment dealers.' }] },
    { slug: 'demo-tillwater', name: 'Tillwater Partners', badges: [{ k: 'up', v: 'Hot & Fresh', n: 'New fund in 2026' }],
      wants: [{ id: '6', quoted: true, text: 'Marketplaces with a clear take rate.', who: 'Example Partner', title: 'Partner', year: 2025, src: 'https://example.com/tillwater/thesis' }] },
  ],
  skip: [{ slug: 'demo-silo', name: 'Silo Ventures', backed: ['FieldFix'] }, { slug: 'demo-baler', name: 'Baler Capital', backed: ['Tracto', 'PartsPilot'] },
    { slug: 'demo-furrow', name: 'Furrow Partners', backed: ['FieldFix'] }, { slug: 'demo-combine', name: 'Combine Ventures', backed: ['Tracto'] }],
  tried: [
    { name: 'CropDesk', outcome: 'Acquired', years: '2016 to 2021', happened: 'The dealer service app was bought by a parts distributor in 2021.', src: 'https://example.com/cropdesk', founders: ['Example Founder'] },
    { name: 'Agrify Repair', outcome: 'Changed direction', years: '2018 to 2022', happened: 'Moved from repair booking to selling used equipment online.', src: 'https://example.com/agrify', founders: [] },
    { name: 'TractorTalk', outcome: 'Shut down', years: '2015 to 2019', happened: 'Closed after dealers would not pay per booking.', src: 'https://example.com/tractortalk', founders: ['Another Founder'] },
  ],
  rounds: { n: 36, stage: STAGE, sector: 'AI agents', p25: 750000, p50: 1500000, p75: 2500000, p90: 4000000, ask: 1200000,
    amounts: [200000, 250000, 300000, 400000, 500000, 500000, 600000, 700000, 750000, 750000, 800000, 1000000, 1000000, 1200000, 1250000, 1500000, 1500000, 1500000, 1500000, 1750000, 2000000, 2000000, 2000000, 2250000, 2500000, 2500000, 2500000, 2750000, 3000000, 3000000, 3500000, 4000000, 4000000, 5000000, 6000000, 8000000],   // round 4: the dot chart
    line: 'Your ask of $1.2M sits inside the middle half of similar rounds.',
    peers: { uni: 41, unis: ['Example State University'], co: 35, cos: ['Example Tractor Co'], built: 28, known: 22, line: 'Put the nine years at the dealer desk on the team slide.' } },
  now: { competitors: '3 companies an investor will compare you with.', firms: 'Firms picked for your stage and field.', tried: '3 startups tried this before.' },
  todo: { competitors: 'Put these on your competition slide. Have your answer ready for each one.', firms: 'Start with the first firm. Press Pitch.', tried: 'Message one of these founders this week. Ask the three questions.', ask: 'Be ready to defend your number against these rounds.' },
};

const BASE = {
  v: 3,
  company: { name: 'Hayloft', one_line: 'An AI agent that books farm machinery repairs for equipment dealers.', stage: STAGE, stage_stated: true, sector: 'AI agents', ask_usd: 1200000,
    story: 'Hayloft says farm equipment dealers lose a day of repairs for every hour spent on the phone. Its AI agent takes the farmer’s call, books the service bay and orders the part, and Hayloft charges dealers per booking.',
    sectors: ['AI agents', 'Agriculture'], based_in: 'Des Moines', country: 'US', slides: 12 },
  read: { story: 'Hayloft says farm equipment dealers lose a day of repairs for every hour spent on the phone. Its AI agent takes the farmer’s call, books the service bay and orders the part, and Hayloft charges dealers per booking.',
    stage_claimed: STAGE, stage_stated: true, stage_read: STAGE, country: 'US', sectors: ['AI agents', 'Agriculture'], ask_usd: 1200000 },
  checks: { ask: { verdict: 'ok', text: null, lo: 400000, hi: 1500000, n: 36, ask: 1200000 }, stage: null },
  next: { kind: 'fix', text: 'Next step: fix these first. Then pitch the firms below.' },
  verdict: 'Fix 3 things first.',
  scores: { deck: 4.6, founders: 7.2, dp: 1 },   // 3 red flags, an average of 6.3: inside the 4.0 to 5.0 band (score-one-decimal.md)
  special: [
    { kind: 'Earned knowledge', what: 'Founder ran a dealer service desk for nine years', where: 'Slide 2', why: 'Few founders have done the job they are automating at this scale.', score: 12 },
    { kind: 'Exclusive access', what: 'Signed pilot with a 40-store dealer group', where: 'Slide 9', why: 'A pilot of this size is rare before a first round.', score: 12 },
  ],
  lead: { text: 'Nine years running a dealer service desk, 30,000 repair calls booked by hand.', where: 'Slide 9' },
  reds: [
    { what: 'Only one founder shown, no plan for engineering', where: 'Slide 9', why: 'A solo founder of an AI product needs a visible plan for building it.', fix: 'Name the first engineering hire, or the plan and the equity set aside for one.', score: 2, by: 'proof' },
    { what: 'Revenue figure differs between two slides', where: 'Slide 6', why: 'Two numbers for one fact make investors doubt the rest.', fix: 'Use one revenue figure everywhere, with the month it is from.', score: 3, by: 'words' },
    { what: 'No market size', where: 'Not in the deck', why: 'Investors need to see the business can get big.', fix: 'Add how many dealers there are and what they pay for repairs each year.', score: 2, by: 'words' },
  ],
  yellows: [
    { what: 'Deck is 12 slides with three on the product', where: 'Slide 1, Slide 4, Slide 5', why: 'The product takes three slides that could be one.', fix: 'Merge the product slides into one with a single screenshot.', score: 5, by: 'words' },
    { what: 'Pricing shown without what a dealer saves', where: 'Slide 8', why: 'A price alone does not show why a dealer would pay it.', fix: 'Put the saving per booking beside the price.', score: 5, by: 'words' },
    { what: 'Competition slide lists features only', where: 'Slide 10', why: 'A feature grid says little about why you win.', fix: 'Say in one line why dealers pick you over each one.', score: 6, by: 'words' },
    { what: 'The ask does not say what it pays for', where: 'Slide 12', why: 'Investors want to know what the money buys.', fix: 'Split the ask into hires, pilots and months of runway.', score: 6, by: 'words' },
  ],
  good: [
    { what: 'Founder ran a service desk for nine years', where: 'Slide 9', why: 'Deep knowledge of the buyer lowers the risk of building the wrong thing.', score: 9 },
    { what: 'Pilot with a named dealer group', where: 'Slide 9', why: 'A named customer is proof someone wants it.', score: 8 },
    { what: 'Clear problem in one sentence', where: 'Slide 2', why: 'Investors get the point in seconds.', score: 8 },
    { what: 'Simple pricing per booking', where: 'Slide 8', why: 'Easy to see how revenue grows.', score: 7 },
  ],
  firms: FIRMS_LOW.slice(0, 2),   // before the full research: the first 2 only; the rest are not in the page at all
  firms_more: 4,
  then: [],
};

const done = (r, firms) => ({ ...r, firms, firms_more: undefined, research: RESEARCH });
const ready = (r) => ({ ...r, verdict: 'Ready to send.', reds: [], next: { kind: 'pitch', text: 'Next step: pitch now. Start with the first firm below.' }, scores: { deck: 8.4, founders: 8.1, dp: 1 } });

export const DEMOS = {
  'first-wait': { title: 'The first wait while the report is made, then "Your report is ready."', report: BASE, research: 'finished-below-8', wait: true },
  'before-research': { title: 'Before the research is bought (deck 4.6/10)', report: BASE, research: 'finished-below-8' },
  'finished-below-8': { title: 'Research done, deck under 8: no Pitch buttons', report: done(BASE, FIRMS_LOW) },
  // 29 Nov 15:04: from a deck score of 7 the firms come in their groups with "What to say"; Pitch stays at 8. A 7.x deck has no
  // red flags (with any red flag the score stays at 7.0 or less), so it is the polish-only case.
  'finished-7': { title: 'Research done, deck 7.4/10: firm groups and What to say, no Pitch', report: done({ ...BASE, verdict: 'Ready to send.', reds: [],
    scores: { deck: 7.4, founders: 7.2, dp: 1 } }, (() => { let k = 0; return FIRMS_LOW.map((f) => (f.tier === 'aim' ? { ...f, tier: k++ === 0 ? 'best' : k <= 4 ? 'strong' : 'rest' } : f)); })()) },
  'finished-8': { title: 'Research done, deck 8.4/10: every firm group, Pitch active', report: done(ready(BASE), FIRMS_READY) },
  outstanding: { title: 'Research done, outstanding deck (9.3/10)', report: { ...done(ready(BASE), FIRMS_READY), scores: { deck: 9.3, founders: 9.1, dp: 1 },
    outstanding: { link: '/investors/?sectors=AI%20agents|Agriculture&stages=Pre-seed', latest: [{ slug: 'demo-northfield', name: 'Northfield Capital', date: '2026-11-12' }, { slug: 'demo-tillwater', name: 'Tillwater Partners', date: '2026-10-30' }] } } },
  'research-running': { title: 'Before the research, press Unlock: the research runs (waits on the steps in step 2)', report: BASE, research: 'running' },
  'not-enough-credits': { title: 'Before the research, press Unlock: not enough credits', report: BASE, research: 'out_of_credits' },
  'paid-unfinished': { title: 'Research paid but not finished: Finish the research', report: { ...BASE, research_paid: '2026-11-20T10:00:00Z' }, research: 'finished-below-8' },
  'research-failed': { title: 'Before the research, press Unlock: the research fails, nothing charged', report: BASE, research: 'failed' },
  'no-competitors': { title: 'Research done, no competitors and no earlier attempts found', report: done(BASE, FIRMS_LOW.slice(0, 3)), patch: { competitors: [], skip: [], tried: [], todo: { ...RESEARCH.todo, competitors: '', tried: '' } } },
  'with-slides': { title: 'Research done, with pictures of the slides (invented pictures drawn in the page, not a real deck)', report: null, pics: true },
  'with-slides-before': { title: 'Before the research, with pictures of the slides (invented)', report: BASE, research: 'finished-below-8', pics: true },
  'no-ask': { title: 'Research done, the deck names no ask', report: { ...done(BASE, FIRMS_LOW.slice(0, 3)), company: { ...BASE.company, ask_usd: null }, read: { ...BASE.read, ask_usd: null } },
    patch: { rounds: { ...RESEARCH.rounds, ask: null, line: '', peers: null }, todo: { ...RESEARCH.todo, ask: 'Add your ask to the deck: the amount and what it pays for.' } } },
  // 29 Nov 15:43: fewer than 10 such rounds in the last 24 months: the last 5 years (rounds.months 60)
  'ask-5-years': { title: 'Research done, few recent rounds: Your ask from the last 5 years', report: { ...done(ready(BASE), FIRMS_READY),
    research: { ...RESEARCH, rounds: { ...RESEARCH.rounds, n: 8, months: 60, p25: 600000, p50: 1000000, p75: 1750000, p90: 3000000,
      line: 'Your ask is at the high end of the usual range. Announced rounds lean large, so the true middle is lower than $1M.',
      amounts: [400000, 600000, 750000, 1000000, 1000000, 1500000, 2000000, 3000000] } } } },
  'few-firms': { title: 'Research done, fewer firms than expected (wider match)', report: { ...done(BASE, FIRMS_LOW.slice(0, 2).map((f) => ({ ...f, match: 'wider' }))), wider: true } },
  'old-format': { title: 'An old report (before 28 Nov): no story line, no firm groups, no slide count', report: {
    v: 2, company: { name: 'Hayloft', one_line: 'AI agent that books farm machinery repairs.', stage: STAGE, sector: 'AI agents', ask_usd: null, based_in: 'Des Moines' },
    verdict: BASE.verdict, scores: { deck: 6, founders: 7 }, reds: BASE.reds, yellows: BASE.yellows, good: BASE.good, lead: BASE.lead, special: [],
    firms: [firm('northfield', 'Northfield Capital', 'Des Moines', 'US', undefined, { n12: 9, n90: 2, last_deal: '2026-10-02', fit: 3, stage_pct: 86, sector_pct: 68, n24: undefined, n24_stage: undefined }),
      firm('grainbelt', 'Grainbelt Ventures', 'Kansas City', 'US', undefined, { n12: 6, fit: 2, stage_pct: 70, sector_pct: 50, geo: 'country', n_country: 4, n24: undefined, n24_stage: undefined }),
      firm('tillwater', 'Tillwater Partners', 'Omaha', 'US', undefined, { n12: 12, fit: 1, stage_pct: 60, sector_pct: 30, n24: undefined, n24_stage: undefined })],
    then: [] } },
  'old-format-research': { title: 'An old report with its full research', report: null },
};
DEMOS['old-format-research'].report = { ...DEMOS['old-format'].report, research: RESEARCH };
DEMOS['with-slides'].report = DEMOS['finished-8'].report;
// the patch for a state: applied to the research of that report
for (const d of Object.values(DEMOS)) if (d.patch && d.report.research) d.report = { ...d.report, research: { ...d.report.research, ...d.patch } };

// Only preview hosts and a developer's own machine show the examples; regretamin.com never does.
export const demoHost = (host) => /\.pages\.dev$/i.test(String(host || '').split(':')[0]) || /^(localhost|127\.0\.0\.1)$/i.test(String(host || '').split(':')[0]);
