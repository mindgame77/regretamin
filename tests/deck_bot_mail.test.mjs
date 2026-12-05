import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// ready_mail.ts is Deno code with type annotations; the tests run it as plain JavaScript (the annotations are cut out), so any Node can run them.
const ts = fs.readFileSync(new URL('../supabase/functions/deck-research-bot/ready_mail.ts', import.meta.url), 'utf8');
const js = ts.replace(/\(reportId: string\): \{ subject: string; text: string \}/, '(reportId)')
  .replace(/\(db: any, key: string \| undefined, jobId: string, reportId: string, userId: string \| null\): Promise<string>/, '(db, key, jobId, reportId, userId)');
assert.ok(!/: (string|any)\b/.test(js.replace(/\/\/[^\n]*/g, '').replace(/"[^"\n]*"/g, '').replace(/`[^`]*`/g, '')), 'a type annotation is left in ready_mail.ts');
const { readyMail, sendReadyMail, SITE_URL } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const RID = '11111111-1111-1111-1111-111111111111';
const db = (email) => ({ auth: { admin: { getUserById: async () => ({ data: { user: email ? { email } : null } }) } } });

test('the email says the report is ready and links to the report\'s own address, nothing else about the deck', () => {
  const m = readyMail(RID);
  assert.equal(m.subject, 'Your Regretamin report is ready');
  assert.ok(m.text.includes(`${SITE_URL}report-new/?report=${RID}`));
  assert.ok(!/credit|\$|deck name/i.test(m.text.replace('your deck', '')));
});

test('one email per job, to the founder only, with an idempotency key; a failing mail never throws', async () => {
  const real = globalThis.fetch, sent = [];
  try {
    globalThis.fetch = async (url, o) => { sent.push({ url: String(url), headers: o.headers, body: JSON.parse(o.body) }); return new Response('{}', { status: 200 }); };
    assert.equal(await sendReadyMail(db('founder@invented.test'), 'key', 'job-1', RID, 'u1'), 'sent');
    assert.equal(sent.length, 1); assert.equal(sent[0].url, 'https://api.resend.com/emails');
    assert.deepEqual(sent[0].body.to, ['founder@invented.test']);
    assert.equal(sent[0].headers['Idempotency-Key'], 'deck-report-ready-job-1');
    assert.equal(sent[0].headers.Authorization, 'Bearer key');
    assert.equal(await sendReadyMail(db('founder@invented.test'), undefined, 'job-1', RID, 'u1'), 'no_resend_key');
    assert.equal(await sendReadyMail(db(null), 'key', 'job-1', RID, 'u1'), 'no_email');
    assert.equal(await sendReadyMail(db('a@b.c'), 'key', 'job-1', RID, null), 'no_user');
    assert.equal(sent.length, 1);
    globalThis.fetch = async () => new Response('{}', { status: 422 });
    assert.equal(await sendReadyMail(db('a@b.c'), 'key', 'job-2', RID, 'u1'), 'resend_422');
    globalThis.fetch = async () => { throw new Error('down'); };
    assert.equal(await sendReadyMail(db('a@b.c'), 'key', 'job-3', RID, 'u1'), 'resend_unreachable');
  } finally { globalThis.fetch = real; }
});

test('the bot\'s submit sends the email only after the database accepted the answers, and a failed mail does not fail the submit', () => {
  const src = read('supabase/functions/deck-research-bot/index.ts');
  const at = src.indexOf('deck_bot_submit'), mail = src.indexOf('sendReadyMail(db');
  assert.ok(at > 0 && mail > at);
  assert.match(src, /r\.data\?\.status === "ok" \? await sendReadyMail/);
  assert.match(src, /select\("prompts,user_id"\)/);
});

test('no time limit: the migration stops deck_bot_expire from expiring jobs and touches nothing else', () => {
  const sql = read('supabase/migrations/20261204230000_deck_bot_no_time_limit.sql'), low = sql.toLowerCase();
  assert.match(sql, /create or replace function public\.deck_bot_expire\(\) returns integer/);
  assert.match(sql, /to_regprocedure\('public\.deck_bot_expire\(\)'\) is null/);   // guarded like the migration before it: a fresh test database has no bot tables
  assert.match(sql, /return 0;/);
  for (const bad of ['drop ', 'delete from', 'truncate', 'alter table', 'update deck_research_jobs', 'update ready_reports']) assert.ok(!low.includes(bad), bad);
  assert.equal((low.match(/create or replace function/g) || []).length, 1);
});
