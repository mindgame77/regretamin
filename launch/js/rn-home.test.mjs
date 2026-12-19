import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const H = require('./rn-home.js'), RN = require('./rn-parts.js');
const home = JSON.parse(fs.readFileSync(new URL('../rn-home.json', import.meta.url)));
const site = JSON.parse(fs.readFileSync(new URL('../rn-words.json', import.meta.url)));
const W = Object.assign({}, site.words, home.words);
const S = { deals: { n: 1234, label: 'Deals' }, firms: { n: 567, label: 'VC firms' }, startups: { label: 'Startups' }, cases: { label: 'Legal cases' } };   // invented counts
const NONE = { deals: { label: 'Deals' }, firms: { label: 'VC firms' }, startups: { label: 'Startups' }, cases: { label: 'Legal cases' } };
const f = (name, size, type = 'application/pdf') => ({ name, size, type });

test('a file: PDF only, not empty, at most 20 MB', () => {
  assert.equal(H.checkFile(f('deck.pdf', 1000)), null);
  assert.equal(H.checkFile(f('DECK.PDF', 1000, '')), null);
  assert.equal(H.checkFile(f('deck.pdf', 1000, 'application/octet-stream')), null);
  assert.equal(H.checkFile(f('deck.pptx', 1000, 'application/vnd.ms-powerpoint')), 'err_not_pdf');
  assert.equal(H.checkFile(f('deck.docx', 1000, '')), 'err_not_pdf');
  assert.equal(H.checkFile(f('deck.pdf.exe', 1000, '')), 'err_not_pdf');
  assert.equal(H.checkFile(f('deck.pdf', 0)), 'err_empty');
  assert.equal(H.checkFile(f('deck.pdf', 20 * 1048576)), null);
  assert.equal(H.checkFile(f('deck.pdf', 20 * 1048576 + 1)), 'err_too_large');
  assert.equal(H.checkFile(null), 'err_not_pdf');
});
test('the first bytes tell a PDF from a renamed file', () => {
  assert.ok(H.isPdfBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])));
  assert.ok(!H.isPdfBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14])));
  assert.ok(!H.isPdfBytes(new Uint8Array(2)));
});
test('a link: https and a public host name only', () => {
  assert.equal(H.checkLink('https://decks.invented.io/a.pdf').url, 'https://decks.invented.io/a.pdf');
  assert.equal(H.checkLink('decks.invented.io/a.pdf').url, 'https://decks.invented.io/a.pdf');
  assert.equal(H.checkLink('http://decks.invented.io/a.pdf').error, 'err_link_https');
  for (const bad of ['', '   ', 'ftp://a.io/x', 'javascript:alert(1)', 'https://127.0.0.1/x', 'https://localhost/x', 'https://u:p@a.io/x', 'https://nodots/x', 'not a link at all'])
    assert.ok(H.checkLink(bad).error, bad);
});
test('words are counted the way the note limit counts them', () => {
  assert.equal(H.words(''), 0); assert.equal(H.words(' a  b\nc '), 3);
});
test('the home page: both tabs, the box, the four tiles, no uploads before sign-in', () => {
  const a = H.home(W, S, { tab: 'pdf' }), b = H.home(W, S, { tab: 'li' });
  assert.match(a, /id="rh-drop"/); assert.match(a, /accept="application\/pdf,\.pdf"/); assert.match(a, /id="rh-check"/); assert.match(a, />Check my deck</);
  // the second tab is LinkedIn connections (it took the place of "Paste a link"): its own drop zone, a way to the instructions, its own button
  assert.match(a, /data-tab="li"[^>]*>.*LinkedIn connections/); assert.doesNotMatch(a, /Paste a link/); assert.doesNotMatch(b, /id="rh-link"/);
  assert.match(b, /Drop your LinkedIn connections here/); assert.match(b, /id="rh-how"/); assert.match(b, /accept="\.zip,\.csv/); assert.match(b, />See who I know</);
  assert.match(b, /class="rh-card rh-li"/); assert.match(b, /class="rh-lim"/);                       // the phone line is in the page, shown by the styles
  assert.match(H.home(W, S, { tab: 'li', li: { name: 'Basic<b>.zip', count: 3843 } }), /Basic&lt;b&gt;\.zip.*3,843 connections found\./);
  assert.equal((a.match(/class="rh-tile"/g) || []).length, 4);
  assert.doesNotMatch(a, /<form[^>]*action=/);                    // nothing is sent by the page itself
  assert.match(H.home(W, S, { file: { name: 'x<b>.pdf', size: 3e6 } }), /x&lt;b&gt;\.pdf/);   // a file name is text, never markup
  assert.match(H.home(W, S, { error: 'err_not_pdf' }), /role="alert"/);
});
test('sign-in and sign-up: Google or an email, no password, and the other one is one press away', () => {
  for (const k of ['in', 'up']) {
    const h = H.auth(W, k, {});
    assert.match(h, /id="rh-google"/); assert.match(h, /type="email"/); assert.doesNotMatch(h, /type="password"/); assert.match(h, /id="rh-swap"/);
  }
  assert.notEqual(H.auth(W, 'in', {}), H.auth(W, 'up', {}));
  assert.match(H.mail(W, 'a@b.io'), /a@b\.io/); assert.match(H.mail(W, '<i>@b.io'), /&lt;i&gt;/);
});
test('the extra information: LinkedIn and a note, both optional', () => {
  const h = H.extra(W, {});
  assert.match(h, /id="rh-li"/); assert.match(h, /id="rh-note"/); assert.doesNotMatch(h, /required/);
});
test('the reading: seven lines, the first is now when nothing is known, the job decides after', () => {
  const none = H.reading(W, S, null);
  assert.equal((none.match(/<li /g) || []).length, 7); assert.equal((none.match(/aria-current="step"/g) || []).length, 1);
  const job = H.reading(W, S, { lines: [{ id: 'deck', state: 'done' }, { id: 'claims', state: 'now' }, { id: 'bad', state: 'x' }], counts: { points: 41 } });
  assert.equal((job.match(/rh-done/g) || []).length >= 1, true);
  assert.match(H.reading(W, S, { lines: [{ id: 'points', state: 'now' }], counts: { points: 41 } }), /41/);
  assert.doesNotMatch(H.reading(W, S, { lines: [{ id: 'points', state: 'now' }], counts: { points: '<b>' } }), /<b>/);
});
test('the research bot has not answered: the page says the report is being prepared and that an email follows; the lines come back once it has answered', () => {
  for (const job of [{ bot: 'queued', stage: 'reading', lines: [{ id: 'deck', state: 'now' }] }, { bot: 'fallback', stage: 'reading' }]) {
    const h = H.reading(W, S, job);
    assert.match(h, /Your report is being prepared\./); assert.match(h, /We&#39;ll email you when it&#39;s ready\.|We'll email you when it's ready\./);
    assert.doesNotMatch(h, /rh-steps|<li /);
  }
  assert.equal(W.wait_title, 'Your report is being prepared.'); assert.equal(W.wait_sub, "We'll email you when it's ready.");
  for (const bot of ['answered', 'finishing', undefined]) assert.equal((H.reading(W, S, { bot, stage: 'matching' }).match(/<li /g) || []).length, 7, String(bot));
  assert.equal((H.reading(W, S, null).match(/<li /g) || []).length, 7);
});
test('the header and footer are the report page\'s own, and the header has a menu button', () => {
  const h = RN.header(W, { signed: false, signin: '/home-new/?signin=1' });
  assert.match(h, /id="rn-bg"/); assert.match(h, /href="\/home-new\/\?signin=1"/);
  assert.equal(RN.header(W, { signed: false }), RN.header(W, { signed: false }));
  assert.match(RN.footer(W), /rn-foot/);
});
test('every word the page uses is in the words file; the placeholders are listed', () => {
  for (const k of ['err_link_pdf', 'err_link_gone', 'err_too_large', 'err_unreadable', 'err_upload', 'err_gone', 'err_credits', 'err_limit', 'err_off', 'err_busy', 'err_not_pdf', 'err_empty', 'err_link', 'err_link_https', 'note_long', 'no_such_account', 'email_bad'])
    assert.ok(home.words[k], k);
  assert.ok(Array.isArray(home.todo) && home.todo.length);
});

// The extra-information screen's Continue sits in a form that listens for submit: as a plain button it did nothing (found by the PM, 3 Dec).
test('Continue on the extra-information screen submits its form', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('./rn-home.js', import.meta.url), 'utf8');
  assert.match(src, /id: 'rh-cont', submit: true/);
  const parts = fs.readFileSync(new URL('./rn-parts.js', import.meta.url), 'utf8');
  assert.match(parts, /o\.submit \? 'submit' : 'button'/);
});

test('numbers: only ones that were read; nothing is made up', () => {
  assert.ok(Object.values(home.stats).every((x) => Object.keys(x).join() === 'label'), 'the words file holds no numbers');
  const a = H.home(W, S, { tab: 'pdf' });
  assert.match(a, /1,234/); assert.match(a, /<span class="rh-n">567<\/span> VC firms/);
  assert.equal((a.match(/class="rh-num"/g) || []).length, 2);          // startups and cases have no source: no number
  assert.doesNotMatch(a, new RegExp(W.added));                           // no deltas read, so no "added this week"
  const b = H.home(W, NONE, { tab: 'pdf' });
  assert.doesNotMatch(b, /class="rh-num"/); assert.match(b, new RegExp(W.dragons_plain.slice(-15))); assert.equal((b.match(/class="rh-tile"/g) || []).length, 4);
  assert.match(H.reading(W, S, null), /1,234 deals/); assert.match(H.reading(W, S, null), /567 VC firms/);
  const r = H.reading(W, NONE, null);
  assert.match(r, new RegExp(W.step_deals_plain)); assert.match(r, new RegExp(W.step_firms_plain)); assert.doesNotMatch(r, /\d{3}/);
  for (const bad of [NaN, -1, null, undefined, '12', Infinity]) assert.ok(!H.real(bad), String(bad));
});
test('error screens: a title, a plain line and one button, for every case on the list', () => {
  const cases = { not_pdf: 'err_not_pdf', too_large: 'err_too_large', link_pdf: 'err_link_pdf', link_gone: 'err_link_gone', read_failed: 'err_unreadable', credits: 'err_credits', still: 'err_busy' };
  const seen = new Set();
  for (const k of Object.values(cases)) {
    const h = H.stopped(W, k);
    assert.equal((h.match(/<button/g) || []).length, 1, k); assert.match(h, /id="rh-retry"/); assert.match(h, /Try again/);
    assert.ok(home.words[k + '_title'] && home.words[k], k); assert.match(h, new RegExp(home.words[k + '_title'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    seen.add(h);
  }
  assert.equal(seen.size, 7, 'each case says its own thing');
  assert.match(H.stopped(W, 'nonsense'), new RegExp(W.err_busy_title));        // an unknown key falls back to the "still working" screen
  assert.doesNotMatch(H.stopped(W, 'err_not_pdf'), /<form/);
});
test('every key the controller fails with has a screen', () => {
  const js = fs.readFileSync(new URL('./rn-home-page.js', import.meta.url), 'utf8');
  const keys = new Set([...js.matchAll(/'(err_[a-z_]+)'/g)].map((m) => m[1]));
  for (const k of keys) assert.ok(H.SCREENS.includes(k) || k === 'err_title' || k === 'err_retry', k);
  for (const e of ['err_not_pdf', 'err_too_large', 'err_empty', 'err_link', 'err_link_https']) assert.ok(H.SCREENS.includes(e));
});

test('switched off: the box takes nothing and says so; the map button stays', () => {
  const on = H.home(W, S, {}), off = H.home(W, S, { closed: true });
  assert.ok(on.includes('id="rh-check"') && on.includes('id="rh-drop"') && !on.includes('rh-off'));
  assert.ok(off.includes('id="rh-off"') && off.includes(W.off_title) && off.includes('href="/map/"'));
  for (const id of ['rh-check', 'rh-drop', 'rh-file', 'rh-link']) assert.ok(!off.includes(`id="${id}"`), id);   // nothing to drop a file on, nothing to press
});

test('each tile opens its map (founder, 3 Dec)', () => {
  assert.deepEqual(H.MAPS, { deals: '/map/?view=flow', firms: '/map/?view=top&chart=active', startups: '/map/?view=founders', cases: '/map/?view=hot' });   // Legal cases opens Trends ('hot'), VC firms opens Most active
  const html = H.tiles({ deals: { label: 'Deals' }, firms: { label: 'VC firms' }, startups: { label: 'Startups' }, cases: { label: 'Legal cases' } });
  assert.equal((html.match(/<a class="rh-tile" href="\/map\/\?view=(flow|top&amp;chart=active|top&chart=active|founders|hot)"/g) || []).length, 4);
});
test('the dragons headline: the firm count is the live number, in orange (founder, 3 Dec)', () => {
  const stats = (n) => ({ ...S, firms: { ...S.firms, n } });
  assert.ok(H.home(W, stats(7025), { tab: 'pdf' }).includes('<span class="rh-n">7,025</span>'));
  assert.ok(H.home(W, stats(7026), { tab: 'pdf' }).includes('<span class="rh-n">7,026</span>'));   // it follows the count
  assert.ok(!H.home(W, NONE, { tab: 'pdf' }).includes('rh-n'));                                      // no count: the plain headline, no number
});
test('one sign-in for the whole site: the invited wording, and the page script goes back only to a path on this site (founder, 3 Dec)', () => {
  const plain = H.auth(W, 'up', {}), inv = H.auth(W, 'up', { invited: true });
  assert.ok(plain.includes(W.signup_title) && !plain.includes(W.invited_title));
  assert.ok(inv.includes(W.invited_title) && inv.includes(W.invited_sub));
  assert.ok(!H.auth(W, 'in', { invited: true }).includes(W.invited_title));                // signing in is never "invited"
  const src = fs.readFileSync(new URL('./rn-home-page.js', import.meta.url), 'utf8');
  const okNext = new Function('return ' + src.match(/const okNext = ([^\n]+);\n/)[1])();
  for (const p of ['/map/', '/map/?view=top', '/vc/a16z/', '/account/#plan']) assert.ok(okNext(p), p);
  for (const p of ['/', '', '//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/a b', null, '/' + 'x'.repeat(400)]) assert.ok(!okNext(p), String(p));
  assert.ok(src.includes("data: { src: sr.src || '', code: sr.code || invite() || '' }"));   // a new account keeps the visit's source and the friend's code
});
