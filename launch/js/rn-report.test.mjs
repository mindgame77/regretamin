// Download PDF and Copy for AI must say what the page says (Task 1, 3 Dec). Invented data in the real shape (report-rules.md, section 11).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('./rn-parts.js');
const R = require('./rn-report.js'), F = require('./rn-phone.fixture.js');
const site = JSON.parse(fs.readFileSync(new URL('../rn-words.json', import.meta.url)));
const W = { words: site.words, fixed: site.fixed };
const words = Object.assign({}, W.words, { fixed: W.fixed });

// quarters in the real shape: [first day, rounds, average]. The fixture's 24 points run 2024-01 to 2025-12.
const QUARTERS = [['2024-01-01', 9, 900000], ['2024-04-01', 12, 2400000], ['2024-07-01', 8, 600000], ['2024-10-01', 10, 1100000], ['2025-01-01', 11, 1500000], ['2025-04-01', 7, 1800000]];
function view(o) {
  o = o || {}; const v = F.view();
  v.exceptional.cards = [
    { kind: 'Lead with this', what: 'Built and sold a first company.', why: '', where: 'Slide 9', lead: true, more: { text: 'Invented Works was acquired.', amount: '$12M', src: 'https://news.example/invented-works' } },
    { kind: 'Timing', what: 'The rule changes in March.', why: 'Buyers must switch by then.', where: 'Slide 3', lead: false, more: null },
    { kind: 'Earlier company', what: 'Ann Lee built Lunch Co', why: '', where: null, lead: false, more: { text: 'It shut down in 2021.', amount: null, src: 'https://news.example/lunch' } },
  ].slice(0, o.cards == null ? 3 : o.cards);
  v.raise.rounds.quarters = o.quarters || QUARTERS;
  if (o.few) v.raise.rounds.points = v.raise.rounds.points.slice(0, 3);
  return v;
}
const strip = (h) => h.replace(/<[^>]+>/g, '\n').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').split('\n').map((x) => x.trim()).filter(Boolean);
const pdfText = (d) => d.content.map((b) => (Array.isArray(b.text) ? b.text.map((x) => x.text).join('') : b.text)).join('\n');
const page = (v) => R.render(v, W, null, {});
const copy = (v) => R.aiText(v, W), pdf = (v) => pdfText(R.pdfDoc(v, W));

test('every exceptional card: the strongest first, kind, text, slide, and no number (no 12/10), in the page, the PDF and the copy', () => {
  const v = view(), p = strip(page(v)).join('\n');
  for (const [name, txt] of [['page', p], ['copy', copy(v)], ['pdf', pdf(v)]]) {
    const at = (s) => { const i = txt.indexOf(s); assert.ok(i >= 0, `${name}: ${s}`); return i; };
    assert.ok(at('Built and sold a first company.') < at('The rule changes in March.'), name + ': the strongest thing is first');
    assert.ok(at('The rule changes in March.') < at('Ann Lee built Lunch Co'), name + ': order of the page');
    for (const s of ['Lead with this', 'Buyers must switch by then.', 'Slide 9', 'Slide 3']) at(s);
  }
  // Founder, 4 Dec: badges with no number.
  assert.ok(!copy(v).includes('12/10') && !pdf(v).includes('12/10') && !/12\n?\/10/.test(p) && !page(v).includes('rn-twelve'));
});

test('the "We found" line: amount when there is one, the sentence and the source link', () => {
  const v = view(), c = copy(v), d = R.pdfDoc(v, W), pg = page(v);
  assert.ok(c.includes('We found: $12M Invented Works was acquired. https://news.example/invented-works'));
  assert.ok(c.includes('We found: It shut down in 2021. https://news.example/lunch'));   // no amount stated: none written
  assert.ok(!/We found: undefined|We found: null/.test(c));
  assert.ok(pg.includes('href="https://news.example/invented-works"') && pg.includes('$12M'), 'the page says the same');
  const links = d.content.filter((b) => Array.isArray(b.text)).map((b) => b.text.find((x) => x.link).link);
  for (const l of ['https://news.example/invented-works', 'https://news.example/lunch']) assert.ok(links.includes(l), l);   // other blocks (news, who tried) carry their own links too
  assert.equal((c.match(/We found:/g) || []).length, 2, 'only on cards that have one');
});

test('a source that is not a web address is not written as a link', () => {
  const v = view({ cards: 1 }); v.exceptional.cards[0].more.src = 'javascript:alert(1)';
  assert.ok(!copy(v).includes('javascript:') && !JSON.stringify(R.pdfDoc(v, W)).includes('javascript:'));
});

test('the ask chart in words: caption, then highest, lowest and latest quarterly average with their quarters', () => {
  const v = view(), rd = v.raise.rounds, cap = `${rd.n} ${rd.stage} rounds in ${rd.sector} in the last ${rd.months} months.`;
  const labels = [...page(v).matchAll(/class="rn-cq"[^>]*>([^<]+)</g)].map((m) => m[1]);   // what the chart prints
  assert.deepEqual(labels.sort(), ['$1.8M', '$600K', '$2.4M'].sort());
  for (const [name, txt] of [['copy', copy(v)], ['pdf', pdf(v)]]) {
    assert.ok(txt.includes(cap), name + ' caption');
    assert.ok(txt.includes('Highest quarterly average: $2.4M (Q2’24)'), name);
    assert.ok(txt.includes('Lowest quarterly average: $600K (Q3’24)'), name);
    assert.ok(txt.includes('Latest quarterly average: $1.8M (Q2’25)'), name);
    assert.ok(txt.indexOf(cap) < txt.indexOf('Highest quarterly average'), name + ' caption first');
    assert.ok(!/not drawn|your ask|ask band/i.test(txt.slice(txt.indexOf(cap), txt.indexOf(cap) + 400)), name + ': no sentence the page does not say');
  }
  assert.ok(page(v).includes(cap));
});

test('the latest quarter is marked once: when it is the highest, no second line', () => {
  const q = [['2024-01-01', 9, 900000], ['2024-04-01', 12, 400000], ['2025-04-01', 7, 2800000]];
  const v = view({ quarters: q }), c = copy(v);
  assert.ok(c.includes('Highest quarterly average: $2.8M (Q2’25)') && c.includes('Lowest quarterly average: $400K (Q2’24)'));
  assert.ok(!c.includes('Latest quarterly average'));
  assert.equal([...page(v).matchAll(/class="rn-cq"/g)].length, 2, 'the page marks two quarters');
});

test('same rule as the page: a quarter with one round counts; fewer than two quarters gives only the caption', () => {
  const v = view({ quarters: [['2024-04-01', 12, 2400000]] }), c = copy(v);
  assert.ok(c.includes('rounds in') && !/quarterly average/.test(c));
  assert.equal([...page(v).matchAll(/class="rn-cq"/g)].length, 0);
});

test('a quarter with one round is a point on the line', () => {
  const v = view({ quarters: [['2024-01-01', 1, 900000], ['2024-04-01', 1, 2400000]] }), c = copy(v);
  assert.ok(/Highest quarterly average/.test(c) && /Lowest quarterly average/.test(c));
  assert.equal([...page(v).matchAll(/class="rn-cq"/g)].length, 2);
});

test('fewer than 5 rounds: the page says we hold too few, so do the copy and the PDF; no chart words', () => {
  const v = view({ few: true });
  assert.ok(strip(page(v)).join('\n').includes(W.words.ask_none));
  for (const txt of [copy(v), pdf(v)]) assert.ok(txt.includes(W.words.ask_none) && !/quarterly average/.test(txt));
});

test('the order of the page is kept: exceptional, facts, firms, the ask chart, the deck', () => {
  const c = copy(view()), at = (s) => c.indexOf('\n## ' + s) >= 0 ? c.indexOf('\n## ' + s) : c.indexOf('\n### ' + s);
  assert.ok(at(W.fixed.exceptional) < at(W.fixed.raise) && at(W.fixed.raise) < at(W.words.ask_title) && at(W.words.ask_title) < at(W.fixed.deck));
});

test('the PDF and the copied text follow the page: founders who raised with the check, competitors\' columns, investors of those who tried (founder, 3 Dec)', () => {
  const v = view();
  v.raise.peers = { rounds: 36, months: 24, known: 30, uni: 40, co: 30, built: 20, unis: ['Alpha University'], cos: ['Beta Corp'], mine: { uni: null, co: true, built: null } };
  v.competitors = [{ name: 'Comp 0', line: 'Makes things', has: ['$10M Series A', '900 customers'], news: [{ text: '2026: an invented item.', src: 'https://n.example/x' }],
    backers: { ours: false, list: [{ name: 'Fund A', slug: 'fund-a' }, { name: 'Fund B', slug: null }, { name: 'C' }, { name: 'D' }, { name: 'E' }, { name: 'F' }] } }];
  v.tried = [{ name: 'OldCo', years: '2016 to 2020', status: 'Shut down', happened: 'Ran out of money.', src: 'https://b.example/x', founders: [{ name: 'A. Person', url: 'https://l.example/a' }], backers: [{ name: 'Index Ventures', slug: 'index-ventures' }] },
    { name: 'OtherCo', years: null, status: 'Acquired', happened: 'Sold.', src: 'https://b.example/y', founders: [], backers: [] }];
  const c = copy(v), d = JSON.stringify(R.pdfDoc(v, W));
  for (const t of ['What the founders who raised had', '40%: Had a founder from a top university (Alpha University)', '30%: Had a founder from a known company (Beta Corp). Your team has this.',
    'They have: $10M Series A; 900 customers', 'In the news: 2026: an invented item. https://n.example/x', 'Backed by: Fund A, Fund B, C, D, E',
    'OldCo, 2016 to 2020 (Shut down): Ran out of money. https://b.example/x', 'A. Person', 'Backed by: Index Ventures']) { assert.ok(c.includes(t), 'copied text: ' + t); }
  assert.ok(!c.includes('E, F') && (c.match(/Backed by:/g) || []).length === 2);       // at most 5 investors; no line for a company with none
  assert.equal((c.match(/Your team has this\./g) || []).length, 1);   // said only where the founders have it
  assert.ok(d.includes('Backed by: Index Ventures') && d.includes('Had a founder from a known company'));
});

// ---- Task 3 (3 Dec): nothing found in "What's exceptional about you": the block is not drawn (rule 0.2) on every surface ----------------
const PH = require('./rn-phone.js');
const phoneWords = Object.assign({}, site.words, JSON.parse(fs.readFileSync(new URL('../rn-phone.json', import.meta.url))).words);
const PW = { words: phoneWords, fixed: site.fixed };
const none = () => { const v = view({ cards: 0 }); v.exceptional.found = 0; v.exceptional.short = true; return v; };

test('nothing found: the phone has no exceptional card, and its count follows (1 OF N counts the cards that exist)', () => {
  const withCards = PH.cards(view({ cards: 2 }), PW, { photo: '/p.jpg' }), without = PH.cards(none(), PW, { photo: '/p.jpg' });
  assert.equal(withCards.filter((c) => c.id.startsWith('exc-')).length, 2);
  assert.equal(without.filter((c) => c.id.startsWith('exc-')).length, 0);
  assert.equal(without.length, withCards.length - 2, 'only the exceptional cards are gone');
  assert.ok(!without.some((c) => c.html.includes(PW.words.exceptional_none) || c.html.includes(PW.fixed.exceptional)), 'no waiting line, no header of the block');
  const last = without.length, top = PH.frame(without, 0, PW), end = PH.frame(without, last - 1, PW);
  assert.ok(top.includes(`1 of ${last}`.replace(/^/, '')) || new RegExp(`1\\D+${last}`, 'i').test(strip(top).join(' ')), 'first card says 1 of N');
  assert.ok(new RegExp(`${last}\\D+${last}`).test(strip(end).join(' ')), 'last card says N of N');
  assert.ok(without[1].id === 'facts', 'the facts card follows the result');
});

test('nothing found: the computer page leaves the block out', () => {
  const h = page(none());
  assert.ok(!h.includes('id="exceptional"') && !h.includes(site.words.exceptional_none) && !h.includes(site.fixed.exceptional));
  assert.ok(h.includes('rn-facts'), 'the rest of the page is still there');
  assert.ok(page(view()).includes('id="exceptional"'), 'and with cards it is drawn');
});

test('nothing found: Download PDF and Copy for AI leave the block out too', () => {
  const v = none();
  for (const txt of [copy(v), pdf(v)]) {
    assert.ok(!txt.includes(site.fixed.exceptional) && !txt.includes(site.words.exceptional_none) && !txt.includes('12/10'));
    assert.ok(txt.includes(site.fixed.raise), 'the next block is there');
  }
  assert.ok(copy(view()).includes(site.fixed.exceptional), 'with cards the heading is there');
});

test('the scores strip: five areas, colours by number, a dash for a silent area, nothing without area scores', () => {
  const W = { areas: { team: 'Team', idea: 'Idea', moat: 'Moat', competition: 'Competition', traction: 'Traction' }, areas_long: { idea: 'Problem and idea' }, how_title: 'How we score', how_sub: 'Sub', how_counts: 'counts {n}×', areas_aria: 'Scores by area' };
  const areas = [{ id: 'team', weight: 2, score: 7 }, { id: 'idea', weight: 1, score: 6 }, { id: 'moat', weight: 2, score: 9 }, { id: 'competition', weight: 1, score: 3 }, { id: 'traction', weight: 1.5, score: null }];
  const h = R.strip({ result: { areas } }, W);
  assert.equal((h.match(/class="rn-ssc"/g) || []).length, 5);
  assert.ok(/rn-ss-g">7</.test(h) && /rn-ss-y">6</.test(h) && /rn-ss-r">3</.test(h) && /rn-ss-n">–</.test(h));
  assert.ok(h.includes('counts 1.5×') && h.includes('counts 2×') && h.includes('Problem and idea') && h.includes('hidden'));
  assert.ok(!R.strip({ result: { areas } }, W, { short: true }).includes('rn-ssl'));   // the phone: icons and numbers only
  assert.equal(R.strip({ result: {} }, W), ''); assert.equal(R.strip({ result: { areas: [] } }, W), '');
});

test('the deck: Next and Previous go one slide at a time; an empty slide is not skipped', () => {
  const it = (what) => ({ what });
  const tiles = [   // whole deck (2 comments), slide 1 (1), slide 2 (nothing), slide 3 (nothing), slide 4 (1)
    { key: 'whole', red: [], amber: [it('a')], good: [it('b')] },
    { n: 1, red: [it('c')], amber: [], good: [] },
    { n: 2, red: [], amber: [], good: [] },
    { n: 3, red: [], amber: [], good: [] },
    { n: 4, red: [], amber: [], good: [it('d')] },
  ];
  const line = R.lineOf(tiles), seen = [];   // line: tile 0, 0, 1, 2, 3, 4
  let off = 0; seen.push(line[off].tile);
  while (R.canNext(line, off, 3)) { off = R.nextOff(line, off, 3); seen.push(line[off].tile); }
  assert.deepEqual(seen, [0, 1, 2, 3, 4], 'every slide in turn, the empty ones too, even though 3 comments fit in the window');
  const back = [line[off].tile]; while (off > 0) { off = R.prevOff(line, off, 3); back.push(line[off].tile); }
  assert.deepEqual(back, [4, 3, 2, 1, 0]);
  assert.equal(R.canNext(line, line.length - 1, 3), false, 'nothing after the last slide');
});

test('the deck: a slide with more comments than fit is paged inside before the next slide', () => {
  const many = Array.from({ length: 5 }, (_, i) => ({ what: 'x' + i }));
  const line = R.lineOf([{ key: 'whole', red: [], amber: [], good: [] }, { n: 1, red: many, amber: [], good: [] }, { n: 2, red: [], amber: [], good: [{ what: 'z' }] }]);
  // line: slide 1 x5 (index 0..4), slide 2 (index 5)
  assert.equal(R.nextOff(line, 0, 2), 2); assert.equal(R.nextOff(line, 2, 2), 4);   // 2 at a time inside the slide
  assert.equal(R.nextOff(line, 4, 2), 5, 'the last comment is in view: on to the next slide');
  assert.equal(R.prevOff(line, 4, 2), 2); assert.equal(R.prevOff(line, 2, 2), 0); assert.equal(R.prevOff(line, 5, 2), 0, 'back to the start of the slide before');
});

// ---- 6 Dec: competitors' "They have" lines link to their source; no news anywhere = no "In the news" column; nobody tried = no "Ask these founders" ----
test('competitors: a looked-up line is a link, and the news column is drawn only when some competitor has news', () => {
  const v = view(), comp = (o) => Object.assign({ name: 'Comp', line: 'Makes things', has: ['$10M round', '900 customers'], hasSrc: ['https://n.example/round', null], news: [], backers: { ours: false, list: [] } }, o);
  v.competitors = [comp()];
  const h = page(v), rows = h.slice(h.indexOf('rn-rows'));
  assert.ok(rows.includes('href="https://n.example/round"') && rows.includes('$10M round'));          // linked
  assert.ok(!rows.includes('900 customers</a>'));                                                     // no source: plain text
  assert.ok(rows.includes('rn-nonews') && !h.includes(`>${W.words.comp_news}<`));                      // nothing in the news: no empty label
  v.competitors = [comp(), comp({ name: 'Other', news: [{ text: 'Raised again.', src: 'https://n.example/n' }] })];
  const h2 = page(v);
  assert.ok(!h2.includes('rn-nonews') && h2.includes(`>${W.words.comp_news}<`));                       // some news: the column is back, the others get a blank cell
});
test('"Ask these founders" is drawn only when someone is listed under who tried this before', () => {
  const v = view(); v.tried = [];
  assert.ok(!page(v).includes('rn-askf'));
  v.tried = [{ name: 'OldCo', years: '2016 to 2020', status: 'Shut down', happened: 'Ran out of money.', src: 'https://b.example/x', founders: [], backers: [] }];
  assert.ok(page(v).includes('rn-askf'));
});


test('zero competitors: the page and the PDF say "We found no live competitors." (founder, 6 Dec 2026)', () => {
  const v = view(); v.competitors = [];
  assert.ok(page(v).includes('We found no live competitors.'));
  assert.ok(pdf(v).includes('We found no live competitors.'));
  assert.equal(words.comp_none, 'We found no live competitors.');
});

test('schooling and past jobs show under each founder name, each a link to its source (founder, 6 Dec 2026)', () => {
  const v = view();
  v.founders = [{ name: 'Brian Chesky', line: [{ text: 'Harvard', src: 'https://edu.example/h', kind: 'education' }, { text: 'ex-Google', src: 'https://work.example/g', kind: 'past_employer' }] }];
  const html = page(v);
  assert.ok(html.includes('Brian Chesky'));
  assert.ok(html.includes('Harvard') && html.includes('ex-Google'));
  assert.ok(html.includes('href="https://edu.example/h"') && html.includes('href="https://work.example/g"'));
  assert.ok(html.includes('Harvard') && html.indexOf('Brian Chesky') < html.indexOf('Harvard'));
  assert.ok(pdf(v).includes('Brian Chesky') && pdf(v).includes('Harvard') && pdf(v).includes('ex-Google'));
});
