// The raise report page, redesign step 1 (claude/plans/report-redesign-build.md). Drawn from invented examples only.
// node --test tests/ready_report.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root), 'utf8');
const require = createRequire(import.meta.url);
const R = require(new URL('launch/js/ready-report.js', root).pathname);
const copy = JSON.parse(read('launch/copy.json')).ready_report;
const { DEMOS, demoHost } = await import(new URL('launch/functions/api/_ready/demo.js', root).href);
const demoApi = await import(new URL('launch/functions/api/ready-demo.js', root).href);
const draw = (name, o) => R.render(DEMOS[name].report, { copy, ...(o || {}) });
const text = (html) => html.replace(/<[^>]+>/g, ' ');

test('every example draws, and no placeholder key is left on the page', () => {
  for (const name of Object.keys(DEMOS)) {
    const html = draw(name);
    assert.match(html, /class="rr-page"/, name);
    assert.doesNotMatch(text(html), /\b(firms|deck|comp|tried|offer|menu|locked|closing|next|read)\.[a-z_]+\b/, name + ': a missing word');
    assert.doesNotMatch(html, /\{(n|stage|ask|names|date|lo|hi)\}/, name + ': an unfilled {value}');
    assert.doesNotMatch(html, /undefined|NaN|null/, name);
  }
});

test('before the research: locked parts show at most a count, and no locked name is in the page', () => {
  const html = draw('before-research');
  const locked = DEMOS['finished-below-8'].report;   // what the same report holds once the research is in
  const shown = new Set(DEMOS['before-research'].report.firms.map((f) => f.name));
  for (const f of locked.firms) if (!shown.has(f.name)) assert.ok(!html.includes(f.name), 'locked firm in page: ' + f.name);
  for (const c of locked.research.competitors) assert.ok(!html.includes(c.name), 'competitor in page: ' + c.name);
  for (const t of locked.research.tried) assert.ok(!html.includes(t.name), 'tried in page: ' + t.name);
  for (const s of locked.research.skip) assert.ok(!html.includes(s.name), 'skip in page: ' + s.name);
  assert.ok(html.includes('id="offer"') && html.includes('id="rd-buy"'), 'one offer block with the button');
  assert.equal((html.match(/id="offer"/g) || []).length, 1);
  assert.ok(html.includes('4 more firms that fit'), 'the count of locked firms');
  assert.ok(html.indexOf('id="offer"') < html.indexOf('id="comp"'), 'the offer sits above the locked competitors');
  assert.ok(html.includes('rr-ml'), 'locked menu items');
  assert.ok(html.includes('Unlock · 15 credits'));
});

test('after the research: no offer, no lock, everything there', () => {
  const html = draw('finished-8');
  assert.ok(!html.includes('id="offer"') && !html.includes('rr-lockc') && !html.includes('rr-ml'));
  for (const c of DEMOS['finished-8'].report.research.competitors) assert.ok(html.includes(c.name));
  assert.ok(html.includes('<table class="rr-sheet">') && html.includes('data-label="They have"'), 'a fixed-column table that stacks on a phone');
});

test('firm groups in order; a group shows only when it has firms', () => {
  const html = draw('finished-8');
  const order = ['Best match', 'Strong targets', 'Also a fit', 'Knows your sector, not buying now', 'Long shots', 'Holds a competitor'].map((h) => html.indexOf('>' + h + '<'));
  assert.ok(order.every((i) => i > 0), 'all six groups: ' + order);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(!html.includes('Who to aim at once this is fixed'));
  const low = draw('finished-below-8');
  assert.ok(low.includes('Who to aim at once this is fixed') && !low.includes('>Best match<') && !low.includes('Knows your sector, not buying now'));
});

test('Pitch: none below a deck score of 8, never on the last three groups', () => {
  assert.ok(!draw('finished-below-8').includes('>Pitch<'));
  assert.ok(!draw('before-research').includes('>Pitch<'));
  const html = draw('finished-8');
  const cards = html.split('<article class="rr-card rr-firm">').slice(1);
  const names = DEMOS['finished-8'].report.firms;
  cards.forEach((c, i) => {
    const pitch = c.includes('>Pitch<');
    if (['feedback', 'long', 'held'].includes(names[i].tier)) assert.ok(!pitch, names[i].name + ' should have no Pitch');
    else if (names[i].apply) assert.ok(pitch, names[i].name + ' should have Pitch');
  });
});

test('the "your country" line is not shown when both are in the US', () => {
  const html = draw('finished-8');
  const grain = html.split('<article').find((c) => c.includes('Grainbelt'));
  assert.ok(grain && !grain.includes('from your country') && !grain.includes('Based in your country'));
  const old = draw('old-format').split('<article').find((c) => c.includes('Grainbelt'));   // an old report, no country: the line shows
  assert.ok(old.includes('Backed 4 startups from your country'));
});

test('slide map: Whole deck first, Not in deck last, one-slide items on their slide', () => {
  const r = DEMOS['before-research'].report;
  const tiles = R.slideMap(r);
  assert.equal(tiles[0].key, 'whole');
  assert.equal(tiles[tiles.length - 1].key, 'missing');
  assert.equal(tiles.filter((t) => t.n).length, 12, 'company.slides');
  assert.deepEqual(R.placeOf('Slide 9'), { key: 's9', n: 9 });
  assert.equal(R.placeOf('Not in the deck').key, 'missing');
  for (const w of ['Slide 1, Slide 9', 'Slides 7, 8, 9', 'Slide…', '', null, 'Pitch']) assert.equal(R.placeOf(w).key, 'whole', String(w));
  const o = DEMOS['old-format'].report, old = R.slideMap(o);   // no slide count: up to the highest single slide named
  const top = Math.max(...[...o.reds, ...o.yellows, ...o.good].map((x) => R.placeOf(x.where).n || 0));
  assert.equal(old.filter((t) => t.n).length, top);
  const html = draw('before-research');
  assert.equal((html.match(/data-panel=/g) || []).length, tiles.length, 'one panel per tile (all printed, one shown)');
  assert.equal((html.match(/data-panel="[^"]+" role="region" aria-label="[^"]*">/g) || []).length, 1, 'one panel open');
});

test('old reports still open: what is there shows, the rest is left out cleanly', () => {
  for (const name of ['old-format', 'old-format-research']) {
    const html = draw(name);
    assert.ok(!html.includes('id="read"') || html.includes('Hayloft'));
    assert.ok(!html.includes('id="exceptional"') || html.includes('Lead with this'));
    assert.ok(html.includes('deals in the last 12 months'), name);
  }
  const before = draw('old-format');
  assert.equal((before.match(/<article class="rr-card rr-firm">/g) || []).length, 2, 'two firms before the research, as before');
  assert.ok(!before.includes('Tillwater'), 'the third firm is not drawn');
  assert.ok(!before.includes('Also a fit') && !before.includes('rr-gh'), 'old reports have no firm groups: no heading');
});

test('the closing note and the feedback box are there, with labels', () => {
  const html = draw('finished-8');
  assert.ok(html.includes('<label for="rd-fbt"') && html.includes('id="rd-fbgo"'));
  assert.ok(/aria-label="Scroll the slides left"|aria-label="[^"]+" data-scroll|data-scroll="-1" aria-label="/.test(html), 'icon buttons have labels');
  for (const m of html.matchAll(/<button[^>]*class="[^"]*rr-btni[^"]*"[^>]*>/g)) assert.match(m[0], /aria-label="[^"]+"/);
});

test('demo addresses work on *.pages.dev only, never on regretamin.com', async () => {
  assert.equal(demoHost('regretamin.com'), false);
  assert.equal(demoHost('www.regretamin.com'), false);
  assert.equal(demoHost('regretamin.com.pages.dev.evil.com'), false);
  assert.equal(demoHost('abc123.regretamin.pages.dev'), true);
  const get = (u) => demoApi.onRequestGet({ request: new Request(u) });
  assert.equal((await get('https://regretamin.com/api/ready-demo?name=finished-8')).status, 404);
  assert.equal((await get('https://www.regretamin.com/api/ready-demo')).status, 404);
  const ok = await get('https://abc123.regretamin.pages.dev/api/ready-demo?name=finished-8');
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('x-robots-tag'), 'noindex');
  const js = read('launch/js/ready.js');
  assert.ok(js.includes("const DEMO_HOST = /\\.pages\\.dev$/i.test(location.hostname)"), 'the page asks only on a preview address');
});

test('the examples hold no real deck and no deck record', () => {
  const src = read('launch/functions/api/_ready/demo.js');
  assert.ok(!/deck_path|storage\.from|ready_reports|\.pdf/.test(src));
  for (const d of Object.values(DEMOS)) assert.equal(d.report.record, undefined);
  for (const d of Object.values(DEMOS)) for (const f of d.report.firms || []) assert.match(f.slug, /^demo-/);
});

test('phone: nothing scrolls sideways but the strip (CSS rules)', () => {
  const css = read('launch/style.css');
  assert.ok(css.includes('.rr-strip{display:flex;gap:12px;overflow-x:auto'));
  assert.ok(css.includes('.rr-sheet td::before{content:attr(data-label)'));
  assert.equal((css.slice(css.indexOf('The raise report, redesigned')).match(/overflow-x:auto/g) || []).length, 1);
});
