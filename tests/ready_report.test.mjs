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
  assert.ok(!html.includes('rr-ml') && html.includes('href="#comp" class="rr-mi"'), 'locked sections are flat menu entries, no lock (round 4)');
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
  const order = ['Best match', 'Strong targets', 'Also a fit', 'Investors in your competitors'].map((h) => html.indexOf('>' + h + '<'));
  assert.ok(order.every((i) => i > 0), 'three groups and the skip box: ' + order);
  assert.ok(!html.includes('Knows your sector, not buying now') && !html.includes('>Long shots<'), 'two groups no longer shown (29 Nov 15:04)');
  assert.ok(!html.includes('>Holds a competitor<'), 'no "Holds a competitor" group');
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(!html.includes('Who to aim at once this is fixed'));
  const low = draw('finished-below-8');
  assert.ok(low.includes('class="rr-firm"') || low.includes('rr-card rr-firm'), 'the firms still show under the section title');
  assert.ok(!low.includes('Who to aim at once this is fixed') && !low.includes('>Best match<') && !low.includes('Knows your sector, not buying now'));
});

test('Pitch: none below a deck score of 8, never on the last three groups', () => {
  assert.ok(!draw('finished-below-8').includes('rr-pitch'));
  assert.ok(!draw('before-research').includes('rr-pitch'));
  const html = draw('finished-8');
  const cards = html.split('<article class="rr-card rr-firm">').slice(1);
  const names = DEMOS['finished-8'].report.firms;
  cards.forEach((c, i) => {
    const pitch = c.includes('rr-pitch');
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
    assert.ok(!html.includes('id="read"') || html.includes('How we read your deck'));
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
  assert.ok(/data-step="-1" aria-label="Previous slide"/.test(html) && /data-step="1" aria-label="Next slide"/.test(html), 'icon buttons have labels');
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

test('founder notes 29 Nov: no subtitles, count sentences or header line anywhere', () => {
  for (const name of Object.keys(DEMOS)) {
    const rep = DEMOS[name].report, html = draw(name), flat = text(html).replace(/\s+/g, ' ').replace(copy.firms.polish_first, '');   // the polish bar says "Then pitch." on purpose (29 Nov 15:24)
    for (const line of Object.values((rep.research && rep.research.now) || {})) assert.ok(!flat.includes(line), name + ': subtitle from the research: ' + line);
    for (const gone of ['Then pitch.', 'Who to aim at once this is fixed', 'Firms picked for your stage and field', 'Fewer than five firms match', 'companies an investor will compare you with', 'startups tried this before']) assert.ok(!flat.includes(gone), name + ': ' + gone);
    const co = rep.company || {};
    assert.ok(!flat.includes([co.name, String(co.stage || '').toLowerCase(), co.sector, co.based_in].filter(Boolean).join(' · ')), name + ': company line under the title');
  }
  assert.match(text(draw('finished-below-8')), /Fix \d+ things first\./);
  for (const n of Object.keys(DEMOS)) { const rep = DEMOS[n].report, h1 = (draw(n).match(/<h1 class="rr-display">([^<]*)<\/h1>/) || [])[1]; if (rep.next && rep.next.kind) continue; assert.equal(h1, rep.verdict, n + ': the headline is the verdict, nothing added'); }
  for (const w of ['firms.groups.aim', 'wider_note']) assert.ok(!JSON.stringify(copy).includes(w), w);
  assert.ok(!copy.next.fix && !copy.firms.groups.aim && !copy.firms.wider_note, 'strings nothing uses are out of copy.json');
});

test('links built from report data: only http and https become a link, the rest is plain text', () => {
  const bad = ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', 'mailto:a@b.c', 'file:///etc/passwd', 'ftp://x.example/a'];
  for (const u of bad) {
    const rep = structuredClone(DEMOS['finished-8'].report);
    rep.firms.forEach((f) => { f.apply = u; }); (rep.research.investors || []).forEach((f) => { f.apply = u; });
    rep.research.competitors.forEach((c) => { c.src = u; }); rep.research.tried.forEach((c) => { c.src = u; });
    const html = R.render(rep, { copy });
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    for (const h of hrefs) assert.doesNotMatch(h, /^(javascript|data|vbscript|mailto|file|ftp):/i, JSON.stringify(u) + ' became ' + h);
    assert.ok(!html.includes('rr-pitch'), 'no Pitch button on an unsafe address: ' + JSON.stringify(u));
    assert.ok(html.includes('>Source<') || html.includes('Source'), 'the label stays as text');
    const out = structuredClone(DEMOS['outstanding'].report); out.outstanding.link = u;
    const oh = R.render(out, { copy });
    assert.ok(![...oh.matchAll(/href="([^"]*)"/g)].some((m) => /^(javascript|data|vbscript|mailto|file|ftp):/i.test(m[1])), 'outstanding link ' + JSON.stringify(u));
    assert.ok(oh.includes('Investors in your field, active now'), 'its words stay as text');
  }
  const good = structuredClone(DEMOS['finished-8'].report); good.firms.forEach((f) => { f.apply = 'https://vc.example/apply?x=1&y=2'; });
  const gh = R.render(good, { copy });
  assert.ok(gh.includes('href="https://vc.example/apply?x=1&amp;y=2"') && gh.includes('rr-pitch'), 'https stays a link, escaped');
  const out = R.render(DEMOS['outstanding'].report, { copy });
  assert.ok(/href="https?:\/\/[^"]+\/investors\/\?sectors=/.test(out), 'our own /investors/ path still links');
  const http = structuredClone(DEMOS['finished-8'].report); http.research.competitors[0].src = 'http://old.example/page';
  assert.ok(R.render(http, { copy }).includes('href="http://old.example/page"'), 'http is allowed');
});

test("the closing note carries the founder's photo, the same file as the pricing block, with its alt text", () => {
  const all = JSON.parse(read('launch/copy.json'));
  assert.equal(copy.closing.photo, '/assets/team/olexi.jpg');
  assert.ok(fs.existsSync(new URL('launch' + copy.closing.photo, root)), 'the photo file is in the repo');
  const html = draw('finished-8', { photoAlt: all.site.pricing.photo_alt });
  assert.ok(html.includes('<img src="/assets/team/olexi.jpg" width="72" height="72" alt="Olexi Masky" class="rr-photo">'));
  assert.ok(!('initials' in copy.closing));
  assert.ok(read('launch/js/ready.js').includes('photoAlt: (((C.copy || {}).site || {}).pricing || {}).photo_alt'));
  assert.match(all.site.pricing.explain, /\b25 credits for one report\b/);   // step 6: one report, 25 credits (no 10 and 15)
  assert.doesNotMatch(all.site.pricing.explain, /\b(10|15) credits\b/);
});

test('firms that hold a competitor: only the red group (round 4), never a card, never numbered', () => {
  const html = draw('finished-8');
  const cards = html.split('<article class="rr-card rr-firm">').slice(1).map((c) => c.slice(0, c.indexOf('</article>')));
  assert.ok(!cards.some((c) => c.includes('Silo Ventures')), 'Silo is not a firm card');
  const nums = cards.map((c) => Number((c.match(/<span class="rr-num rr-ink">(\d+)<\/span>/) || [])[1]));
  assert.deepEqual(nums, nums.map((_, i) => i + 1), 'numbering has no gap');
  const box = html.slice(html.indexOf('<div class="rr-group rr-gr rr-holds">'));
  const rows = box.slice(0, box.indexOf('</ul>')).split('<li>').slice(1);
  assert.equal(rows.length, 4, 'one row per firm, held firm merged with the research list');
  const silo = rows.find((r) => r.includes('Silo Ventures'));
  assert.ok(silo.includes('href="/vc/demo-silo/"') && silo.includes('backed FieldFix, PartsPilot'), 'all the competitors it holds');
  assert.ok(rows.find((r) => r.includes('Baler Capital')).includes('backed Tracto, PartsPilot'));
  for (const r of rows) assert.ok(!/Austin|rr-btn|rr-num|Pitch|rr-col/.test(r), 'name and "backed" only: ' + r);
  const css = read('launch/style.css');
  assert.ok(css.includes('.rr-skipl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))'), 'three columns on desktop');
  assert.ok(!css.includes('.rr-skip{') && css.includes('.rr-gr .rr-gh .rr-h3{color:var(--red)}'), 'the pale red box is gone; a red heading');
  assert.ok(!box.slice(0, box.indexOf('</ul>')).includes('rr-card'), 'a plain list, no box');
});

test('knows your sector and long shots: not shown, not sent to the page, kept in the stored report (29 Nov 15:04)', async () => {
  const { forPage } = await import(new URL('launch/functions/api/_ready/pick.js', root).href);
  const stored = DEMOS['finished-8'].report;
  assert.ok(stored.firms.some((f) => f.tier === 'feedback') && stored.firms.some((f) => f.tier === 'long'), 'the stored report keeps them');
  const sent = forPage(stored);
  assert.ok(!sent.firms.some((f) => f.tier === 'feedback' || f.tier === 'long'), 'the page is not sent them');
  assert.ok(!JSON.stringify(sent).includes('Copperline Ventures') && !JSON.stringify(sent).includes('Longacre Fund'));
  assert.equal(forPage(DEMOS['before-research'].report), DEMOS['before-research'].report, 'nothing to take out: the same report');
  const html = draw('finished-8'), pdf = R.renderPdf(stored, { copy });
  for (const name of ['Copperline Ventures', 'Longacre Fund']) assert.ok(!html.includes(name) && !pdf.includes(name), name + ': not on the page, not in the PDF');
  // every way the page gets a report goes through forPage
  for (const f of ['ready.js', 'research.js', 'ready-demo.js', 'ready-view.js']) assert.ok(read('launch/functions/api/' + f).includes('forPage('), f);
  const page = read('launch/js/ready.js');
  assert.ok(!/select\('[^']*result/.test(page), 'the page never reads the stored row itself');
  assert.ok(page.includes("fetch('/api/ready-view'"));
});

test('"Your ask" is a card in Part 3 after the firms, with the drawn title and today\'s content; locked before the research', () => {
  const html = draw('finished-8');
  assert.ok(html.indexOf('id="tried"') < html.indexOf('id="firms"') && html.indexOf('id="firms"') < html.indexOf('id="ask"'));
  assert.ok(html.includes('<section id="ask" aria-label="Your ask against similar rounds" class="rr-card rr-ask">') && html.includes('<h3 class="rr-h3">Your ask against similar rounds</h3>'));
  assert.ok(html.indexOf('href="#firms"') < html.indexOf('href="#ask"'), 'its own menu entry, after the firms');
  const firms = html.slice(html.indexOf('id="firms"'), html.indexOf('id="ask"'));
  assert.ok(!firms.includes('rr-scale'), 'no ask inside the firms section');
  const ask = html.slice(html.indexOf('id="ask"'), html.indexOf('</section>', html.indexOf('id="ask"')));
  // round 4, as drawn: no answer line, the dot chart, no "What to do:"
  const order = ['36 AI agents pre-seed rounds in the last 24 months', 'class="rr-dots"', 'What the founders who raised $1.2M or more had', '41% had a founder from a top university'].map((x) => ask.indexOf(x));
  assert.ok(!ask.includes('Your ask of $1.2M sits inside') && !ask.includes('What to do:') && !ask.includes('rr-scale'), 'nothing the frame does not have');
  assert.ok(order.every((i) => i > 0), 'all parts: ' + order);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in order');
  assert.ok(!/Most often|such rounds where we know/.test(ask), 'no grey sub-lines under the peers');
  assert.equal((ask.match(/<li class="rr-quiet">/g) || []).length, 3, 'three peer tiles');
  assert.ok(!ask.includes('class="rr-do"') && !ask.includes('Be ready to defend'), 'no "Do this next" bar in this section');
  assert.ok(html.slice(html.indexOf('id="comp"'), html.indexOf('id="firms"')).includes('rr-do'), 'the other sections keep theirs');
  const none = draw('no-ask'), a2 = none.slice(none.indexOf('id="ask"'));
  assert.ok(a2.includes('Your deck names no ask') && a2.indexOf('rr-dots') < a2.indexOf('Your deck names no ask') && !a2.includes('What to do:') && !a2.includes('rr-dyou'), 'no ask: the chart, then the red warning, no yellow dot');
  assert.ok(!a2.slice(0, a2.indexOf('</section>')).includes('class="rr-do"'), 'and no action bar either');
  const before = draw('before-research'), a3 = before.slice(before.indexOf('id="ask"'), before.indexOf('</section>', before.indexOf('id="ask"')));
  assert.ok(a3.includes('Locked') && a3.includes('rr-lockc') && !a3.includes('rr-scale'));
  assert.ok(before.includes('href="#ask" class="rr-mi"'), 'in the flat menu');
});

test('step 2: the waiting steps come from copy.json, seven each, and the running research takes the offer block\'s place', () => {
  assert.equal(copy.wait.steps.length, 7);
  assert.equal(copy.running.steps.length, 7);
  for (const w of [copy.wait, copy.running]) assert.doesNotMatch(w.line, /email|close (this|the) page/i, 'the site sends no email; the page has to stay open');
  const card = R.stepsCard(copy.running, 'offer');
  assert.equal((card.match(/<li>/g) || []).length, 7);
  assert.ok(card.includes('class="rr-steps"') && !/%|progress bar|<progress/i.test(card.replace('aria-label="Progress"', '')), 'no bar, no percent');
  const html = draw('before-research', { running: true });
  assert.ok(html.includes('id="offer" class="rr-card rr-stepsc"') && !html.includes('id="rd-buy"'), 'steps in place of the offer');
  assert.ok(html.includes('rr-pulse rr-mdot') && !html.includes('class="rr-mu"'), 'locked menu entries pulse; no Unlock button while it runs');
  const after = draw('finished-below-8', { running: false });
  assert.ok(!after.includes('rr-stepsc'), 'gone once the research is in');
});

test('step 2: pop-ups and motion rules', () => {
  assert.equal(copy.ready.report.h, 'Your report is ready.');
  assert.equal(copy.ready.research.h, 'Your research is ready.');
  const js = read('launch/js/ready.js'), css = read('launch/style.css');
  assert.ok(js.includes("celebrate('report')") && js.includes("celebrate('research')"));
  assert.ok(js.includes("'(prefers-reduced-motion: reduce)'") && js.includes('if (!still())'), 'no burst with reduced motion');
  assert.ok(js.includes('role="dialog" aria-modal="true"') && js.includes("e.key === 'Escape'") && js.includes('back.focus('), 'focus moves into the pop-up and back');
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce){.rr-pulse'), 'no pulsing with reduced motion');
  assert.ok(css.includes('animation:rr-pulse 1.6s ease-in-out infinite'));
});

test('step 3: firm groups as drawn, Pitch inside "what to say", the outstanding block', () => {
  const html = draw('finished-8');
  const card = (name) => { const i = html.indexOf(name); return html.slice(html.lastIndexOf('<article', i), html.indexOf('</article>', i)); };
  const nf = card('Northfield Capital');
  assert.ok(nf.includes('<span class="rr-tag rr-tgrn">Best match</span>'), 'tag next to the best match');
  const say = nf.slice(nf.indexOf('rr-say'));
  assert.ok(say.includes('What to say') && say.includes('class="rr-btn rr-pitch"') && say.includes('Pitch Northfield Capital'), 'Pitch sits with what to say');
  assert.ok(!card('Harrow Fund').includes('>Best match<'));
  const ridge = card('Ridgeline Seed');
  assert.ok(ridge.includes('class="rr-card rr-firm"') && /<span class="rr-num rr-ink">5<\/span>/.test(ridge), 'Also a fit is a full, numbered card (round 4)');
  assert.ok(!html.includes('rr-lockp') && !/Opens at a deck score/.test(html), 'no locked Pitch button (founder, B3 edits)');
  const out = draw('outstanding');
  const o = out.slice(out.indexOf('<div class="rr-outst">'));
  assert.ok(o.includes('You can approach any active firm.') && o.includes('Investors in your field, active now') && o.includes('Latest to invest') && o.includes('View firm'));
});

test('step 3: problem states as notice bars, empty sections', () => {
  const cr = draw('before-research', { notice: { kind: 'credits', left: 6, need: 15 } });
  assert.ok(cr.includes('You have 6 credits. The full research needs 15.') && cr.includes('id="rd-topup"') && cr.includes('id="rd-buy"'), 'credits: notice above the offer, which stays');
  const paid = draw('paid-unfinished');
  assert.ok(paid.includes('rr-notice rr-nb') && paid.includes('Paid · the research stopped before the end.') && paid.includes('>Finish the research<') && !paid.includes('class="rr-offer"'));
  const fail = draw('before-research', { notice: { kind: 'failed' } });
  assert.ok(fail.includes('rr-notice rr-nr') && fail.includes('The research failed. Nothing was charged.') && fail.includes('Your 15 credits are still yours.') && fail.includes('>Try again<'));
  const none = draw('no-competitors');
  assert.ok(none.includes('No competitors found in the sources we searched.') && none.includes('Add a competition slide with two or three named alternatives.'));
  assert.ok(none.includes('No earlier attempts found in the sources we searched.'));
  const few = draw('few-firms');
  assert.ok(few.includes('Only 2 firms fit right now.') && few.includes('href="/investors/"'));
  assert.ok(!draw('finished-8').includes('fit right now'));
});

test('step 4: on a phone the menu is a "Sections" button and a bottom sheet with the same entries', () => {
  const html = draw('before-research');
  assert.ok(html.includes('id="rd-sections" aria-haspopup="dialog" aria-controls="rd-bsheet" aria-expanded="false"'));
  const sheet = html.slice(html.indexOf('id="rd-bsheet"'), html.indexOf('<div class="rr-main">'));
  assert.ok(sheet.includes('role="dialog" aria-modal="true"') && sheet.includes('aria-label="Close"'), 'a dialog with a labelled close button');
  const ids = (h, cls) => [...h.matchAll(new RegExp('<a href="#([a-z]+)" class="' + cls, 'g'))].map((m) => m[1]);
  const aside = html.slice(html.indexOf('<aside'), html.indexOf('</aside>'));
  assert.deepEqual(ids(sheet, 'rr-bmi'), ids(aside, 'rr-mi'), 'the same entries in the same order');
  assert.ok(sheet.includes('Unlock · 15 credits'), 'the Unlock button too');
  const css = read('launch/style.css');
  assert.ok(css.includes('@media (max-width:1000px){.rr-main{grid-template-columns:minmax(0,1fr);gap:24px}.rr-aside{display:none}}'));
  assert.ok(css.includes('.rr-mbar{display:none}') && css.includes('.rr-mbar{display:flex;'));
  const js = read('launch/js/ready.js');
  assert.ok(js.includes('function bindSheet()') && js.includes("e.key === 'Escape'") && js.includes("btn.focus({ preventScroll: true })"), 'Escape closes, focus returns to the button');
});

test('step 5: the PDF is its own text-only document, Letter, one column, by priority', () => {
  const pdf = (name) => R.renderPdf(DEMOS[name].report, { copy, date: '2026-11-29' });
  for (const name of Object.keys(DEMOS)) {
    const h = pdf(name);
    assert.match(h, /^<!DOCTYPE html>/, name);
    assert.ok(h.includes('@page{size:letter;'), name + ': Letter');
    assert.doesNotMatch(h, /<img|<svg|<canvas|<table|<button|<textarea/, name + ': text only, no boxes or controls');
    assert.doesNotMatch(h, /undefined|NaN|\{(n|name|date|stage|ask|k|v)\}/, name);
  }
  const f = pdf('finished-8');
  const order = ['How we read your deck', 'Ready to pitch.', 'What’s exceptional about you', '2. Then polish', '3. Keep', '>Competitors<', '>Who tried this before<', '>Firms that fit<', 'Investors in your competitors', '>Your ask against similar rounds<', 'Start with the first firm', 'A note from Olexi'].map((s) => f.indexOf(s));
  assert.ok(order.every((i) => i > 0), 'all parts: ' + order);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in order');
  assert.ok(f.includes('<title>Regretamin raise report - Hayloft</title>') && f.includes('<p class="m k">Regretamin · Raise report · 29 Nov 2026</p>'));
  const b = pdf('before-research');
  assert.ok(b.includes('1. Fix first') && b.indexOf('1. Fix first') < b.indexOf('2. Then polish'));
  assert.ok(b.includes('>Full research<') && b.includes('Unlock it on your report page at regretamin.com.'), 'report only: one closing line');
  assert.ok(!b.includes('>Competitors<') && !b.includes('>Who tried this before<') && !b.includes('>Your ask'));
  // round 4, step 5: the report-only version ends after the deck part and the two free firms
  assert.ok(b.indexOf('3. Keep') < b.indexOf('>Firms that fit<') && b.indexOf('>Firms that fit<') < b.indexOf('>Full research<'), 'deck, then the two free firms, then the closing line');
  assert.equal((b.match(/<h3>\d\. /g) || []).length, 2, 'the two free firms');
  const locked = DEMOS['finished-below-8'].report, shown = new Set(DEMOS['before-research'].report.firms.map((x) => x.name));
  for (const x of locked.firms) if (!shown.has(x.name)) assert.ok(!b.includes(x.name), 'locked firm in the PDF: ' + x.name);
  for (const c of locked.research.competitors) assert.ok(!b.includes(c.name), 'competitor in the PDF: ' + c.name);
  assert.ok(!pdf('finished-below-8').includes('Pitch:') && !pdf('finished-below-8').includes('What to say:'), 'under 8: no Pitch, no what to say');
  const old = pdf('old-format');
  assert.ok(old.includes('Hayloft') && (old.match(/<h3>\d\. /g) || []).length === 2, 'an old report: two firms, as on the page');
});

test('Download PDF saves a .pdf file: the same document as a pdfmake definition, Letter, real text, items kept whole', () => {
  const doc = (name) => R.pdfDoc(DEMOS[name].report, { copy, date: '2026-11-29T12:00:00Z' });
  const flat = (n, out = []) => { if (Array.isArray(n)) n.forEach((x) => flat(x, out)); else if (n && typeof n === 'object') { out.push(n); for (const v of Object.values(n)) if (v && typeof v === 'object') flat(v, out); } return out; };
  const text = (d) => flat(d.content).map((n) => (typeof n.text === 'string' ? n.text : '')).join(' ');
  for (const name of Object.keys(DEMOS)) {
    const d = doc(name);
    assert.equal(d.pageSize, 'LETTER', name);
    assert.deepEqual(d.pageMargins, [72, 72, 72, 72]);
    assert.equal(d.defaultStyle.font, 'Geist');
    assert.ok(!flat(d.content).some((n) => n.image || n.svg || n.table || n.columns), name + ': text only, one column');
    assert.doesNotMatch(JSON.stringify(d.content), /undefined|NaN|\[object Object\]/, name);
    assert.equal(typeof d.pageBreakBefore, 'function');
  }
  const f = doc('finished-8'), all = flat(f.content);
  const lists = all.filter((n) => n.ol || n.ul);
  assert.ok(lists.length >= 3 && lists.every((l) => (l.ol || l.ul).every((it) => it.unbreakable === true)), 'a list item never splits from its fix');
  assert.ok(all.filter((n) => n.unbreakable && n.stack).length >= 10, 'each competitor, firm and attempt is kept whole');
  assert.ok(all.some((n) => n.link === 'https://example.com/apply/northfield'), 'links stay links');
  assert.ok(all.some((n) => n.font === 'GeistMono'), 'labels in Geist Mono');
  assert.equal(f.pageBreakBefore({ headlineLevel: 1 }, []), true, 'a heading never ends a page');
  assert.equal(f.pageBreakBefore({ headlineLevel: 1 }, [{}]), false);
  const ft = text(f), bt = text(doc('before-research'));
  for (const w of ['How we read your deck', '2. Then polish', '3. Keep', 'Competitors', 'Firms that fit', 'Your ask', 'Who tried this before', 'A note from Olexi']) assert.ok(ft.includes(w), 'full: ' + w);
  assert.ok(bt.includes('1. Fix first') && bt.includes('Full research') && !bt.includes('Who tried this before'), 'report only');
  const locked = DEMOS['finished-below-8'].report, shown = new Set(DEMOS['before-research'].report.firms.map((x) => x.name));
  for (const x of locked.firms) if (!shown.has(x.name)) assert.ok(!bt.includes(x.name), 'locked firm in the file: ' + x.name);
  for (const c of locked.research.competitors) assert.ok(!bt.includes(c.name), 'competitor in the file: ' + c.name);
  assert.equal(R.pdfName(DEMOS['finished-8'].report, '2026-11-29T12:00:00Z'), 'regretamin-hayloft-2026-11-29.pdf');
  assert.equal(R.pdfName({ company: { name: ' Ünö / Café & Co. ' } }, '2026-01-02T00:00:00Z'), 'regretamin-uno-cafe-co-2026-01-02.pdf');
  assert.equal(R.pdfName({ company: {} }, '2026-01-02T00:00:00Z'), 'regretamin-report-2026-01-02.pdf');
  const js = read('launch/js/ready.js');
  assert.ok(js.includes("$('rd-pdf').addEventListener('click', (e) => savePdf(r, e.currentTarget));"), 'Download PDF saves the file');
  assert.ok(js.includes(".download(R.pdfName(r, now), ok)") && js.includes("const PDFLIB = '/assets/vendor/pdfmake-0.2.23.min.js'"), 'pdfmake, pinned, our own copy');
  assert.ok(!/<script[^>]+pdfmake/.test(read('launch/pages/ready.py')) && js.includes('function loadPdfLib()'), 'loaded only when the button is pressed');
  assert.ok(js.includes("savePdf(result, $('rd-pdf'))"), "My score's Download PDF too");
  assert.ok(!/fetch\([^)]*pdf/i.test(js), 'no upload of report content');
  assert.ok(fs.existsSync(new URL('launch/assets/vendor/pdfmake-0.2.23.min.js', root)) && fs.existsSync(new URL('launch/assets/fonts/Geist-Regular.ttf', root)) && fs.existsSync(new URL('launch/assets/fonts/OFL.txt', root)));
});

test('the old report styles are gone from style.css', () => {
  const css = read('launch/style.css');
  for (const old of ['.rd-step', '.rd-rail', '.rd-row', '.rd-verdict', '.rd-lock', '.rd-offer', '.rd-blur', '.rd-cc', '.rd-ft', '.rd-bg', '.rd-paid', '.rd-prog', '.rd-sp', '.rd-lead']) assert.ok(!css.includes(old + '{') && !css.includes(old + ' ') && !css.includes(old + ','), old);
  for (const kept of ['.rd-up{', '.rd-drop{', '.rd-go{', '.rd-made{display:none}']) assert.ok(css.includes(kept), kept);
});

test('every word on the page is a word: no "[object Object]" where a string was expected', () => {
  for (const name of Object.keys(DEMOS)) {
    for (const h of [draw(name), draw(name, { running: true }), R.renderPdf(DEMOS[name].report, { copy })]) assert.ok(!h.includes('[object Object]'), name);
  }
  assert.equal(copy.pdf, 'Download PDF');
  assert.ok(draw('finished-8').includes('id="rd-pdf">Download PDF</button>'));
  const walk = (o, path) => { for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, path + k + '.'); };
  walk(copy, '');
});

test('the deck score to one decimal: new reports "4.6", "7.0"; old reports keep their whole number', () => {
  const html = draw('before-research');
  assert.ok(html.includes('<span class="rr-display">4.6</span>') && html.includes('aria-label="Deck score 4.6 of 10"'));
  const bar = html.slice(html.indexOf('class="rr-bar'), html.indexOf('</div>', html.indexOf('class="rr-bar')));
  assert.equal((bar.match(/<i/g) || []).length, 10, 'ten segments');
  assert.equal((bar.match(/<i class="on">/g) || []).length, 4, 'whole segments for the whole part');
  assert.ok(bar.includes('<i class="on rr-segp" style="--f:60%">'), 'the fifth one filled in part');
  assert.ok(html.includes('href="#next"') && R.pdfBlocks(DEMOS['before-research'].report, { copy }).blocks.some((b) => JSON.stringify(b).includes('4.6/10')), 'the PDF');
  const seven = { ...DEMOS['finished-8'].report, scores: { deck: 7, founders: 7, dp: 1 } };
  assert.equal(R.scoreText(seven), '7.0'); assert.ok(R.render(seven, { copy }).includes('<span class="rr-display">7.0</span>'));
  assert.ok(!/rr-segp/.test(R.render(seven, { copy })), 'a whole score: no part-filled segment');
  const old = draw('old-format');
  assert.equal(R.scoreText(DEMOS['old-format'].report), '6');
  assert.ok(old.includes('<span class="rr-display">6</span>') && !old.includes('6.0'), 'an old report: shown as it was given');
  assert.equal((old.slice(old.indexOf('class="rr-bar')).match(/<i class="on">/g) || []).length >= 6, true);
  assert.ok(read('launch/js/ready.js').includes("' Deck score: ' + window.RegretReport.scoreText(r) + '/10.'"), 'Copy for AI');
  const app = read('launch/js/app.js');
  assert.ok(app.includes('dp:result->scores->>dp') && app.includes('r.dp ? Number(r.deck).toFixed(1) : r.deck'), 'My score copes with old whole numbers and new decimals');
});

test('round 4 step 1: the page in four numbered parts, in order, each with its band', () => {
  const html = draw('finished-8');
  const parts = [...html.matchAll(/<div class="rr-part rr-part(\d)" id="part\d" data-part="\d"><div class="rr-bandp"><span class="rr-display rr-amb" aria-hidden="true">(\d)<\/span><h2 class="rr-display">([^<]+)<\/h2>/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(parts, [['1', '1', 'Your deck'], ['2', '2', 'Your landscape'], ['3', '3', 'Your raise'], ['4', '4', 'Your feedback']]);
  const at = (s2) => html.indexOf(s2), pos = (n) => at(`data-part="${n}"`);
  const inPart = (id, n) => at(`id="${id}"`) > pos(n) && (n === 4 || at(`id="${id}"`) < pos(n + 1));
  for (const id of ['read', 'next', 'exceptional', 'deck']) assert.ok(inPart(id, 1), id);
  for (const id of ['comp', 'tried']) assert.ok(inPart(id, 2), id);
  for (const id of ['firms', 'ask']) assert.ok(inPart(id, 3), id);
  assert.ok(inPart('feedback', 4));
  const order = ['id="read"', 'id="next"', 'id="exceptional"', 'id="deck"', 'id="comp"', 'id="tried"', 'id="firms"', 'rr-holds', 'id="ask"'].map(at);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'the drawn order');
  const p3 = html.slice(pos(3), pos(4));
  const bar = p3.lastIndexOf('class="rr-do"');
  assert.ok(bar > p3.indexOf('id="ask"') && (p3.match(/class="rr-do"/g) || []).length === 1, 'one Do this next bar, at the end of Part 3, after Your ask');
  assert.ok(html.includes('<section id="read" aria-label="How we read your deck" class="rr-card">'), 'How we read your deck: a white card');
  assert.ok(html.includes('<section id="feedback" aria-label="Your feedback" class="rr-card rr-close">'));
  const css = read('launch/style.css');
  assert.ok(css.includes('.rr-part1{background:var(--surf)}.rr-part2{background:var(--noteb)}.rr-part3{background:var(--revb)}.rr-part4{background:var(--clrb)}'), 'the site\'s own colours');
  assert.ok(css.includes('.rr-fb #rd-fbgo{align-self:flex-end}'), 'Send feedback on the right');
  for (const t2 of ['parts.deck', 'parts.landscape', 'parts.raise', 'parts.feedback', 'ask.title']) { const [a, b] = t2.split('.'); assert.ok(typeof copy[a][b] === 'string', t2); }
  const low = draw('finished-below-8');
  assert.equal((low.match(/class="rr-bandp"/g) || []).length, 4);
});

test('round 4 step 2: the flat menu and the slide area as drawn', () => {
  const html = draw('finished-8');
  const menu = html.slice(html.indexOf('<ol class="rr-menu">'), html.indexOf('</ol>', html.indexOf('<ol class="rr-menu">')));
  const labels = [...menu.matchAll(/<a href="#([a-z]+)" class="rr-mi"[^>]*><span>([^<]+)<\/span>/g)].map((m) => m[1] + ':' + m[2].replace('&#39;', "'").replace(/&rsquo;|’/, "'"));
  assert.deepEqual(labels.map((l) => l.split(':')[0]), ['read', 'next', 'exceptional', 'deck', 'comp', 'tried', 'firms', 'ask', 'feedback']);
  assert.equal(copy.menu.next, 'Score'); assert.equal(copy.menu.deck, 'Your deck, slide by slide'); assert.equal(copy.menu.feedback, 'Your feedback');
  assert.ok(!/rr-num|rr-ml|<svg/.test(menu), 'no counts, no locks');
  const sheet = html.slice(html.indexOf('<ol class="rr-bmenu">'), html.indexOf('</ol>', html.indexOf('<ol class="rr-bmenu">')));
  assert.deepEqual([...sheet.matchAll(/href="#([a-z]+)"/g)].map((m) => m[1]), labels.map((l) => l.split(':')[0]), 'the sheet is the same list');
  // slide area: opens on Whole deck; no preview, no ← → buttons, no "exceptional on this slide" link
  assert.ok(/data-tile="whole" aria-pressed="true"/.test(html), 'opens on Whole deck');
  assert.ok(/data-panel="whole"[^>]*>/.test(html) && !/data-panel="whole"[^>]*hidden/.test(html));
  assert.ok(!html.includes('rr-pleft') && !html.includes('rr-pright') && !html.includes('href="#exceptional">'), 'nothing the frame does not have');
  assert.ok(/data-step="-1"[^>]* disabled/.test(html) && !/data-step="1"[^>]* disabled/.test(html), 'left arrow disabled on the first tile');
  assert.ok(!html.includes('data-scroll'), 'the arrows choose slides, they do not scroll');
  const css = read('launch/style.css');
  assert.ok(css.includes('.rr-tile:hover .rr-shot{transform:translateY(-3px)') && /prefers-reduced-motion:reduce\)\{\.rr-tile \.rr-shot\{transition:none\}\.rr-tile:hover \.rr-shot\{transform:none\}/.test(css), 'hover lift, none with reduced motion');
  // an empty slide
  const r = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  const one = R.render(r, { copy });
  assert.ok(copy.deck.none.some((l) => one.includes(l)) || R.slideMap(r).every((tl) => tl.red.length + tl.amber.length + tl.good.length), 'empty slides say nothing to change');
  const js = read('launch/js/ready.js');
  assert.ok(js.includes("res.querySelectorAll('[data-step]')") && js.includes('keepInView'), 'the side arrows pick the previous / next slide and keep it in view');
});

test('round 4 step 3: locked and running fitted into the parts; the menu lists only what is on the page', () => {
  const part = (html, n) => { const i = html.indexOf(`id="part${n}"`); if (i < 0) return ''; const j = html.indexOf('class="rr-part ', i + 10); return html.slice(i, j < 0 ? undefined : j); };
  const before = draw('before-research');
  const p2 = part(before, 2), p3 = part(before, 3);
  assert.ok(p2.indexOf('id="offer"') > 0 && p2.indexOf('id="offer"') < p2.indexOf('id="comp"'), 'the offer block at the top of Part 2');
  assert.equal((before.match(/id="offer"/g) || []).length, 1, 'once');
  assert.ok(/id="comp"[\s\S]*rr-lockc[\s\S]*id="tried"[\s\S]*rr-lockc/.test(p2), 'Part 2 locked, band shown');
  assert.equal((p3.match(/class="rr-card rr-firm"/g) || []).length, 2, 'the two free firms');
  assert.ok(/rr-firm[\s\S]*rr-lockc[\s\S]*id="ask"[\s\S]*rr-lockc/.test(p3), 'then the locked lines for the rest and for the ask');
  assert.ok(!p3.includes('class="rr-do"'), 'no Do this next before the research');
  const run = R.render(DEMOS['before-research'].report, { copy, running: true });
  assert.ok(part(run, 2).indexOf('id="offer"') < part(run, 2).indexOf('id="comp"') && part(run, 2).includes('rr-steps'), 'the steps take the offer block\'s place');
  assert.equal((run.match(/rr-mdot/g) || []).length * 1, 2 * 4, 'the four entries being worked on pulse, in the menu and the sheet');
  const js = read('launch/js/ready.js');
  assert.ok(js.includes("redraw(r, '#part2', { running: true })") && !js.includes("'#comp'"), 'redraws bring Part 2 into view');
  for (const name of Object.keys(DEMOS)) {
    const html = draw(name);
    for (const m of html.matchAll(/<a href="#([a-z]+)" class="rr-mi"/g)) assert.ok(html.includes(`id="${m[1]}"`), `${name}: menu entry ${m[1]} is on the page`);
    for (const n of [1, 2, 3, 4]) { const p = part(html, n); if (p) assert.ok(/<section /.test(p), `${name}: part ${n} has something in it`); }
  }
});

test('round 4 step 4: phone: the bands and cards stack, the strip scrolls, the sheet is the flat list', () => {
  const css = read('launch/style.css');
  assert.ok(/@media \(max-width:700px\)\{\.rr-part\{padding:6px 6px 18px\}\.rr-bandp\{padding:20px\}/.test(css), 'parts and bands tighten on a phone');
  assert.ok(/@media \(max-width:700px\)\{\.rr-stripw \.rr-btni\{display:none\}/.test(css), 'the strip scrolls by touch');
  const html = draw('before-research');
  const list = (cls) => [...html.slice(html.indexOf(`<ol class="${cls}">`)).split('</ol>')[0].matchAll(/href="#([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(list('rr-bmenu'), list('rr-menu'));
});

test('round 4: firm cards as drawn: what they look for, They want / You have, column hidden when nothing is known', () => {
  const html = draw('finished-8');
  const card = (name) => { const i = html.indexOf(`>${name}<`); return html.slice(html.lastIndexOf('<article', i), html.indexOf('</article>', i)); };
  const nf = card('Northfield Capital');
  assert.ok(nf.includes('What they look for') && nf.includes('They want') && nf.includes('You have') && nf.includes('You ran a dealer service desk for nine years.'), 'one statement, matched');
  assert.ok(nf.includes('href="https://example.com/northfield/thesis">Source</a>') && nf.includes('Example Partner, 2025'));
  assert.ok(!nf.includes('How to get in') && !nf.includes('Nothing on record yet'), '"How to get in" is gone');
  const actv = nf.slice(nf.indexOf('>Activity<'), nf.indexOf('>At your stage<'));
  assert.ok(actv.includes('Often leads') && actv.includes('$250K to $1M') && actv.includes('Cheque size'), 'leads and cheque size under Activity');
  assert.ok(!/rr-small">We back|class="rr-small">Back operators/.test(nf), 'no grey summary line');
  const gb = card('Grainbelt Ventures');
  assert.equal((gb.match(/class="rr-wbox"/g) || []).length, 4, 'four statements, full width');
  assert.equal((gb.match(/>You have</g) || []).length, 3, 'three matched');
  assert.ok(gb.includes('rr-grid4 rr-g3'), 'three columns above them');
  const tw = card('Tillwater Partners');
  assert.ok(tw.includes('They want') && !tw.includes('You have'), 'a statement, no match: They want alone');
  const hf = card('Harrow Fund');
  assert.ok(!hf.includes('What they look for') && hf.includes('rr-grid4 rr-g3'), 'nothing known: no column, three columns use the width');
  // before the research: the two free firms show "They want" only
  const before = draw('before-research');
  const bnf = before.slice(before.lastIndexOf('<article', before.indexOf('>Northfield Capital<')), before.indexOf('</article>', before.indexOf('>Northfield Capital<')));
  assert.ok(bnf.includes('They want') && !bnf.includes('You have'), 'before the research: They want only');
  for (const n of ['Grainbelt', 'Tillwater', 'Harrow', 'Ridgeline']) if (!DEMOS['before-research'].report.firms.some((f) => f.name.startsWith(n))) assert.ok(!before.includes(n), 'locked firm absent: ' + n);
  // a statement whose source is not http(s): no link
  const r = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  r.research.investors[0].wants[0].src = 'javascript:alert(1)';
  assert.ok(!R.render(r, { copy }).includes('javascript:'), 'source link only with a real http(s) address');
});

test('round 4: Your ask as drawn: one ring per round, For you over the middle half, the ask marked; old reports keep today\'s content', () => {
  const html = draw('finished-8'), ask = html.slice(html.indexOf('id="ask"'), html.indexOf('</section>', html.indexOf('id="ask"')));
  const rr = DEMOS['finished-8'].report.research.rounds;
  assert.equal((ask.match(/<i style="left:[\d.]+%;--k:\d+"><\/i>/g) || []).length, rr.amounts.length, 'one ring per round');
  assert.ok(ask.includes('>For you<') && ask.includes('$750K–$2.5M'), 'For you = the quartiles');
  assert.ok(ask.includes('class="rr-dyou"') && ask.includes('You: $1.2M.'), 'the founder\'s ask marked, and said in the label');
  assert.ok(ask.includes('>$0M<') && ask.includes('>$10M<'), 'the axis');
  const zone = ask.match(/rr-dzone" aria-hidden="true" style="left:([\d.]+)%;width:([\d.]+)%"/);
  assert.ok(zone && Math.abs(Number(zone[1]) - 7.5) < 0.1 && Math.abs(Number(zone[2]) - 17.5) < 0.1, 'the zone spans p25 to p75');
  const old = draw('old-format-research'), oa = old.slice(old.indexOf('id="ask"'));
  if (!(DEMOS['old-format-research'].report.research.rounds || {}).amounts) assert.ok(!oa.includes('rr-dots'), 'a report without the amounts keeps today\'s content');
});

test('round 4: nothing the frame does not have: Part 3 opens with the firm groups, labels keep their mono type', () => {
  for (const name of ['finished-8', 'finished-below-8', 'before-research']) {
    const html = draw(name), p3 = html.slice(html.indexOf('id="part3"'));
    assert.ok(!p3.includes('<h2 class="rr-h2">Firms that fit</h2>'), name + ': no "Firms that fit" heading line');
    assert.ok(html.includes('<section id="firms" aria-label="Firms that fit"'), name + ': the section keeps its name for the menu');
  }
  const css = read('launch/style.css');
  assert.ok(css.includes(".rr-page .rr-label,.rr-page .rr-num{font-family:'Geist Mono',ui-monospace,monospace!important}"));
  assert.ok(/\.rr-notet\{display:flex;flex-direction:column;gap:8px\}/.test(css), 'the note runs the card\'s width');
});

test('Pitch: the label is "Pitch"; only with an apply link we hold; from a score of 8 (29 Nov 15:04)', () => {
  const html = draw('finished-8');
  const btns = [...html.matchAll(/<a class="rr-btn rr-pitch"[^>]*href="([^"]+)" aria-label="Pitch ([^"]+)">Pitch<svg/g)];
  assert.ok(btns.length >= 3, 'the label is Pitch; the firm name is for screen readers only');
  const withLink = DEMOS['finished-8'].report.firms.filter((f) => f.apply && !['feedback', 'long', 'held'].includes(f.tier)).length;
  assert.equal(btns.length, withLink, 'a button only where we hold an apply link');
  assert.ok(!html.includes('>Pitch Northfield Capital<'));
  const r = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  r.firms[0].apply = null; r.research.investors[0].apply = '';
  assert.ok(!R.render(r, { copy }).includes('aria-label="Pitch Northfield Capital"'), 'no apply link: no button');
  assert.ok(!draw('finished-7').includes('rr-pitch'), 'under 8: no Pitch');
});

test('firm groups and "What to say" from a score of 7; under 7 one plain list (29 Nov 15:04)', async () => {
  const seven = draw('finished-7');
  assert.ok(seven.includes('>Best match<') && seven.includes('>Strong targets<') && seven.includes('>Also a fit<') && seven.includes('What to say'), '7.4: the groups and What to say');
  const low = draw('finished-below-8');
  assert.ok(!low.includes('>Best match<') && !low.includes('What to say'), '6: one plain list, as before');
  // an older 7.x report holding one plain list gets the same groups, in the same order
  const old = JSON.parse(JSON.stringify(DEMOS['finished-below-8'].report)); old.scores = { deck: 7, founders: 7 };
  const oh = R.render(old, { copy });
  assert.ok(oh.indexOf('>Best match<') < oh.indexOf('Northfield Capital') && oh.indexOf('>Strong targets<') < oh.indexOf('Grainbelt Ventures') && oh.indexOf('>Also a fit<') < oh.indexOf('Ridgeline Seed'));
  // the picker: groups from 7, everything else as it was
  const { arrange, GROUPS_AT, READY_AT, PICK } = await import(new URL('launch/functions/api/_ready/pick.js', root).href);
  assert.equal(GROUPS_AT, 7); assert.equal(READY_AT, 8);
  const answer = { firms: Array.from({ length: 9 }, (_, i) => ({ slug: 'f' + i, score: 10 - i, match: 'narrow', ever: true })) };
  const at7 = arrange(answer, { ready: false, groups: true, stage: 'Seed' }).firms, at6 = arrange(answer, { ready: false, groups: false, stage: 'Seed' }).firms, at8 = arrange(answer, { ready: true, stage: 'Seed' }).firms;
  assert.deepEqual(at7.map((f) => f.tier), ['best', 'strong', 'strong', 'strong', 'rest'], '7: the groups, the same five firms as under 8 before');
  assert.equal(at7.length, PICK.AIM_SHOWN, 'the number of firms is unchanged');
  assert.ok(at6.every((f) => f.tier === 'aim'));
  assert.deepEqual(at8.slice(0, 5).map((f) => f.tier), ['best', 'strong', 'strong', 'strong', 'rest']);
  assert.ok(read('launch/functions/api/_ready/rules.js').includes('groups: deck == null || deck >= GROUPS_AT') && read('launch/functions/api/_ready/recheck.js').includes('groups = deck == null || deck >= GROUPS_AT'));
  const pdf = R.renderPdf(DEMOS['finished-7'].report, { copy });
  assert.ok(pdf.includes('What to say:') && !pdf.includes('Apply:'), 'the PDF: what to say from 7, the apply link from 8');
});

test('"N more firms that fit" counts only firms the page can show; none left: no line (29 Nov 15:24)', async () => {
  const { splitPicks, forPage } = await import(new URL('launch/functions/api/_ready/pick.js', root).href);
  const tiers = ['best', 'strong', 'strong', 'strong', 'rest', 'feedback', 'long', 'long'];
  const { report } = splitPicks({ firms: tiers.map((t, i) => ({ slug: 's' + i, tier: t })) });
  assert.equal(report.firms_more, 3, 'new reports save the right count: 2 shown, 3 more that fit, the hidden groups left out');
  // a saved report: the database's answer replaces the old count; before the research only
  const saved = { ...DEMOS['before-research'].report, v: 3, firms_more: 6 };
  assert.equal(forPage(saved, 2).firms_more, 2);
  assert.equal(forPage(saved, null).firms_more, 6, 'no answer from the database: the saved number stays');
  assert.equal(forPage({ ...saved, research: {} }, 2).firms_more, 6, 'after the research the count is not used');
  const none = R.render(forPage(saved, 0), { copy });
  assert.ok(!none.includes('more firms that fits') && !/rr-lockc[^>]*>\s*<p class="rr-h3">\d+ more firm/.test(none) && !none.includes('>0 more'), 'nothing left to count: no line');
  const two = R.render(forPage(saved, 2), { copy });
  assert.ok(two.includes('2 more firms that fit'), 'the locked line with the right number');
  for (const f of ['ready.js', 'ready-view.js']) assert.ok(read('launch/functions/api/' + f).includes('ready_picks_more'), f + ' asks the database for the right number');
  assert.ok(fs.existsSync(new URL('supabase/migrations/20261129233000_ready_picks_more.sql', root)));
});

test('a deck with no red flags under 8 reads "Almost ready." and "Polish the yellow items to reach 8. Then pitch." (29 Nov 15:24)', async () => {
  const seven = draw('finished-7'), flat = text(seven).replace(/\s+/g, ' ');
  assert.ok(seven.includes('<h1 class="rr-display">Almost ready.</h1>'), 'the headline, also for a report saved with "Ready to send."');
  assert.ok(flat.includes('Do this next Polish the yellow items to reach 8. Then pitch.') && !flat.includes('Fix the red flags first'), 'the firms\' Do this next');
  const pdf = R.renderPdf(DEMOS['finished-7'].report, { copy });
  assert.ok(pdf.includes('Almost ready.') && pdf.includes('Polish the yellow items to reach 8. Then pitch.') && !pdf.includes('Ready to send.'), 'the PDF');
  assert.equal(R.verdictOf(DEMOS['finished-7'].report, copy), 'Almost ready.');
  assert.equal(R.nextTextOf({ ...DEMOS['finished-7'].report, v: 3, next: { kind: 'fix', text: 'Next step: fix these first. Then pitch the firms below.' } }, copy), 'Polish the yellow items to reach 8. Then pitch.');
  const js = read('launch/js/ready.js');
  assert.ok(js.includes('VERDICT: ${window.RegretReport.verdictOf(r, T)}') && js.includes('L.push(window.RegretReport.nextTextOf(r, T))'), 'Copy for AI');
  // red flags, and 8 and up: as before
  assert.ok(draw('finished-below-8').includes('<h1 class="rr-display">Fix 3 things first.</h1>') && text(draw('finished-below-8')).includes('Fix the red flags first. Then press Pitch.'));
  assert.ok(draw('finished-8').includes('<h1 class="rr-display">Ready to pitch.</h1>'));
  // when the report is made
  const { nextStep, NEXT } = await import(new URL('launch/functions/api/_ready/pick.js', root).href);
  assert.equal(nextStep(7.4, null, { verdict: 'ok' }, 0).text, NEXT.polish);
  assert.equal(nextStep(6.6, null, { verdict: 'ok' }, 1).text, NEXT.fix);
  assert.equal(nextStep(8.2, null, { verdict: 'ok' }, 0).kind, 'pitch');
  const { assemble } = await import(new URL('launch/functions/api/_ready/rules.js', root).href);
  const a = assemble({ company: { stage: 'Seed' }, flags: [{ n: 125, level: 'yellow' }], strengths: [{ n: 37, what: 'x', where: 'Slide 2' }] }, null);
  assert.ok(a.reds.length === 0 && a.scores.deck < 8 ? a.verdict === 'Almost ready.' : a.verdict === 'Ready to send.', 'the verdict set by rule: ' + a.verdict + ' ' + a.scores.deck);
});

test('Your ask: the last 5 years when the last 2 are thin; the sentence names the window (29 Nov 15:43)', async () => {
  const five = draw('ask-5-years'), ask5 = five.slice(five.indexOf('id="ask"'));
  assert.ok(ask5.includes('8 AI agents pre-seed rounds in the last 5 years with a known amount.'), 'the page');
  const two = draw('finished-8');
  assert.ok(two.includes('36 AI agents pre-seed rounds in the last 24 months with a known amount.'), 'a report without the field reads as 24 months');
  assert.ok(R.renderPdf(DEMOS['ask-5-years'].report, { copy }).includes('rounds in the last 5 years with a known amount.'), 'the PDF');
  assert.equal(R.askCountText(DEMOS['ask-5-years'].report, copy), '8 AI agents pre-seed rounds in the last 5 years with a known amount.');
  assert.ok(read('launch/js/ready.js').includes('window.RegretReport.askCountText(r, T)'), 'Copy for AI');
  // the research keeps the window, and only a real 60 counts
  const { buildResearch } = await import(new URL('launch/functions/api/_ready/research.js', root).href);
  const rounds = (months) => ({ n: 8, p25: 1, p50: 2, p75: 3, p90: 4, amounts: [1, 2, 3, 4, 5, 6, 7, 8], ...(months ? { months } : {}) });
  const rb = (o) => buildResearch({ competitors: [], tried: [] }, { rounds: o }, { company: {}, scores: { deck: 8 }, firms: [] }, {}, [], {});
  assert.equal(rb(rounds(60)).rounds.months, 60);
  assert.equal(rb(rounds(24)).rounds.months, undefined);
  assert.equal(rb({ ...rounds(60), n: 4 }).rounds, null, 'the floor of 5 rounds stays');
  const sql = read('supabase/migrations/20261129223100_v2_ready_research_amounts.sql');
  assert.ok(/count\(amt24\) >= 10 then 24 else 60/.test(sql) && sql.includes("interval '60 months'") && sql.includes("'months', (select months from win)"), 'the migration: 24 months, or 60 under 10 rounds');
});

test('29 Nov evening: Whole deck only with whole-deck notes; sector words in a sentence; words kept whole; logos on a tile', () => {
  // a deck with no notes about the deck as a whole: no Whole deck tile; it opens on the first slide with a red flag (29 Nov)
  const r = JSON.parse(JSON.stringify(DEMOS['finished-below-8'].report));
  r.reds = r.reds.map((x) => ({ ...x, where: 'Slide 3' })); r.yellows = r.yellows.map((x) => ({ ...x, where: 'Slide 4' }));
  const html = R.render(r, { copy });
  assert.ok(!html.includes('data-tile="whole"'), 'no Whole deck tile without whole-deck notes');
  assert.ok(/data-tile="s3" aria-pressed="true"/.test(html), 'opens on the first slide with a red flag');
  const s3 = html.slice(html.indexOf('data-panel="s3"'), html.indexOf('data-panel="s4"'));
  assert.equal((s3.match(/class="rr-card rr-item"/g) || []).length, r.reds.length, 'each slide keeps only its own notes');
  // "36 consumer pre-seed rounds", "AI agents" kept
  const c = JSON.parse(JSON.stringify(DEMOS['finished-8'].report)); c.research.rounds.sector = 'Consumer';
  assert.ok(R.render(c, { copy }).includes('36 consumer pre-seed rounds'));
  assert.ok(draw('finished-8').includes('36 AI agents pre-seed rounds'));
  const css = read('launch/style.css');
  assert.ok(css.includes('overflow-wrap:break-word;hyphens:auto}') && !/\.rr-sheet th,\.rr-sheet td\{[^}]*anywhere/.test(css), 'Backed by keeps words whole');
  assert.ok(css.includes('.rr-av:has(img){background:#fff;box-shadow:inset 0 0 0 1px var(--line)}'), 'logos on a white tile');
});

test('29 Nov evening: an old report gets what firms look for and the dot chart when opened, read-only', async () => {
  const { fillOld } = await import(new URL('launch/functions/api/_ready/fill.js', root).href);
  const old = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  old.research.investors = old.research.investors.map(({ wants, ...i }) => i);
  const { amounts, months, ...rounds } = old.research.rounds; old.research.rounds = rounds;
  const calls = [];
  const rpc = async (fn, args) => { calls.push(fn);
    if (fn === 'v2_ready_firm_tips') return [{ slug: 'demo-northfield', wants: [{ id: 1, text: 'Operators who did the job.', who: 'P', year: 2025, src: 'https://example.com/a' }] }];
    if (fn === 'v2_ready_research') return { rounds: { n: 8, p25: 600000, p50: 1000000, p75: 1750000, p90: 3000000, amounts: [4e5, 6e5, 7.5e5, 1e6, 1e6, 1.5e6, 2e6, 3e6], months: 60 } };
    return null; };
  const got = await fillOld(old, rpc);
  assert.deepEqual(calls, ['v2_ready_firm_tips', 'v2_ready_research'], 'read-only database calls; no model');
  assert.equal(got.research.investors.find((i) => i.slug === 'demo-northfield').wants[0].src, 'https://example.com/a');
  assert.ok(!JSON.stringify(got.research.investors).includes('"have"'), 'no "You have" made here');
  assert.equal(got.research.rounds.amounts.length, 8); assert.equal(got.research.rounds.months, 60);
  assert.equal(got.research.rounds.ask, rounds.ask, 'the founder\'s ask stays');
  const html = R.render(got, { copy });
  assert.ok(html.includes('class="rr-dots"') && html.includes('in the last 5 years') && html.includes('Operators who did the job.'));
  // a report that already has them: nothing asked, the same report
  calls.length = 0;
  assert.equal(await fillOld(DEMOS['finished-8'].report, rpc), DEMOS['finished-8'].report); assert.equal(calls.length, 0);
  assert.equal(await fillOld(DEMOS['before-research'].report, rpc), DEMOS['before-research'].report, 'no research: nothing to fill');
  for (const f of ['ready.js', 'ready-view.js']) assert.ok(read('launch/functions/api/' + f).includes('fillOld('), f);
});

test('29 Nov evening: our own one-sentence blurb in "How we read your deck"; old stories end at a full sentence', async () => {
  const r = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  r.read.blurb = 'Hayloft is an AI agent that books farm equipment repairs for dealers, paid per booking.';
  const html = R.render(r, { copy });
  assert.ok(html.includes('<p class="rr-body">Hayloft is an AI agent that books farm equipment repairs for dealers, paid per booking.</p>'));
  const old = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  old.read.story = 'KIITE says groups fail communities. Its agent reads applications. The founder built the…';
  assert.equal(R.blurbText(old), 'KIITE says groups fail communities. Its agent reads applications.', 'no "…" mid-sentence');
  const { systemPrompt, assemble } = await import(new URL('launch/functions/api/_ready/rules.js', root).href);
  assert.ok(systemPrompt().includes('write "blurb": our own one-sentence description'));
  assert.equal(assemble({ company: { stage: 'Seed', blurb: 'x'.repeat(301) }, flags: [] }, null).company.blurb, '', 'too long: dropped, never cut');
  assert.ok(read('launch/js/ready.js').includes('HOW YOU READ MY DECK: ${window.RegretReport.blurbText(r)}'), 'Copy for AI');
});

test('29 Nov evening: an old report gets its "You have" lines once, on first open; only lines its deck really says', async () => {
  const { addHaves } = await import(new URL('launch/functions/api/_ready/fill.js', root).href);
  const stored = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  stored.record = 'Founder ran a dealer service desk for nine years and booked 30,000 repair calls by hand.';
  stored.research.investors = stored.research.investors.map(({ wants, ...i }) => i); delete stored.research.match;
  const shown = JSON.parse(JSON.stringify(stored));
  shown.research.investors[0].wants = [{ id: '9', text: 'Operators who did the job.' }, { id: '10', text: 'Technical founders.' }];
  const call = async () => ({ model: 'm', in: 10, out: 5, text: JSON.stringify({ matches: [
    { id: 'demo-northfield:9', have: 'You ran a dealer service desk for nine years.', quote: 'ran a dealer service desk for nine years' },
    { id: 'demo-northfield:10', have: 'You have a CTO.', quote: 'our CTO built it' }] }) });
  const next = await addHaves(stored, shown, call);
  const w = next.research.investors.find((i) => i.slug === 'demo-northfield').wants;
  assert.equal(w[0].have, 'You ran a dealer service desk for nine years.');
  assert.equal(w[1].have, undefined, 'not in the deck: no line');
  assert.ok(next.research.match.ok && next.research.match.on_open, 'marked, so it never runs twice');
  assert.equal(await addHaves(next, shown, call), null, 'second open: nothing');
  assert.equal(await addHaves({ ...stored, record: '' }, shown, call), null, 'no deck record: nothing');
  const failed = await addHaves(stored, shown, async () => ({ model: 'm', error: 'timeout' }));
  assert.ok(failed.research.match.ok === false && !JSON.stringify(failed.research.investors).includes('"have"'), 'a failed call: They want alone, recorded once');
  assert.ok(read('launch/functions/api/ready-view.js').includes('ctx.waitUntil'), 'in the background: the page does not wait');
});

test('29 Nov: no firm name under "They want" (it is at the top of the card); a person and the year stay', () => {
  const r = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  const inv = r.research.investors;
  inv[0].wants = [{ id: '1', text: 'Operators.', who: 'Northfield', title: 'Partner', year: 2024 }, { id: '2', text: 'First cheques.', who: 'The Partners at Northfield Capital', title: 'Partners', year: null },
    { id: '3', text: 'Builders.', who: 'Jane Doe', title: 'Partner', year: 2025 }];
  const html = R.render(r, { copy }), i = html.indexOf('>Northfield Capital<'), card = html.slice(html.lastIndexOf('<article', i), html.indexOf('</article>', i));
  assert.ok(!/<p class="rr-num">[^<]*Northfield/.test(card), 'no firm name under They want');
  assert.ok(card.includes('<p class="rr-num">2024</p>') && card.includes('<p class="rr-num">Jane Doe, 2025</p>'));
  const gb = draw('finished-8'), j = gb.indexOf('>Grainbelt Ventures<'), gcard = gb.slice(gb.lastIndexOf('<article', j), gb.indexOf('</article>', j));
  assert.ok(!gcard.includes('Grainbelt Ventures, 2025') && gcard.includes('<p class="rr-num">2025</p>'), 'a statement by the firm itself: the year only');
  assert.ok(!R.renderPdf(r, { copy }).includes('Northfield, 2024'), 'the PDF too');
});

test('29 Nov: an empty slide gets one of five short lines, the same one for the same slide', () => {
  assert.equal(copy.deck.none.length, 5);
  const r = JSON.parse(JSON.stringify(DEMOS['finished-8'].report)); r.company.slides = 14;
  const html = R.render(r, { copy });
  const empty = R.slideMap(r).filter((tl) => tl.n && !tl.red.length && !tl.amber.length && !tl.good.length);
  assert.ok(empty.length >= 2);
  for (const tl of empty) { const p = html.slice(html.indexOf(`data-panel="${tl.key}"`)); assert.ok(p.slice(0, p.indexOf('</div>')).includes(copy.deck.none[tl.n % 5]), tl.key); }
  assert.equal(R.render(r, { copy }), html, 'the same every time');
  assert.ok(!html.includes('Nothing to change on this slide.'));
});

test('29 Nov 17:04: "They want" shows the firm\'s own words in quotation marks; our summary only when that is all we hold', async () => {
  const r = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  r.research.investors[0].wants = [{ id: '1', text: 'being there from the very beginning means earning trust early.', quoted: true, year: 2024 },
    { id: '2', text: 'Back operators.', quoted: false }];
  const html = R.render(r, { copy });
  assert.ok(html.includes('“Being there from the very beginning means earning trust early.”'), 'quoted, first letter capital');
  assert.ok(html.includes('>Back operators. ') || html.includes('>Back operators.<'), 'a summary stays plain');
  assert.ok(R.renderPdf(r, { copy }).includes('“Being there'), 'the PDF too');
  // old reports, and reports with summaries only, get the quotes when opened; "You have" lines are kept
  const { fillOld } = await import(new URL('launch/functions/api/_ready/fill.js', root).href);
  const old = JSON.parse(JSON.stringify(DEMOS['finished-8'].report));
  old.research.investors = old.research.investors.map((i) => ({ ...i, wants: (i.wants || []).map(({ quoted, ...w }) => w) }));   // made before quotes
  old.research.investors[0].wants = [{ id: '1', text: 'Back operators.', have: 'You ran a desk.' }];
  const rpc = async (fn) => (fn === 'v2_ready_firm_tips' ? [{ slug: 'demo-northfield', wants: [{ id: 1, text: 'We back operators who did the job.', quoted: true }] }] : null);
  const got = await fillOld(old, rpc), w = got.research.investors.find((i) => i.slug === 'demo-northfield').wants[0];
  assert.ok(w.quoted && w.text === 'We back operators who did the job.' && w.have === 'You ran a desk.');
  const noQuotes = async (fn) => (fn === 'v2_ready_firm_tips' ? [{ slug: 'demo-northfield', wants: [{ id: 1, text: 'Other.' }] }] : null);
  assert.equal((await fillOld(old, noQuotes)).research.investors.find((i) => i.slug === 'demo-northfield').wants[0].text, 'Back operators.', 'no quotes in the database yet: nothing replaced');
  // before the research: the free firms get the quotes too
  const before = await fillOld(DEMOS['before-research'].report, async () => [{ slug: DEMOS['before-research'].report.firms[0].slug, wants: [{ id: 3, text: 'we trust our gut.', quoted: true }] }]);
  assert.ok(R.render(before, { copy }).includes('“We trust our gut.”'));
  const sql = read('supabase/migrations/20261130010000_v2_ready_firm_tips_quotes.sql');
  assert.ok(sql.includes("'text', case when length(btrim(i.quote)) <= 200 then btrim(i.quote) else i.summary end") && sql.includes("'quoted', length(btrim(i.quote)) <= 200"));
});
