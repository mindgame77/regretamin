import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { onRequestPost } from '../report-view.js';
import { buildView, exceptionalOf, isTopUniversity, raiseFirms, deckOf } from './view.js';
import { rangeOf } from './view_rules.js';

const require = createRequire(import.meta.url);
const RN = require('../../../js/rn-parts.js');
const R = require('../../../js/rn-report.js');   // finds RN through require
const WORDS = JSON.parse(fs.readFileSync(new URL('../../../rn-words.json', import.meta.url)));
const SCORES = JSON.parse(fs.readFileSync(new URL('../../../rn-scores.json', import.meta.url)));
const W = Object.assign({}, WORDS.words, { fixed: WORDS.fixed });

// Invented company, firms, competitors. Nothing here is a real startup, deck or investor.
const ID = '22222222-2222-2222-2222-222222222222';
const card = (n, kind = 'Team') => ({ what: `Exceptional thing ${n}`, kind, why: `Because ${n}`, where: `Slide ${n}` });
const firm = (n, tier = 'best') => ({ slug: `f${n}`, name: `Fund ${n}`, city: 'Austin', country: 'US', tier });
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
const NUMS = { topline: 143, fit: 49, stage: 'Seed', sector: 'Consumer', peers: { rounds: 36, months: 24, known: 30, uni: 12, co: 9, built: 6, unis: ['Alpha University'], cos: ['Beta Corp'] } };

test('score ranges: 0-1 ... 9-10, a boundary belongs to the higher range, 10 to 9-10, no score no range', () => {
  assert.equal(rangeOf(0), '0-1'); assert.equal(rangeOf(0.99), '0-1'); assert.equal(rangeOf(1), '1-2'); assert.equal(rangeOf(6.4), '6-7'); assert.equal(rangeOf(10), '9-10'); assert.equal(rangeOf(null), null);
});

test("what's exceptional: two or four, never three, never more than four; a top university is always shown", () => {
  const n = (k, o) => exceptionalOf({ special: Array.from({ length: k }, (_, i) => card(i + 1)) }, o);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map((k) => n(k).cards.length), [0, 1, 2, 2, 4, 4, 4]);
  assert.ok([0, 1, 2, 3, 4, 5, 9].every((k) => n(k).cards.length !== 3));
  assert.deepEqual([0, 1].map((k) => n(k).short), [true, true]); assert.equal(n(2).short, false);
  // three found with the third a top university: it is kept, the weakest of the others goes
  const three = { special: [card(1), card(2), card(3, 'University')] };
  const got = exceptionalOf(three).cards; assert.equal(got.length, 2); assert.ok(got.some((c) => c.what === 'Exceptional thing 3' && c.top_university)); assert.equal(got[0].what, 'Exceptional thing 3');
  // the list of universities works as well as the reading's own mark
  assert.ok(isTopUniversity({ what: 'Studied at Alpha University' }, ['alpha university'], false)); assert.ok(!isTopUniversity({ what: 'Studied at Alpha University', kind: 'Team' }, [], true));
  assert.ok(isTopUniversity({ what: 'x', kind: 'University' }, [], true)); assert.ok(!isTopUniversity({ what: 'x', kind: 'University' }, [], false));
});

test('your raise: five firms, the hidden groups never shown, and the count is the one given (gold plus green), not the list', () => {
  const r = raiseFirms(REPORT(), REPORT().research, 49);
  assert.equal(r.rows.length, 5); assert.deepEqual(r.rows.map((f) => f.slug), ['f1', 'f2', 'f3', 'f4', 'f5']); assert.equal(r.fit, 49);
  assert.equal(r.rows[0].want.have, '40 teams'); assert.equal(r.rows[0].more_wants, 1); assert.equal(r.rows[0].apply, 'https://f1.example/apply');
  assert.ok(!JSON.stringify(r).includes('Fund 8') && !JSON.stringify(r).includes('Fund 9'));          // long shots and the feedback group are not on the page
  assert.equal(raiseFirms(REPORT({ firms: [firm(1)] }), {}, null).fit, null);
});

test('the view holds only what the blocks show: no deck record, no draft, no slides, no heartbeat', () => {
  const v = buildView(ID, REPORT(), NUMS), s = JSON.stringify(v);
  for (const secret of ['THE DECK RECORD', 'SECRET DRAFT', '"record"', '"draft"', '"lines"', '"job"', 'heartbeat']) assert.ok(!s.includes(secret), secret);
  assert.equal(v.competitors.length, 5); assert.equal(v.tried.length, 2); assert.equal(v.tried[1].status, null);   // a status that is not one of the three is dropped
  assert.equal(v.result.topline, 143); assert.equal(v.result.fit, 49); assert.equal(v.result.red, 2); assert.equal(v.result.range, '6-7');
  assert.equal(v.facts.ask, 2000000); assert.equal(v.facts.ask_in_deck, true);
  assert.equal(buildView(ID, REPORT({ company: { name: 'X' } }), null).facts.ask_in_deck, false);
  assert.equal(v.peers, undefined); assert.equal(v.raise.peers.uni, 40); assert.equal(buildView(ID, REPORT(), { peers: { known: 3 } }).raise.peers, null);   // under 5 founders known: no block
});

test('the deck: every slide in order, whole-deck items first, "not in the deck" last', () => {
  const d = deckOf(REPORT({ reds: [{ what: 'a', where: 'Slides 2-3' }, { what: 'b', where: 'Not in the deck' }, { what: 'c', where: 'Slide 2' }] }));
  assert.deepEqual(d.tiles.map((t) => t.key), ['whole', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 'missing']);
  assert.equal(d.tiles.find((t) => t.key === 's2').red.length, 1);
});

// ---- the endpoint -------------------------------------------------------------------------------------------------------------
async function call(o = {}) {
  const { env = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', REPORT_ONE: '1' }, row = { id: ID, status: 'done', result: REPORT() }, paid = true, user = { id: 'u1', email: 'a@invented.test' }, body = { id: ID }, token = 'tok' } = o;
  const seen = [], orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url); seen.push(u.replace('https://db.example', ''));
    const ok = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/auth/v1/user')) return user ? ok(user) : new Response('{}', { status: 401 });
    if (u.includes('/rest/v1/ready_reports')) return ok(row ? [row] : []);
    if (u.includes('/rpc/report_paid')) return ok(paid);
    if (u.includes('/rpc/report_view_numbers')) return ok(NUMS);
    return new Response('{}', { status: 404 });
  };
  try {
    const res = await onRequestPost({ env, request: new Request('https://x.example/api/report-view', { method: 'POST', headers: { authorization: token ? 'Bearer ' + token : '' }, body: JSON.stringify(body) }) });
    return { status: res.status, body: await res.json(), seen };
  } finally { globalThis.fetch = orig; }
}

test('the endpoint: the switch off is a 404 that touches nothing', async () => {
  for (const v of ['', '0', 'off']) { const r = await call({ env: { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', REPORT_ONE: v } }); assert.equal(r.status, 404); assert.deepEqual(r.seen, []); }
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
test('the endpoint: a paid report gets the view, read-only (only reads, one write-free path)', async () => {
  const r = await call(); assert.equal(r.status, 200); assert.equal(r.body.view.id, ID); assert.equal(r.body.view.result.fit, 49);
  assert.ok(r.seen.every((u) => !/charge|claim|progress|picks_log/.test(u)));
});

// ---- the page's blocks ---------------------------------------------------------------------------------------------------------
const VIEW = buildView(ID, REPORT(), NUMS);
const html = (v = VIEW, x = {}) => R.render(v, WORDS, SCORES, x);

test('the page: the six headers are the fixed words, in the plan order, and the blocks come in the plan order', () => {
  const h = html(), at = (s) => h.indexOf(s);
  const six = ["What's exceptional about you", 'Your raise', 'Your deck', 'Competitors', 'Who tried this before', 'Your feedback'];
  six.forEach((s) => assert.ok(at(RN.esc(s)) > 0, s));
  const order = ['class="rn-result"', 'id="exceptional"', 'class="rn-facts"', 'id="raise"', 'id="deck"', 'id="competitors"', 'id="tried"', 'id="feedback"'].map(at);
  assert.deepEqual([...order].sort((a, b) => a - b), order); assert.ok(order.every((n) => n > 0));
});
test('the page: a missing picture shows the phrase alone; a phrase not written yet shows the plain sentence', () => {
  const none = html(); assert.ok(!none.includes('<img class="rn-rpic"')); assert.ok(none.includes('6.4'));
  const withPhrase = R.render(VIEW, WORDS, { ranges: { '6-7': { phrase: 'Nearly there' } } }, { scorePics: { '6-7': '/assets/scores/6-7.png' } });
  assert.ok(withPhrase.includes('Nearly there') && withPhrase.includes('<img class="rn-rpic" src="/assets/scores/6-7.png"'));
  assert.ok(R.render(VIEW, WORDS, { ranges: { '6-7': { phrase: 'Nearly there' } } }, {}).includes('Nearly there') && !R.render(VIEW, WORDS, { ranges: { '6-7': { phrase: 'Nearly there' } } }, {}).includes('rn-rpic'));
});
test('the page: top line, investors fit and the see-all button use the numbers given, never the count of all firms', () => {
  const h = html();
  assert.ok(h.includes('<b>143</b>')); assert.ok(h.includes('See all 49 firms')); assert.ok(h.includes('href="/investors/?report=' + ID + '"'));
  assert.equal((h.match(/class="rn-frow"/g) || []).length, 5);
  const none = html(buildView(ID, REPORT(), null)); assert.ok(!none.includes('See all')); assert.ok(none.includes(W.fit_all_none));   // no number: no invented one
});
test('the page: facts always show four cards; no ask shows the ask in red with its words', () => {
  const h = html(buildView(ID, REPORT({ company: { name: 'X' }, read: undefined }), NUMS));
  assert.equal((h.match(/class="rn-fact"/g) || []).length, 4); assert.ok(h.includes('rn-redv')); assert.ok(h.includes(W.ask_missing));
});
test("the page: one or no exceptional item shows the founder's words for it (placeholder for now)", () => {
  assert.ok(html(buildView(ID, REPORT({ special: [card(1)] }), NUMS)).includes(W.exceptional_one));
  assert.ok(html(buildView(ID, REPORT({ special: [] }), NUMS)).includes(W.exceptional_none));
  assert.equal((html().match(/class="rn-card rn-exc"/g) || []).length, 4);
});
test('the deck window: Previous first, Next second; Next forward by one window, Previous back by the same; a tile press is a slide', () => {
  const h = html(); assert.ok(h.indexOf('id="rn-prev"') < h.indexOf('id="rn-next"'));
  assert.ok(h.includes('id="rn-prev" disabled'));                                   // at the start there is nothing before
  const shown = (st) => (R.render(VIEW, WORDS, SCORES, { deck: st }).match(/data-tile="(\d+)"/g) || []).map((x) => Number(x.match(/\d+/)[0]));
  assert.deepEqual(shown({ sel: 0, start: 0 }), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(shown({ sel: 6, start: R.WIN }), [6, 7]);                         // 8 slides: the second window holds the rest
  assert.ok(R.render(VIEW, WORDS, SCORES, { deck: { sel: 6, start: R.WIN } }).includes('id="rn-next" disabled'));
});
test('links that leave the site say so; links inside carry no mark', () => {
  const out = RN.link('https://other.example/a', 'Source', W), inside = RN.link('/investors/', 'Investors', W);
  assert.ok(out.includes('rn-out') && out.includes('noopener') && out.includes(RN.esc(W.external))); assert.ok(!inside.includes('rn-out') && !inside.includes('_blank'));
  assert.ok(!html().match(/<a href="\/[^"]*"[^>]*class="[^"]*rn-out/));
});
test('one header, one footer: the same text every time, the same on every page, and the page draws neither itself', () => {
  assert.equal(RN.header(W, { signed: false }), RN.header(W, { signed: false })); assert.equal(RN.footer(W), RN.footer(W));
  assert.ok(!html().includes('<header') && !html().includes('<footer'));              // the page body holds neither: they come from the shared parts only
  assert.ok(RN.header(W, { signed: false }).includes('/login/') && RN.header(W, { signed: true }).includes('/account/'));
  const src = fs.readFileSync(new URL('../../../js/rn-report.js', import.meta.url), 'utf8'); assert.ok(!/class="rn-head"|class="rn-foot"/.test(src));
});
test('no emoji and no stray arrows in anything the page draws', () => {
  const h = html(VIEW, { logos: {} }) + RN.header(W, { signed: true }) + RN.footer(W);
  assert.ok(!/\p{Extended_Pictographic}/u.test(h.replace(/©/g, '')), 'emoji'); assert.ok(!/[↗→←↑↓]/.test(h.replace(/→ /g, '')));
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
  assert.deepEqual(Object.keys(SCORES.ranges), ['0-1', '1-2', '2-3', '3-4', '4-5', '5-6', '6-7', '7-8', '8-9', '9-10']);
});
