import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { onRequestPost } from '../report-view.js';
import { buildView, exceptionalOf, isTopUniversity, raiseFirms, savedFirms, firmsToSave, deckOf, foundersOf } from './view.js';
import { rangeKey, choose, valid, show, PHRASES, idOf } from './phrases.js';
import { PICS } from './phrase_pics.js';

const require = createRequire(import.meta.url);
const RN = require('../../../js/rn-parts.js');
const R = require('../../../js/rn-report.js');   // finds RN through require
const WORDS = JSON.parse(fs.readFileSync(new URL('../../../rn-words.json', import.meta.url)));
const SCORES = null;
const W = Object.assign({}, WORDS.words, { fixed: WORDS.fixed });

// Invented company, firms, competitors. Nothing here is a real startup, deck or investor.
const ID = '22222222-2222-2222-2222-222222222222';
const card = (n, kind = 'Team') => ({ what: `Exceptional thing ${n}`, kind, why: `Because ${n}`, where: `Slide ${n}` });
const firm = (n, tier = 'best') => ({ slug: `f${n}`, name: `Fund ${n}`, city: 'Austin', country: 'US', tier });
// The My investors list's own rows (mi_list) and "want" lines (mi_lines), invented. Light, signals and activity are the live row's fields.
const mfirm = (n, light = 'green') => ({ slug: `f${n}`, name: `Fund ${n}`, city: 'Austin', state: 'TX', country: 'US', light, activity: 'Active', signals: n === 1 ? ['fund', 'lead'] : [], deals_now: 12, deals_prev: 4, led_now: 7, stage2: 3 });
const LIST = { firms: [mfirm(1, 'gold'), mfirm(2), mfirm(3), mfirm(4), mfirm(5), mfirm(6), mfirm(7), mfirm(8, 'blue'), mfirm(9, 'red')] };
const LINES = { firms: [{ slug: 'f1', lines: [{ id: 'a', quote: null, summary: 'agents for small teams', src: 'https://s.example/a', type: 'site', have: ['40 teams'] }, { id: 'b', summary: 'second', have: ['x'] }] }, { slug: 'f2', lines: [{ id: 'c', summary: 'only a want', src: null, have: null }] }] };
const FIRMS = { list: LIST, lines: LINES };
const REPORT = (o = {}) => ({
  v: 3, company: { name: 'Invented Co', stage: 'Seed', sector: 'Consumer', sectors: ['Consumer'], country: 'DE', ask_usd: 2000000, slides: 8 },
  scores: { deck: 6.4 }, reds: [{ what: 'Red one', where: 'Slide 2', fix: 'Fix it' }, { what: 'Red two', where: 'Slide 2' }], yellows: [{ what: 'Amber', where: 'Slide 3' }], good: [{ what: 'Good', where: 'Slide 5' }],
  special: [card(1), card(2), card(3), card(4), card(5)],
  firms: [firm(1), firm(2), firm(3), firm(4), firm(5), firm(6), firm(7), { ...firm(8, 'long') }, { ...firm(9, 'feedback') }],
  record: { secret: 'THE DECK RECORD' }, draft: 'SECRET DRAFT', slides: [{ big: 'x' }],
  research: { v: 2, stage: 'Seed', investors: [{ slug: 'f1', name: 'Fund 1', apply: 'https://f1.example/apply', badges: [{ k: 'lead', v: 'Often leads' }], wants: [{ text: 'agents', src: 'https://s.example/a', have: '40 teams' }, { text: 'second' }] }],
    competitors: Array.from({ length: 7 }, (_, i) => ({ name: `Comp ${i}`, what: 'Makes things', raised: { text: '$10M Series A' }, strong: ['900 customers'], news: ['2024: bought a rival'], facts: [], backers: { ours: false, list: [{ name: 'Backer' }] } })),
    tried: [{ name: 'OldCo', years: '2016 to 2020', status: 'Shut down', happened: 'Ran out of money.', src: 'https://b.example/x', founders: [{ name: 'A. Person', url: 'https://l.example/a' }] }, { name: 'Weird', status: 'Closed, kind of', happened: 'Unclear.' }],
    rounds: { n: 12, p25: 1e5, p50: 4e5, p75: 9e5, p90: 1.4e6, amounts: [2e4, 3e4, 1e5, 2e5, 4e5, 5e5, 9e5, 1.2e6], months: 24, ask: 2000000, stage: 'Seed', sector: 'Consumer', line: 'x' } },
  job: { kind: 'full', draft: { report: {}, work: {} }, lines: [], fail: null }, ...o });
const NUMS = { topline: 143, fit: 49, stage: 'Series A', sector: 'Consumer', rounds: { n: 12, p25: 1e5, p50: 4e5, p75: 9e5, p90: 1.4e6, amounts: [2e4, 3e4, 1e5, 2e5, 4e5, 5e5, 9e5, 1.2e6], months: 24 }, peers: { rounds: 36, months: 24, known: 30, uni: 12, co: 9, built: 6, unis: ['Alpha University'], cos: ['Beta Corp'] } };

test('score ranges: 6 covers 6.0 to 6.9, exactly 6.9 is its own, exactly 10 is in 9, no score no range', () => {
  const k = [0, 0.9, 1, 5.99, 6, 6.8, 6.9, 7, 9.9, 10, null, 11, -1].map(rangeKey);
  assert.deepEqual(k, ['0', '0', '1', '6', '6', '6', '6.9', '7', '9', '9', null, null, null]);
  assert.equal(rangeKey(6.9000001), '6.9'); assert.equal(rangeKey(6.94), '6.9');   // one decimal
});
test('phrases: the founder\'s lists, one random pick of the range, validated against today\'s lists', () => {
  assert.deepEqual(Object.keys(PHRASES), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '6.9']);
  assert.deepEqual(Object.values(PHRASES).map((l) => l.length), [1, 1, 2, 2, 2, 2, 3, 2, 2, 3, 1]);
  assert.deepEqual(PHRASES['6.9'], ['66, 67, 68, 69 :)']); assert.equal(PHRASES['9'][0], 'WOW!');
  const pics = { '6b': ['6b-1.jpg', '6b-2.webp'] };
  const seen = new Set(); for (let i = 0; i < 60; i++) { const c = choose('6', pics); seen.add(c.p); assert.ok(valid(c, '6', pics)); }
  assert.deepEqual([...seen].sort(), [0, 1, 2]);                                             // every phrase of the range can come up
  assert.deepEqual(choose('6', pics, () => 0.5), { k: '6', p: 1, q: 1 });                    // phrase 6b has two pictures: one is picked too
  assert.deepEqual(choose('6', pics, () => 0), { k: '6', p: 0, q: null });                   // a phrase with no picture shows alone
  assert.deepEqual(show({ k: '6', p: 1, q: 1 }, pics), { text: "Decent. Don't get comfortable.", pic: '/assets/scores/6b-2.webp' });
  assert.deepEqual(show({ k: '6', p: 0, q: null }, pics), { text: 'Not bad.', pic: null });
  assert.ok(!valid({ k: '6', p: 3, q: null }, '6', pics) && !valid({ k: '5', p: 0, q: null }, '6', pics) && !valid({ k: '6', p: 1, q: null }, '6', pics) && !valid(null, '6', pics));   // a saved pick that no longer fits is chosen again
  assert.equal(idOf('6.9', 0), '6.9'); assert.equal(idOf('2', 1), '2b');
});

test("what's exceptional: two or four, never three, never more than four; a top university is always shown", () => {
  const n = (k, o) => exceptionalOf({ special: Array.from({ length: k }, (_, i) => card(i + 1)) }, o);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map((k) => n(k).cards.length), [0, 1, 2, 2, 4, 4, 4]);
  assert.ok([0, 1, 2, 3, 4, 5, 9].every((k) => n(k).cards.length !== 3));
  assert.deepEqual([0, 1, 2].map((k) => n(k).short), [true, false, false]);   // one found shows one; none found waits for the founder
  // three found with the third a top university: it is kept, the weakest of the others goes
  const three = { special: [card(1), card(2), card(3, 'University')] };
  const got = exceptionalOf(three, { trust: true }).cards; assert.equal(got.length, 2); assert.ok(got.some((c) => c.what === 'Exceptional thing 3' && c.top_university)); assert.equal(got[0].what, 'Exceptional thing 3');
  // the list of universities works as well as the reading's own mark
  assert.ok(isTopUniversity({ what: 'Studied at Alpha University' }, ['alpha university'], false)); assert.ok(!isTopUniversity({ what: 'Studied at Alpha University', kind: 'Team' }, [], true));
  assert.ok(isTopUniversity({ what: 'x', kind: 'University' }, [], true)); assert.ok(!isTopUniversity({ what: 'x', kind: 'University' }, [], false));
  // Founder, 3 Dec: the top 25 from our own data. A card must name one of them; the reading's "University" alone is not enough.
  assert.ok(isTopUniversity({ kind: 'University', what: 'Both founders have a PhD from MIT' }));
  assert.ok(isTopUniversity({ kind: 'Team', what: 'The CTO studied at Stanford' }));
  assert.ok(isTopUniversity({ kind: 'Team', what: 'Spun out of the University of Chicago' }));
  assert.ok(!isTopUniversity({ kind: 'University', what: 'Both founders studied at Alpha University' }));
  assert.ok(!isTopUniversity({ kind: 'Timing', what: 'Offices in Cambridge and Berkeley; the limit is summit capacity' }));   // places, and no "mit" inside a word
  assert.ok(!isTopUniversity({ kind: 'Team', what: 'Signed Duke Energy and Columbia Sportswear as customers' }));
  // Founder, 4 Dec: the eight Ivies plus the QS top 25.
  assert.ok(isTopUniversity({ kind: 'University', what: 'PhD at ETH Zurich, MSc at Tsinghua' })); assert.ok(isTopUniversity({ kind: 'Team', what: 'Both studied at Dartmouth' }));
  assert.ok(isTopUniversity({ kind: 'Team', what: 'MBA from Harvard Business School' }));
  assert.ok(!isTopUniversity({ kind: 'University', what: 'Studied at Penn State and holds ETH' })); assert.ok(!isTopUniversity({ kind: 'University', what: 'Studied at Duke and at Georgia Tech' }));   // off the list now
  assert.ok(!isTopUniversity({ kind: 'Team', what: 'Graduated from a school in Chicago' }));   // a place, not the university
});

test('your raise: five firms of the My investors list, gold and green only, with their want lines; the count is the list\'s gold plus green', () => {
  const r = raiseFirms(LIST, LINES, 49);
  assert.equal(r.rows.length, 5); assert.deepEqual(r.rows.map((f) => f.slug), ['f1', 'f2', 'f3', 'f4', 'f5']); assert.equal(r.fit, 7);   // 7 gold and green in the list, not the 49 given
  assert.deepEqual(r.avatars, ['Fund 6', 'Fund 7']);
  assert.equal(r.rows[0].light, 'gold'); assert.deepEqual(r.rows[0].signals, ['fund', 'lead']); assert.equal(r.rows[0].lines[0].have[0], '40 teams'); assert.equal(r.rows[0].lines.length, 2);
  assert.equal(r.rows[1].lines[0].summary, 'only a want'); assert.deepEqual(r.rows[2].lines, []);
  assert.ok(!JSON.stringify(r).includes('Fund 8') && !JSON.stringify(r).includes('Fund 9'));          // blue and red firms are not on the page
  assert.equal(raiseFirms(null, null, 31).fit, 31); assert.equal(raiseFirms(null, null, null).fit, null); assert.deepEqual(raiseFirms(null, null, 5).rows, []);
});

test('your raise, saved (founder, 22 Dec 2026): the saved five in their saved order, whatever their light is now, and the saved count', () => {
  const pick = firmsToSave(LIST);
  assert.deepEqual(pick.rows.map((f) => f.slug), ['f1', 'f2', 'f3', 'f4', 'f5']); assert.deepEqual(pick.avatars, ['Fund 6', 'Fund 7']); assert.equal(pick.fit, 7);
  assert.equal(firmsToSave(null), null); assert.equal(firmsToSave({}), null);
  const saved = savedFirms({ firms: { rows: [{ slug: 'f8', name: 'Fund 8' }, { slug: 'f2', name: 'Fund 2' }, { slug: 'gone', name: 'Gone Fund' }], avatars: ['A', 'B'], fit: 40 } });
  const r = raiseFirms(LIST, LINES, 49, saved);
  assert.deepEqual(r.rows.map((f) => f.slug), ['f8', 'f2', 'gone']); assert.equal(r.rows[0].light, 'blue');   // kept even though it is blue now
  assert.equal(r.rows[2].name, 'Gone Fund'); assert.equal(r.rows[2].light, null);                          // no longer listed: the saved name, no light
  assert.deepEqual(r.avatars, ['A', 'B']); assert.equal(r.fit, 40);
  for (const bad of [null, {}, { firms: null }, { firms: { rows: 'x', fit: 1 } }, { firms: { rows: [], fit: -1 } }, { firms: { rows: [], fit: 1.5 } }]) assert.equal(savedFirms(bad), null);
  assert.equal(savedFirms({ firms: { rows: Array.from({ length: 9 }, (_, i) => ({ slug: 's' + i })), fit: 9 } }).rows.length, 5);
  const v = buildView(ID, REPORT(), NUMS, null, { list: LIST, lines: LINES, saved });
  assert.equal(v.result.fit, 40); assert.equal(v.raise.firms.fit, 40);                                    // the headline count is the saved one too
});

test('the view holds only what the blocks show: no deck record, no draft, no slides, no heartbeat', () => {
  const v = buildView(ID, REPORT(), NUMS), s = JSON.stringify(v);
  for (const secret of ['THE DECK RECORD', 'SECRET DRAFT', '"record"', '"draft"', '"lines"', '"job"', 'heartbeat']) assert.ok(!s.includes(secret), secret);
  assert.equal(v.competitors.length, 5); assert.equal(v.tried.length, 1); assert.equal(v.rounds, undefined); assert.equal(v.raise.rounds.stage, 'Series A'); assert.equal(v.raise.rounds.ask, 2000000);
  assert.equal(v.result.topline, 143); assert.equal(v.result.fit, 49); assert.equal(v.result.red, 2);
  assert.equal(v.facts.ask, 2000000); assert.equal(v.facts.ask_in_deck, true);
  assert.equal(buildView(ID, REPORT({ company: { name: 'X' } }), null).facts.ask_in_deck, false);
  // a later round is marked next to the stage; a seed deck has no note
  assert.equal(buildView(ID, REPORT({ company: { name: 'X', stage: 'Series A', stage_note: 'later-stage rules to come' } }), null).facts.stage_note, 'later-stage rules to come');
  assert.equal(buildView(ID, REPORT(), null).facts.stage_note, null);
  assert.equal(v.peers, undefined); assert.equal(v.raise.peers.uni, 40); assert.equal(buildView(ID, REPORT(), { peers: { known: 3 } }).raise.peers, null);   // under 5 founders known: no block
});

test('who tried this before: only a company with one of the three statuses AND a source link, never one without both', () => {
  const t = (o) => ({ name: 'X', happened: 'Something.', years: '2010', ...o });
  const got = (list) => buildView(ID, REPORT({ research: { tried: list } }), NUMS).tried.map((x) => x.name);
  assert.deepEqual(got([t({ name: 'A', status: 'Acquired', src: 'https://s.example/a' }), t({ name: 'B', status: 'Shut down' }), t({ name: 'C', src: 'https://s.example/c' }),
    t({ name: 'D', status: 'Changed direction', src: 'javascript:alert(1)' }), t({ name: 'E', status: 'Closed, kind of', src: 'https://s.example/e' }), t({ name: 'F', status: 'Shut down', src: 'https://s.example/f' })]), ['A', 'F']);
  assert.equal(got(Array.from({ length: 6 }, (_, i) => t({ name: 'N' + i, status: 'Acquired', src: 'https://s.example/' + i }))).length, 3);   // still at most three
  assert.ok(html(buildView(ID, REPORT({ research: { tried: [t({ status: 'Shut down' })] } }), NUMS)).includes(W.tried_none));
});

test('the deck: every slide in order, whole-deck items first, "not in the deck" last', () => {
  const d = deckOf(REPORT({ reds: [{ what: 'a', where: 'Slides 2-3' }, { what: 'b', where: 'Not in the deck' }, { what: 'c', where: 'Slide 2' }] }));
  assert.deepEqual(d.tiles.map((t) => t.key), ['whole', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 'missing']);
  assert.equal(d.tiles.find((t) => t.key === 's2').red.length, 1);
});

// ---- the endpoint -------------------------------------------------------------------------------------------------------------
async function call(o = {}) {
  const { env = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', REPORT_ONE: '1' }, row = { id: ID, status: 'done', result: REPORT() }, paid = true, user = { id: 'u1', email: 'a@invented.test' }, body = { id: ID }, token = 'tok', saveFails = false, mi = null, firmSave = 'ok' } = o;
  const seen = [], saves = [], firmSaves = [], orig = globalThis.fetch;
  globalThis.fetch = async (url, opt = {}) => {
    const u = String(url); seen.push(u.replace('https://db.example', ''));
    const ok = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/auth/v1/user')) return user ? ok(user) : new Response('{}', { status: 401 });
    if (u.includes('/rest/v1/ready_reports')) return ok(row ? [row] : []);
    if (u.includes('/rpc/report_paid')) return ok(paid);
    if (u.includes('/rpc/report_view_numbers')) return ok(NUMS);
    if (u.includes('/rpc/mi_list')) return ok(mi);
    if (u.includes('/rpc/mi_lines')) return ok(LINES);
    if (u.includes('/rpc/report_firms_save')) {
      firmSaves.push(JSON.parse(opt.body).p_firms);
      if (firmSave === 'missing') return new Response('{}', { status: 404 });
      return ok(firmSave === 'kept' ? { rows: [{ slug: 'f9', name: 'Fund 9' }], avatars: [], fit: 3 } : JSON.parse(opt.body).p_firms);
    }
    if (u.includes('/rpc/report_phrase_save')) { saves.push(JSON.parse(opt.body).p_pick); return saveFails ? new Response('{}', { status: 404 }) : ok(row && row.result.job.phrase || JSON.parse(opt.body).p_pick); }
    return new Response('{}', { status: 404 });
  };
  try {
    const res = await onRequestPost({ env, request: new Request('https://x.example/api/report-view', { method: 'POST', headers: { authorization: token ? 'Bearer ' + token : '' }, body: JSON.stringify(body) }) });
    return { status: res.status, body: await res.json(), seen, saves, firmSaves };
  } finally { globalThis.fetch = orig; }
}

test('the endpoint: the switch off is a 404 that touches nothing', async () => {
  for (const v of ['0', 'off']) { const r = await call({ env: { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', REPORT_ONE: v } }); assert.equal(r.status, 404); assert.deepEqual(r.seen, []); }
});
test('the endpoint: a list of e-mails lets only those in', async () => {
  const env = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', REPORT_ONE: 'a@invented.test' };
  assert.equal((await call({ env })).status, 200); assert.equal((await call({ env, user: { id: 'u2', email: 'z@invented.test' } })).status, 404);
});
test('the endpoint: no token, a bad id, a signed-out visitor', async () => {
  assert.equal((await call({ token: '' })).status, 400); assert.equal((await call({ body: { id: 'nope' } })).status, 400); assert.equal((await call({ user: null })).status, 401);
});
test('the endpoint: a report that is not paid as full, or not finished, or not new-flow, sends nothing of itself', async () => {
  for (const o of [{ paid: false }, { row: null }, { row: { id: ID, status: 'working', result: REPORT() } }, { row: { id: ID, status: 'done', result: REPORT({ job: undefined }) } }]) {
    const r = await call(o); assert.equal(r.status, 404); assert.deepEqual(r.body, { error: 'not_found' });
  }
});
test('the endpoint: the phrase is chosen once and saved; a saved one is kept; if it cannot be saved the same phrase still comes every time', async () => {
  const a = await call(); assert.equal(a.saves.length, 1); assert.equal(a.saves[0].k, '6'); assert.ok(a.body.view.result.phrase.text);
  const saved = { k: '6', p: 2, q: 0 };   // phrase 6c now has a picture, so a saved pick includes it
  const b = await call({ row: { id: ID, status: 'done', result: REPORT({ job: { kind: 'full', phrase: saved } }) } });
  assert.equal(b.saves.length, 0); assert.equal(b.body.view.result.phrase.text, PHRASES['6'][2]);              // the saved pick shows, nothing is saved again
  const stale = await call({ row: { id: ID, status: 'done', result: REPORT({ job: { kind: 'full', phrase: { k: '6', p: 9, q: null } } }) } });
  assert.equal(stale.saves.length, 1);                                                                           // a pick that no longer fits is chosen again
  const x = await call({ saveFails: true }), y = await call({ saveFails: true });
  assert.equal(x.body.view.result.phrase.text, y.body.view.result.phrase.text);
  const exact = await call({ row: { id: ID, status: 'done', result: REPORT({ scores: { deck: 6.9 } }) } });
  assert.equal(exact.body.view.result.phrase.text, '66, 67, 68, 69 :)');
  assert.equal((await call({ row: { id: ID, status: 'done', result: REPORT({ scores: {} }) } })).saves.length, 0);   // no score, no phrase to save
});
test('the endpoint: the five firms are saved the first time; a saved list is kept; the first one saved wins; no save, no harm', async () => {
  const a = await call({ mi: LIST });
  assert.equal(a.firmSaves.length, 1); assert.deepEqual(a.firmSaves[0].rows.map((f) => f.slug), ['f1', 'f2', 'f3', 'f4', 'f5']); assert.equal(a.firmSaves[0].fit, 7);
  assert.deepEqual(a.body.view.raise.firms.rows.map((f) => f.slug), ['f1', 'f2', 'f3', 'f4', 'f5']); assert.equal(a.body.view.result.fit, 7);
  const kept = { rows: [{ slug: 'f7', name: 'Fund 7' }, { slug: 'f1', name: 'Fund 1' }], avatars: ['Fund 2'], fit: 12 };
  const b = await call({ mi: LIST, row: { id: ID, status: 'done', result: REPORT({ job: { kind: 'full', firms: kept } }) } });
  assert.equal(b.firmSaves.length, 0); assert.deepEqual(b.body.view.raise.firms.rows.map((f) => f.slug), ['f7', 'f1']); assert.equal(b.body.view.result.fit, 12);
  const c = await call({ mi: LIST, firmSave: 'kept' });                                                  // another tab saved first: its list shows
  assert.deepEqual(c.body.view.raise.firms.rows.map((f) => f.slug), ['f9']); assert.equal(c.body.view.raise.firms.fit, 3);
  const d = await call({ mi: LIST, firmSave: 'missing' });                                               // the save is not installed: this opening's five
  assert.deepEqual(d.body.view.raise.firms.rows.map((f) => f.slug), ['f1', 'f2', 'f3', 'f4', 'f5']);
  const e = await call();                                                                                // no list (not paid research): nothing saved, the old count
  assert.equal(e.firmSaves.length, 0); assert.equal(e.body.view.result.fit, 49);
});

test('the endpoint: a paid report gets the view, read-only (only reads, one write-free path)', async () => {
  const r = await call(); assert.equal(r.status, 200); assert.equal(r.body.view.id, ID); assert.equal(r.body.view.result.fit, 49);
  assert.ok(r.seen.every((u) => !/charge|claim|progress|picks_log/.test(u)));
});

// ---- the page's blocks ---------------------------------------------------------------------------------------------------------
const VIEW = buildView(ID, REPORT(), NUMS, null, FIRMS);
const html = (v = VIEW, x = {}) => R.render(v, WORDS, null, x);

test('the page: the six headers are the fixed words, in the plan order, and the blocks come in the plan order', () => {
  const h = html(), at = (s) => h.indexOf(s);
  const six = ["What's exceptional about you", 'Your raise', 'Your deck', 'Competitors', 'Who tried this before', 'Your feedback'];
  six.forEach((s) => assert.ok(at(RN.esc(s)) > 0, s));
  const order = ['class="rn-result', 'id="exceptional"', 'class="rn-facts"', 'id="raise"', 'id="deck"', 'id="competitors"', 'id="tried"', 'id="feedback"'].map(at);
  assert.deepEqual([...order].sort((a, b) => a - b), order); assert.ok(order.every((n) => n > 0));
});
test('the page: a missing picture shows the placeholder square, never a broken image; a missing phrase shows the plain sentence', () => {
  const v = (ph) => ({ ...VIEW, result: { ...VIEW.result, phrase: ph } });
  const none = R.render(v(null), WORDS, null, {}); assert.ok(none.includes('rn-rhold') && !none.includes('<img class="rn-rpic"') && none.includes('6.4'));
  const alone = R.render(v({ text: 'Nearly there', pic: null }), WORDS, null, {}); assert.ok(alone.includes('Nearly there') && alone.includes('rn-rhold') && !alone.includes('<img class="rn-rpic"'));
  const both = R.render(v({ text: 'Nearly there', pic: '/assets/scores/6a-1.gif' }), WORDS, null, {}); assert.ok(both.includes('<img class="rn-rpic" src="/assets/scores/6a-1.gif"') && !both.includes('rn-rhold'));
});
test('the page: top line, investors fit and the see-all button use the numbers given, never the count of all firms', () => {
  const h = html();
  assert.ok(h.includes('<b>143</b>')); assert.ok(h.includes('See all 7 firms')); assert.ok(h.includes('href="/investors/?report=' + ID + '"'));
  assert.equal((h.match(/class="rm-row" role="row" data-slug=/g) || []).length, 5);                   // five firms, the live row
  const none = html(buildView(ID, REPORT(), null, null, { list: { firms: [mfirm(1)] }, lines: null })); assert.ok(none.includes('See all 1 firms') || none.includes('See all 1'));
  const nolist = html(buildView(ID, REPORT(), NUMS)); assert.ok(!nolist.includes('See all') && !nolist.includes('rm-table'));   // no list: no table and no invented number
});
test('the page: facts always show four cards; no ask shows the ask in red with its words', () => {
  const h = html(buildView(ID, REPORT({ company: { name: 'X' }, read: undefined }), NUMS));
  assert.equal((h.match(/class="rn-fact"/g) || []).length, 4); assert.ok(h.includes('rn-redv')); assert.ok(h.includes(W.ask_missing));
});
test('the page: one found shows one; none found leaves the block out (rule 0.2)', () => {
  assert.equal((html(buildView(ID, REPORT({ special: [card(1)] }), NUMS)).match(/class="rn-card rn-exc"/g) || []).length, 1);   // one found shows one
  const empty = html(buildView(ID, REPORT({ special: [] }), NUMS)); assert.ok(!empty.includes('id="exceptional"') && !empty.includes(W.exceptional_none));
  assert.equal((html().match(/class="rn-card rn-exc"/g) || []).length, 4);
});
test('the deck: the buttons move the comments, not the tiles; one long line in slide order; a tile jumps to its slide', () => {
  const rep = REPORT({ reds: [1, 2, 3, 4, 5].map((i) => ({ what: 'Red ' + i, where: 'Slide 2' })), yellows: [{ what: 'Amber 3', where: 'Slide 4' }], good: [{ what: 'Good 6', where: 'Slide 6' }] });
  const v = buildView(ID, rep, NUMS), tiles = v.deck.tiles;
  const line = R.lineOf(tiles);
  assert.deepEqual(line.map((e) => (e.empty ? '-' : e.it.what)).slice(0, 8), ['-', 'Red 1', 'Red 2', 'Red 3', 'Red 4', 'Red 5', '-', 'Amber 3']);   // slide 1 has its empty line, then slide 2's five, in slide order
  assert.ok(line.every((e, i) => i === 0 || e.tile >= line[i - 1].tile));
  const panel = (st) => { const h = R.render(v, WORDS, null, { deck: st }), p = h.slice(h.indexOf('id="rn-panel"'));
    let slide = ''; const items = []; for (const m of p.matchAll(/<h3>(.*?)<\/h3>|<div class="rn-dc" data-e>(.*?)<\/div><\/div>|<div class="rn-dc" data-e>(.*?)<\/div>(?=<\/div>)/g)) { if (m[1] != null) slide = m[1]; else items.push('|' + slide + '|' + String(m[2] || m[3]).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')); }
    return { h, items }; };
  const first = panel({ off: 0 }), second = panel({ off: R.BATCH });
  assert.equal(first.items.length, line.length); assert.equal(second.items.length, line.length - R.BATCH);   // the line is drawn from the first comment in view to its end; the window cuts it
  assert.ok(first.h.includes('id="rn-prev" disabled') && !first.h.includes('id="rn-next" disabled'));
  assert.ok(first.items[1].includes('Red 1') && second.items[0].includes('Red 3'));                       // Next moved the comments on by one batch
  const allTiles = (h) => (h.match(/data-tile="(\d+)"/g) || []).length; assert.equal(allTiles(first.h), tiles.length); assert.equal(allTiles(second.h), tiles.length);   // the tiles never change
  assert.ok(second.h.indexOf('id="rn-prev"') < second.h.indexOf('id="rn-next"'));
  const jump = panel({ off: R.firstOf(line, tiles.findIndex((t) => t.key === 's4')) });
  assert.ok(jump.items[0].includes('Slide 4') && jump.items[0].includes('Amber 3'));                      // pressing tile 4 puts slide 4's comments first
  const end = panel({ off: line.length - 1 }); assert.ok(end.h.includes('id="rn-next" disabled'));
  assert.ok(R.firstOf(line, tiles.findIndex((t) => t.key === 's7')) > R.firstOf(line, tiles.findIndex((t) => t.key === 's6')));   // a slide with nothing to fix still has a place to jump to
});
test('links that leave the site say so; links inside carry no mark', () => {
  const out = RN.link('https://other.example/a', 'Source', W), inside = RN.link('/investors/', 'Investors', W);
  assert.ok(out.includes('rn-out') && out.includes('noopener') && out.includes(RN.esc(W.external))); assert.ok(!inside.includes('rn-out') && !inside.includes('_blank'));
  assert.ok(!html().match(/<a href="\/[^"]*"[^>]*class="[^"]*rn-out/));
});
test('one header, one footer: the same text every time, the same on every page, and the page draws neither itself', () => {
  assert.equal(RN.header(W, { signed: false }), RN.header(W, { signed: false })); assert.equal(RN.footer(W), RN.footer(W));
  assert.ok(!html().includes('<header') && !html().includes('<footer'));              // the page body holds neither: they come from the shared parts only
  assert.ok(RN.header(W, { signed: false }).includes('/?signin=1') && RN.header(W, { signed: true }).includes('/account/'));
  const src = fs.readFileSync(new URL('../../../js/rn-report.js', import.meta.url), 'utf8'); assert.ok(!/class="rn-head"|class="rn-foot"/.test(src));
});
test('no emoji and no stray arrows in anything the page draws', () => {
  // The firms table is the live My investors row: its flags and signal icons are the live ones, and its Source and "+N more" carry the mark.
  // Everything else the page draws has no emoji and no arrow but the deck buttons' own up and down chips.
  const h = (html(VIEW, { logos: new Set() }) + RN.header(W, { signed: true }) + RN.footer(W)).replace(/<div class="rm-wrap".*?<div class="rn-seeall">/s, '<div class="rn-seeall">').replace(/class="rn-chipc" aria-hidden="true">[↑↓]/g, '');
  assert.ok(!/\p{Extended_Pictographic}/u.test(h.replace(/©/g, '')), 'emoji'); assert.ok(!/[↗→←↑↓]/.test(h));
});
test('Copy for AI and the PDF are built from the view only', () => {
  const t = R.aiText(VIEW, WORDS); assert.ok(t.includes('Exceptional thing 1') && t.includes('Fund 1') && t.includes('Comp 0'));
  assert.ok(!t.includes('THE DECK RECORD') && !t.includes('Fund 9'));
  const d = R.pdfDoc(VIEW, WORDS); assert.equal(d.pageSize, 'LETTER'); assert.ok(d.content.length > 10);
});
test('the words file: the six fixed headers, a todo list, and every key the page reads exists', () => {
  assert.deepEqual(Object.keys(WORDS.fixed), ['exceptional', 'raise', 'deck', 'competitors', 'tried', 'feedback']);
  assert.equal(WORDS.fixed.exceptional, "What's exceptional about you"); assert.equal(WORDS.fixed.tried, 'Who tried this before');
  const used = new Set(); for (const f of ['rn-report.js', 'rn-parts.js', 'rn-page.js']) for (const m of fs.readFileSync(new URL('../../../js/' + f, import.meta.url), 'utf8').matchAll(/\b(?:W|Ww|words)\.([a-z_]+)\b/g)) used.add(m[1]);
  const missing = [...used].filter((k) => !(k in W) && !['fixed', 'words', 'source', 'external', 'json'].includes(k)); assert.deepEqual(missing, []);
});

test('news, strong points and founders are read in the shape the research really writes (first real report, 3 Dec)', async () => {
  const { buildView } = await import('./view.js');
  const research = { stage: 'Seed', competitors: [{ name: 'Comp', what: 'Does a thing.', raised: { text: '$25M total, May 2026' },
      strong: [{ src: 'https://a.io/1', what: 'Reported 150 customers.' }], facts: [{ k: 'study', n: 'Founders studied at', v: 'MIT' }],
      news: [{ src: 'https://news.io/x', what: '2026: launched a new product.' }], backers: { list: [{ name: 'Fund A' }] } }],
    tried: [{ name: 'OldCo', years: '2014 to 2021', status: 'Acquired', happened: 'It was bought.', src: 'https://news.io/old', founders: ['Ann Lee', { name: 'Bo Chen', url: 'https://www.linkedin.com/in/bochen' }] }] };
  const v = buildView('11111111-1111-4111-8111-111111111111', { company: {}, scores: { deck: 5 }, research }, {}, null, null);
  assert.deepEqual(v.competitors[0].news, [{ text: '2026: launched a new product.', src: 'https://news.io/x' }]);
  assert.deepEqual(v.competitors[0].has, ['$25M total, May 2026', 'Reported 150 customers.', 'MIT']);
  assert.deepEqual(v.tried[0].founders, [
    { name: 'Ann Lee', url: 'https://www.linkedin.com/search/results/all/?keywords=Ann%20Lee%20OldCo' },   // a search for the name, never a guessed profile
    { name: 'Bo Chen', url: 'https://www.linkedin.com/in/bochen' }]);
});

test('the strongest thing (lead) is shown, first: a sold company in `lead` and one special thing make two cards (first real report, 3 Dec)', () => {
  const r = { lead: { text: 'The founder built a company and sold it (announced January 2023).', where: 'Slide 9' },
    special: [{ kind: 'Timing', what: 'Patent application filed before the wave', why: 'Few can show a dated filing.', where: 'Slide 9' }] };
  const e = exceptionalOf(r);
  assert.equal(e.cards.length, 2);
  assert.equal(e.cards[0].lead, true); assert.match(e.cards[0].what, /sold it/); assert.equal(e.cards[1].kind, 'Timing');
  // three found shows two, and the lead and an earlier company are never the ones dropped
  const three = exceptionalOf({ lead: r.lead, special: [{ kind: 'Timing', what: 'T' }, { kind: 'Earlier company', what: 'Built and sold X' }] }).cards;
  assert.deepEqual(three.map((c) => c.what), ['The founder built a company and sold it (announced January 2023).', 'Built and sold X']);
  // lead plus three special: four cards
  assert.equal(exceptionalOf({ lead: r.lead, special: [{ kind: 'A', what: 'a' }, { kind: 'B', what: 'b' }, { kind: 'C', what: 'c' }] }).cards.length, 4);
  assert.equal(exceptionalOf({ special: [] }).cards.length, 0);
});

test('what the research found about a founder goes under the card that names the company, or gets its own card', () => {
  const lead = { text: 'The founder built OldCo and sold it to BigCo (announced January 2023).', where: 'Slide 9' };
  const found = [{ founder: 'Ann Lee', company: 'OldCo', outcome: 'Acquired', what: 'BigCo acquired OldCo in 2023 for $100M.', amount: '$100M', src: 'https://news.io/oldco' },
    { founder: 'Ann Lee', company: 'FirstCo', outcome: 'Shut down', what: 'FirstCo closed in 2015.', amount: '', src: 'https://news.io/firstco' },
    { founder: 'Ann Lee', company: 'NoSource', outcome: 'Acquired', what: 'x', amount: '', src: '' }];
  const e = exceptionalOf({ lead, special: [], research: { founders_before: found } }).cards;
  assert.equal(e.length, 2);
  assert.deepEqual(e[0].more, { text: 'BigCo acquired OldCo in 2023 for $100M.', amount: '$100M', src: 'https://news.io/oldco' });
  assert.equal(e[1].kind, 'Earlier company'); assert.equal(e[1].what, 'Ann Lee built FirstCo'); assert.equal(e[1].more.amount, null);
});

// ---- the ask chart: ring dots and a line of quarterly averages (founder, 3 Dec) ---------------------------------------------------------
const ROUNDS = (() => {   // nine quarters like the first real report: 453 Seed rounds, averages from $4.3M to $21.5M
  const q = [['2024-10-01', 9, 4261111], ['2025-01-01', 56, 6855000], ['2025-04-01', 53, 7678868], ['2025-07-01', 63, 8245238], ['2025-10-01', 62, 17374032],
    ['2026-01-01', 56, 21500893], ['2026-04-01', 60, 11533333], ['2026-07-01', 52, 13289423], ['2026-10-01', 42, 11059286]];
  const points = []; for (let d = Date.UTC(2024, 11, 4), i = 0; d <= Date.UTC(2026, 11, 2); d += 4 * 864e5, i++) points.push([new Date(d).toISOString().slice(0, 10), [64e4, 3e6, 8e6, 48e7][i % 4]]);
  return { n: points.length, points, quarters: q, months: 24, ask: 1e7, stage: 'Seed', sector: 'AI agents' };
})();
test('the view passes the quarterly averages through and holds up to 1000 round points', () => {
  const pts = Array.from({ length: 1200 }, (_, i) => ['2026-01-01', 1e6 + i]);
  const v = buildView(ID, REPORT(), { ...NUMS, rounds: { ...NUMS.rounds, points: pts, quarters: [['2026-01-01', 1200, 1e6], ['bad', 1, 2], ['2026-04-01', null, 5]] } }, null, FIRMS);
  assert.equal(v.raise.rounds.points.length, 1000); assert.deepEqual(v.raise.rounds.quarters, [['2026-01-01', 1200, 1e6]]);
});
test('the ask chart: every round is a dot, one line of quarterly averages, and only the highest, lowest and latest quarter carry an amount', () => {
  const h = R.askChart(ROUNDS, W);
  assert.equal((h.match(/stroke="#C9D2CF"/g) || []).length, ROUNDS.points.length);             // all rounds drawn, the $480M ones too
  assert.ok(h.includes('$1B') && h.includes('$100K'));                                          // a 10x scale, so nothing is left off
  const amounts = [...h.matchAll(/class="rn-cq" style="[^"]*fill:(#[0-9A-F]{6})[^"]*">([^<]+)</g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(amounts.sort(), [['#0A6B43', '$21.5M'], ['#10201C', '$11.1M'], ['#B5382A', '$4.3M']].sort());
  for (const q of ['Q4’24', 'Q1’26', 'Q4’26']) assert.ok(h.includes('>' + q + '<'), q);
  assert.ok(!/class="rn-ca"|rn-cbr|not drawn/.test(h));                                                 // no ask band, nothing "not drawn"
  assert.ok(h.includes(`${ROUNDS.n} Seed rounds in AI agents in the last 24 months.`));
});
test('the ask chart: a quarter with one round counts, one with under 25 days in the window is not a point; the latest that is also the highest is marked once', () => {
  const q = R.askQuarters({ ...ROUNDS, quarters: [['2024-10-01', 9, 5e6], ['2025-01-01', 4, 9e7], ['2025-04-01', 30, 6e6], ['2026-10-01', 30, 9e6]] });
  assert.deepEqual(q.map((x) => x.label), ['Q4’24', 'Q1’25', 'Q2’25', 'Q4’26']);
  const late = R.askQuarters({ ...ROUNDS, points: ROUNDS.points.filter((p) => p[0] >= '2024-12-20') });
  assert.equal(late[0].label, 'Q1’25');                                                          // 12 days of Q4'24 left: dropped
  const h = R.askChart({ ...ROUNDS, quarters: [['2025-01-01', 30, 5e6], ['2025-04-01', 30, 6e6], ['2026-10-01', 30, 9e6]] }, W);
  assert.equal((h.match(/class="rn-cq"/g) || []).length, 2); assert.ok(h.includes('fill:#0A6B43') && h.includes('fill:#B5382A') && !h.includes('fill:#10201C;'));
  assert.ok(!R.askChart({ ...ROUNDS, quarters: [] }, W).includes('rn-cq'));                      // no quarters (an older database answer): the dots alone
});
test('the header\'s own classes never hide a label of the report (3 Dec: a shared class name hid Stage, Country, Sectors, Ask)', () => {
  const css = fs.readFileSync(new URL('../../../rn.css', import.meta.url), 'utf8');
  const hidden = [...css.matchAll(/([^{}]+)\{[^}]*display:none[^}]*\}/g)].flatMap((m) => m[1].split(',')).map((x) => x.trim());
  for (const cls of ['.rn-lab', '.rn-fact', '.rn-lab-b']) assert.ok(!hidden.includes(cls), cls + ' is hidden by a bare rule');
  const head = RN.header(W, { signed: true }); assert.ok(!/class="rn-lab"/.test(head) && head.includes('class="rn-mlab"'));
  assert.ok(html().includes('<span class="rn-lab">'));   // the facts strip draws its labels
});

// ---- founder's comments on the first real report, 3 Dec (afternoon) ----------------------------------------------------------------------
import { backerNames, founderHas, BACKERS_MAX } from './view.js';
import { TRIED_NOTE } from './job.js';
const withBackers = () => { const r = REPORT();
  r.research.competitors[0].backers = { ours: false, list: [{ name: 'Sequoia Capital' }, { name: 'Benchmark' }, { name: 'Nobody Real Fund' }, { name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }] };
  r.research.competitors[1].backers = { ours: true, list: [{ name: 'Fund 1', slug: 'f1' }] };
  r.research.tried[0].backers = ['Index Ventures', 'Unknown Angels', 'Index Ventures'];
  return r; };
test('investors of competitors and of those who tried: at most 5, a firm we hold opens its page in a new window, the rest stay plain', () => {
  const r = withBackers(), slugs = { 'sequoia capital': 'sequoia', benchmark: 'benchmark', 'index ventures': 'index-ventures', a: 'BAD SLUG' };
  assert.equal(BACKERS_MAX, 5);
  assert.deepEqual(backerNames(r).sort(), ['A', 'B', 'Backer', 'Benchmark', 'Index Ventures', 'Nobody Real Fund', 'Sequoia Capital', 'Unknown Angels'].sort());   // only names with no page yet, 5 per company
  const v = buildView(ID, r, NUMS, null, FIRMS, slugs);
  assert.deepEqual(v.competitors[0].backers.list, [{ name: 'Sequoia Capital', slug: 'sequoia' }, { name: 'Benchmark', slug: 'benchmark' }, { name: 'Nobody Real Fund', slug: null }, { name: 'A', slug: null }, { name: 'B', slug: null }]);
  assert.deepEqual(v.competitors[1].backers.list, [{ name: 'Fund 1', slug: 'f1' }]);
  assert.deepEqual(v.tried[0].backers, [{ name: 'Index Ventures', slug: 'index-ventures' }, { name: 'Unknown Angels', slug: null }]);   // a repeated name is shown once
  assert.deepEqual(buildView(ID, REPORT(), NUMS, null, FIRMS).tried[0].backers, []);                                                        // none known: blank
  const h = html(v);
  assert.ok(h.includes('<a href="/vc/sequoia/" target="_blank" rel="noopener">Sequoia Capital</a>') && h.includes('<a href="/vc/index-ventures/" target="_blank" rel="noopener">Index Ventures</a>'));
  assert.ok(h.includes('Nobody Real Fund') && !h.includes('/vc/BAD') && !/href="\/vc\/[^"]*"[^>]*>Nobody/.test(h));
  const plain = html(buildView(ID, REPORT(), NUMS, null, FIRMS)); const row = plain.split('OldCo')[1].split('</div></div></div>')[0];
  assert.ok(!row.includes('rn-inv'));                                                                                                        // the tried row draws no investors when we know none
  assert.ok(/"backers"/.test(TRIED_NOTE) && /up to 5/.test(TRIED_NOTE) && /Never guess/.test(TRIED_NOTE));
});
test('a green check on a "founders who raised" card only when this deck\'s founders have that thing', () => {
  assert.deepEqual(founderHas(REPORT({ special: [] })), { uni: null, co: null, built: null });
  assert.deepEqual(founderHas(REPORT({ special: [{ kind: 'University', what: 'x' }, { kind: 'Past employer', what: 'y' }] })), { uni: true, co: true, built: null });
  assert.deepEqual(founderHas(REPORT({ special: [], lead: { text: 'Built and sold X', kind: 'Earlier company' } })), { uni: null, co: null, built: true });
  const found = REPORT({ special: [] }); found.research.founders_before = [{ founder: 'A', company: 'X', outcome: 'Acquired', what: 'Sold.', src: 'https://n.example/x' }];
  assert.equal(founderHas(found).built, true);
  const peers = { rounds: 36, months: 24, known: 30, uni: 12, co: 9, built: 6, unis: [], cos: [] };
  const v = buildView(ID, REPORT({ special: [{ kind: 'University', what: 'x', why: 'y', where: 'Slide 1' }] }), { ...NUMS, peers }, null, FIRMS);
  assert.deepEqual(v.raise.peers.mine, { uni: true, co: null, built: null });
  const h = html(v); assert.equal((h.match(/class="rn-has"/g) || []).length, 1); assert.equal((h.match(/rn-peer rn-mine/g) || []).length, 1);
  assert.ok(h.includes(`aria-label="${W.peer_yours}"`) && !h.includes('>' + W.peer_yours + '<'));   // an icon and a green edge, no words on the card (founder, 3 Dec)
  assert.equal((html(buildView(ID, REPORT({ special: [] }), { ...NUMS, peers }, null, FIRMS)).match(/class="rn-has"/g) || []).length, 0);   // not known: no check, never a cross
});
test('the reader is told to comment on the deck as a whole, and to name the kind of the strongest thing', () => {
  const rules = fs.readFileSync(new URL('../_ready/rules.js', import.meta.url), 'utf8');
  assert.ok(rules.includes('at least one flag or one strength must carry "where": "Whole deck"') && rules.includes('never invent a problem'));
  assert.ok(rules.includes('"lead_with":{"text":"","where":"Slide N","kind":""}'));
  const v = buildView(ID, REPORT({ good: [{ what: 'Reads as one story', where: 'Whole deck' }] }), NUMS, null, FIRMS);
  assert.equal(v.deck.tiles[0].key, 'whole'); assert.equal(v.deck.tiles[0].good.length, 1);   // "Whole deck" lands on the first tile
});

test('the five area scores and the summary: only when the report holds them, never more than three lines, a silent area is a dash not a zero', async () => {
  const { buildView } = await import('./view.js');
  const base = { company: { name: 'Acme', stage: 'Seed' }, reds: [], yellows: [], good: [], scores: { deck: 6.3 } };
  const old = buildView('id', base, null, null, null, null).result;
  assert.equal(old.areas, null); assert.equal(old.summary, null);
  const r = buildView('id', { ...base, scores: { deck: 6.3, areas: { team: 7.4, idea: 6, moat: 9, competition: null, traction: '4' } }, summary: 'x'.repeat(200), }, null, null, null, null).result;
  assert.deepEqual(r.areas.map((a) => [a.id, a.score, a.weight]), [['team', 7.4, 1.5], ['idea', 6, 1], ['moat', 9, 2], ['competition', null, 1], ['traction', 4, 2]]);   // a seed deck: the seed weights
  assert.ok(r.summary.length <= 160);
  const st = buildView('id', { ...base, scores: { deck: 6, areas: { team: 7 }, weights: { team: 1.5, traction: 2, moat: 99 } }, summary: ['One.', 'Two.'] }, null, null, null, null).result;
  assert.deepEqual(st.areas.map((a) => a.weight), [1.5, 1, 2, 1, 2]); assert.equal(st.summary, 'One. Two.');
  const pre = buildView('id', { ...base, company: { name: 'Acme', stage: 'Pre-seed', ask_usd: 10e6 }, scores: { deck: 6, areas: { team: 7 } }, summary_parts: { case: 'traction', fix: 'Fix the revenue numbers that disagree' } }, { rounds: { n: 12, p50: 4e6 } }, null, null, null).result;
  assert.deepEqual(pre.areas.map((a) => a.weight), [2, 1, 1, 1, 1]);   // pre-seed: the team counts double
  assert.equal(pre.summary, 'Your numbers carry this raise. Your $10M ask is far above the usual $4M. Fix the revenue numbers that disagree.');   // put together on the page's side, the median from the database   // this deck's stage weights; a bad weight falls back
  assert.equal(buildView('id', { ...base, scores: { deck: 6, areas: { team: 'x', idea: 11 } } }, null, null, null, null).result.areas, null);   // nothing usable: no strip
});

test('a competitor site stored as a bare domain becomes an https address; junk is left out (founder, 4 Dec)', async () => {
  const { https } = await import('./view.js');
  assert.equal(https('vrbo.com'), 'https://vrbo.com');
  assert.equal(https(' www.homeaway.com/about '), 'https://www.homeaway.com/about');
  assert.equal(https('https://x.co/a'), 'https://x.co/a');
  for (const bad of ['', null, 'not a site', 'javascript:alert(1)', 'vrbo', '10.0.0.1', 'a b.com', 'ftp://x.com']) assert.equal(https(bad), null, String(bad));
});

// ---- 6 Dec: a "They have" line comes with the page it was read from (founder: every looked-up line is a link) ---------------------
test('competitors: each "They have" line keeps its own source, only https addresses, in step with the text', () => {
  const rep = REPORT({ research: { competitors: [{ name: 'Linked Co', src: 'https://t.example/round', what: 'x', raised: { text: '$250M round, 2008' },
    strong: [{ what: 'Bought for $3.9B', src: 'https://t.example/bought' }, { what: 'No page for this' }, { what: 'Bad page', src: 'javascript:alert(1)' }], news: [] }] } });
  const c = buildView(ID, rep, NUMS).competitors[0];
  assert.deepEqual(c.has, ['$250M round, 2008', 'Bought for $3.9B', 'No page for this', 'Bad page']);
  assert.deepEqual(c.hasSrc, ['https://t.example/round', 'https://t.example/bought', null, null]);
  assert.equal(c.hasSrc.length, c.has.length);
});


test('schooling and past jobs sit under each founder\'s name, each with its source (founder, 6 Dec 2026)', () => {
  const got = foundersOf({ research: { founder_facts: [
    { founder: 'Brian Chesky', kind: 'education', what: 'Rhode Island School of Design', src: 'https://risd.example/b' },
    { founder: 'Brian Chesky', kind: 'past_employer', what: 'Google', src: 'https://work.example/g' },
    { founder: 'Joe Gebbia', kind: 'education', name: 'RISD', what: 'Attended RISD', src: 'https://risd.example/j' },
    { founder: 'Someone', kind: 'top_university', what: 'Harvard', src: 'https://harvard.example/x' },   // scored kind, not the short line
    { founder: 'No source', kind: 'education', what: 'MIT', src: '' },
  ] } });
  assert.deepEqual(got.map((f) => f.name), ['Brian Chesky', 'Joe Gebbia']);
  assert.deepEqual(got[0].line.map((x) => x.text), ['Rhode Island School of Design', 'ex-Google']);
  assert.equal(got[0].line[0].src, 'https://risd.example/b');
  assert.equal(got[0].line[1].src, 'https://work.example/g');
  assert.deepEqual(got[1].line.map((x) => x.text), ['RISD']);
});

test('an advisor card is shown labeled Advisor and does not count as a founder win (founder, 6 Dec 2026)', () => {
  const e = exceptionalOf({ lead: { text: 'Advisor: Michael Seibel, YC', kind: 'Earlier company', where: 'Slide 4' }, special: [{ kind: 'University', what: 'The advisor studied at Stanford', why: '', where: 'Slide 4' }] });
  assert.ok(e.cards.length >= 1);
  assert.equal(e.cards[0].kind, 'Advisor');
  assert.ok(/^Advisor:/.test(e.cards[0].what));
  assert.equal(e.cards[0].advisor, true);
  assert.equal(e.cards[0].top_university, false);
  assert.deepEqual(founderHas({ special: [{ kind: 'University', what: 'Advisor: studied at Stanford' }], lead: { text: 'Advisor: Michael Seibel sold a company', kind: 'Earlier company' } }), { uni: null, co: null, built: null });
});
