// Slide pictures and the 3-day removal of original decks (claude/plans/slide-pictures.md). Invented data only.
// node --test tests/slide_pictures.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root), 'utf8');
const require = createRequire(import.meta.url);
const R = require(new URL('launch/js/ready-report.js', root).pathname);
const copy = JSON.parse(read('launch/copy.json')).ready_report;
const { DEMOS } = await import(new URL('launch/functions/api/_ready/demo.js', root).href);
const { runRetention, removeFolder, DAYS, BATCH } = await import(new URL('supabase/functions/_shared/deck_retention.mjs', root).href);

const PIC = 'data:image/jpeg;base64,' + Buffer.from('invented').toString('base64');
const pics = (n) => Object.fromEntries(Array.from({ length: n }, (_, k) => [k + 1, PIC]));

test('pictures: in the strip tiles only, nothing opens large; none means the grey tiles, as before', () => {
  const r = DEMOS['finished-8'].report;
  const html = R.render(r, { copy, pics: pics(12) });
  assert.equal((html.match(/class="rr-thumb"/g) || []).length, 12);
  assert.ok(!html.includes('rr-big') && !/<img[^>]+alt="Slide /.test(html) && (html.match(new RegExp(PIC.replace(/[+/=]/g, '\\$&'), 'g')) || []).length === 12, 'no large picture: each slide picture appears once, in its tile');
  assert.ok(/class="rr-thumb" src="[^"]+" alt="" loading="lazy"/.test(html), 'thumbnails load lazily');
  const plain = R.render(r, { copy });
  assert.ok(!plain.includes('rr-thumb') && !plain.includes('rr-big') && plain.includes('class="rr-ph"'), 'no pictures: grey tiles');
  const old = R.render(DEMOS['old-format'].report, { copy });
  assert.ok(!old.includes('rr-thumb'), 'old reports keep the grey tiles');
});

test('pictures: only https or an inline JPEG/PNG becomes a picture', () => {
  const r = DEMOS['finished-8'].report;
  for (const bad of ['javascript:alert(1)', 'http://x.example/1.jpg', 'data:text/html;base64,PHNjcmlwdD4=', '"><img src=x onerror=alert(1)>', '//x.example/a.jpg']) {
    const h = R.render(r, { copy, pics: { 1: bad } });
    assert.ok(!h.includes('rr-thumb') && !h.includes('rr-big'), bad);
  }
  const ok = R.render(r, { copy, pics: { 1: 'https://sb.example/storage/v1/object/sign/deck-slides/u/r/1.jpg?token=a&b=c' } });
  assert.ok(ok.includes('src="https://sb.example/storage/v1/object/sign/deck-slides/u/r/1.jpg?token=a&amp;b=c"'), 'escaped');
});

test('the PDF stays text only, with or without pictures', () => {
  const r = DEMOS['finished-8'].report;
  assert.doesNotMatch(R.renderPdf(r, { copy, pics: pics(12) }), /<img|data:image/);
  assert.doesNotMatch(JSON.stringify(R.pdfDoc(r, { copy, pics: pics(12) })), /image|data:image/);
});

test('demo pictures are drawn in code; no picture or deck file in the fixtures', () => {
  const demo = read('launch/functions/api/_ready/demo.js');
  assert.ok(!/data:image|\.jpe?g|\.png|\.pdf|deck_path|storage/.test(demo.replace(/'with-slides[^']*'/g, '')));
  assert.equal(DEMOS['with-slides'].pics, true);
  assert.equal(DEMOS['finished-8'].pics, undefined);
  const js = read('launch/js/ready.js');
  assert.ok(js.includes('function demoPics(r)') && js.includes("c.toDataURL('image/jpeg', 0.7)") && js.includes("PICS = j.pics ? demoPics(j.report) : {};"));
});

test('making the pictures: pdf.js loaded when a file is chosen, owner path, sizes kept on the report, never blocks the report', () => {
  const js = read('launch/js/ready.js'), page = read('launch/pages/ready.py');
  assert.ok(!page.includes('pdfjs') && !page.includes('pdf.min.mjs'), 'not loaded with the page');
  assert.ok(/loadPdfjs\(\);\s+\/\/ ready by the time/.test(js), 'loaded when a file is chosen');
  assert.ok(js.includes("const PDFJS = '/assets/vendor/pdfjs-6.5.438/'") && js.includes("max: 40, width: 1200"));
  assert.ok(js.includes(".upload(`${uid}/${reportId}/${i}.jpg`, blob, { contentType: 'image/jpeg', upsert: false })"), 'deck-slides/<user>/<report>/<n>.jpg');
  assert.ok(js.includes("rpc('ready_slides_save', { p_report: reportId, p_slides: meta })") && !js.includes('update({ slides'), 'saved through the function, not a row update');
  assert.ok(js.includes('if (!pdf.numPages || pdf.numPages > SLIDES.max) return null;') && js.includes('} catch (e) { return null; }'), 'any failure: no pictures');
  // the reading starts before the pictures, and the report is drawn without waiting for them (PM review, 30 Nov)
  const sub = js.slice(js.indexOf("$('rd-form').addEventListener('submit'"));
  assert.ok(sub.includes('run(ins.data.id, session.access_token, makeSlides(buf, ins.data.id, session.user.id))'), 'the pictures start beside the reading');
  const runFn = js.slice(js.indexOf('async function run('), js.indexOf('function putPics('));
  assert.ok(runFn.indexOf("fetch('/api/ready'") < runFn.indexOf('draw(j.report)'), 'the reading is asked first');
  assert.ok(!/await\s+(Promise\.race\(\[)?slides/.test(runFn) && !js.includes('SLIDES.wait'), 'nothing waits for the pictures');
  assert.ok(runFn.includes('slides.then(') && runFn.includes('putPics()'), 'the pictures go into the tiles when they arrive');
  assert.ok(js.includes("createSignedUrls(paths, 3600)"), 'short-lived signed addresses');
  assert.ok(js.includes("deck_missing: 'We no longer have this deck"), 'a report that never finished, after its deck is removed');
});

test('pdf.js: the published legacy build, byte for byte', () => {
  const sum = (rel) => crypto.createHash('sha256').update(fs.readFileSync(new URL(rel, root))).digest('hex');
  // sha256 of package/legacy/build/*.min.mjs in the npm package pdfjs-dist@6.5.438 (neither file has a source-map line)
  assert.equal(sum('launch/assets/vendor/pdfjs-6.5.438/pdf.min.mjs'), '522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42');
  assert.equal(sum('launch/assets/vendor/pdfjs-6.5.438/pdf.worker.min.mjs'), 'b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31');
  assert.ok(read('launch/assets/vendor/pdfjs-6.5.438/LICENSE.txt').includes('Apache License'));
  assert.ok(read('launch/build.py').includes("'/assets/vendor/pdfjs-6.5.438/pdf.min.mjs\\n  Content-Type: text/javascript; charset=utf-8"), 'served as JavaScript');
});

test('removal job, list-only mode: writes the list, removes nothing', async () => {
  const calls = [], removed = [];
  const due = [{ report_id: 'r1', deck_path: 'u/a.pdf' }, { report_id: 'r2', deck_path: 'u/b.pdf' }];
  const deps = { rpc: async (n, a) => { calls.push([n, a]); return n === 'deck_retention_mode' ? 'list' : n === 'deck_retention_due' ? due : null; }, removeFiles: async (p) => { removed.push(...p); return { removed: p }; } };
  const out = await runRetention(deps);
  assert.equal(DAYS, 3);
  assert.deepEqual(removed, [], 'nothing removed');
  assert.deepEqual(out, { mode: 'list', days: 3, looked: 2, would_delete: 2, deleted: 0, already_gone: 0, errors: 0 });
  assert.deepEqual(calls.find((c) => c[0] === 'deck_retention_due')[1], { p_days: 3, p_limit: 200 });
  assert.deepEqual(calls.filter((c) => c[0] === 'deck_retention_record').map((c) => c[1]), [
    { p_report: 'r1', p_mode: 'list', p_action: 'would_delete' }, { p_report: 'r2', p_mode: 'list', p_action: 'would_delete' }]);
});

test('removal job, delete mode: through the storage API, in batches, each recorded', async () => {
  const rec = [], batches = [];
  const due = Array.from({ length: BATCH + 3 }, (_, i) => ({ report_id: 'r' + i, deck_path: `u/${i}.pdf` }));
  const deps = { rpc: async (n, a) => (n === 'deck_retention_mode' ? 'delete' : n === 'deck_retention_due' ? due : (rec.push(a), null)),
    removeFiles: async (p) => { batches.push(p.length); return { removed: p.filter((x) => x !== 'u/5.pdf') }; } };
  const out = await runRetention(deps);
  assert.deepEqual(batches, [BATCH, 3]);
  assert.equal(out.deleted, BATCH + 2); assert.equal(out.already_gone, 1); assert.equal(out.errors, 0);
  assert.equal(rec.find((a) => a.p_report === 'r5').p_action, 'already_gone');
  const err = await runRetention({ rpc: async (n) => (n === 'deck_retention_mode' ? 'delete' : n === 'deck_retention_due' ? due.slice(0, 2) : null), removeFiles: async () => { throw new Error('storage down'); } });
  assert.equal(err.errors, 2, 'a failed call removes nothing and marks nothing');
  const odd = await runRetention({ rpc: async (n) => (n === 'deck_retention_mode' ? 'DELETE ' : n === 'deck_retention_due' ? due.slice(0, 1) : null), removeFiles: async () => { throw new Error('must not run'); } });
  assert.equal(odd.mode, 'list', 'anything but exactly "delete" is list-only');
});

test('pictures go with a deleted report or account: every file under the folder, through the storage API', async () => {
  const tree = { 'u/': [{ name: 'r1' }, { name: 'r2' }], 'u/r1/': [{ name: '1.jpg', id: 'a' }, { name: '2.jpg', id: 'b' }], 'u/r2/': [{ name: '1.jpg', id: 'c' }] };
  const gone = [];
  const n = await removeFolder({ list: async (p) => tree[p] || [], remove: async (p) => gone.push(...p) }, 'u/');
  assert.equal(n, 3); assert.deepEqual(gone, ['u/r1/1.jpg', 'u/r1/2.jpg', 'u/r2/1.jpg']);
  const app = read('launch/js/app.js'), del = read('supabase/functions/delete-account/index.ts');
  assert.ok(app.includes("sb.storage.from('deck-slides').list(own + '/' + r.id") && app.includes("sb.storage.from('deck-slides').remove(names)"), 'My score: delete');
  assert.ok(del.includes('removeFolder({') && del.includes('/storage/v1/object/deck-slides') && del.indexOf('removeFolder({') < del.indexOf('rpc/delete_my_account'), 'account: before the account goes');
});

test('the job and the migration: storage API only, list-only at the start, one constant', () => {
  const fn = read('supabase/functions/deck-retention/index.ts'), mig = read('supabase/migrations/20261129200000_slide_pictures.sql');
  assert.ok(fn.includes('admin.storage.from("decks").remove(paths)') && !/delete from|\.delete\(\)/i.test(fn), 'storage API, no SQL delete');
  assert.ok(!/console\.(log|info)/.test(fn), 'no file names in logs');
  assert.ok(mig.includes("values ('deck_retention_mode', 'list') on conflict (key) do nothing"), 'starts list-only');
  assert.ok(!/\bdelete from\b|\bdrop table\b|\bdrop column\b|truncate/i.test(mig), 'additive only');
  assert.ok(!/update storage|from storage\.objects|insert into storage\.objects/i.test(mig), 'no SQL on storage objects');
  assert.ok(mig.includes("values ('deck-slides', 'deck-slides', false, 409600, array['image/jpeg'])"), 'private, JPEG, 400 KB');
  for (const op of ['insert', 'select', 'delete']) assert.ok(mig.includes(`create policy deck_slides_owner_${op} on storage.objects`) , op);
  assert.equal((mig.match(/\(storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/g) || []).length, 3, 'owner-only, like decks');
  assert.ok(!/bucket_id = 'decks'/.test(mig), 'the decks bucket is not touched');
  assert.equal((read('supabase/functions/_shared/deck_retention.mjs').match(/DAYS = 3\b/g) || []).length, 1, 'the 3 days live in one place');
});
