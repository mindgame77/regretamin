import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { onRequestPost } from '../report.js';
import { legacyPost as oldReady } from '../ready.js';
import { legacyPost as oldResearch } from '../research.js';
import { switchState, mayUse, progress, LINES, POINTS, failScreen, retryable, once, limitResearch, jobOf, draftOf } from './job.js';
import { CHECKLIST } from '../_ready/checklist.js';
import { botFor, signBody } from './bot.js';
import { systemPrompt } from '../_ready/rules.js';
import { sectorPrompt } from '../_ready/sectors.js';

// Invented decks, invented firms, invented competitors. Nothing here is a real startup or a real deck.
const ID = '11111111-1111-1111-1111-111111111111';
const V3 = { v: 3, stage: 'Seed', decks_30d: 0, ask_rounds: null, latest: [], firms: [
  { slug: 'a', name: 'A Fund', match: 'narrow', score: 50, sectors: ['Consumer'], n24: 10, n24_sector: 6, n12: 5, stage_pct: 40, ever: true, apply: 'https://a.example/apply' },
  { slug: 'b', name: 'B Fund', match: 'narrow', score: 30, sectors: ['Consumer'], n24: 10, n24_sector: 3, n12: 4, ever: true },
  { slug: 'c', name: 'C Fund', match: 'narrow', score: 28, sectors: ['Consumer'], n24: 9, n24_sector: 3, n12: 4, ever: true },
  { slug: 'd', name: 'D Fund', match: 'narrow', score: 26, sectors: ['Consumer'], n24: 9, n24_sector: 3, n12: 4, ever: true },
  { slug: 'e', name: 'E Fund', match: 'narrow', score: 24, sectors: ['Consumer'], n24: 9, n24_sector: 3, n12: 4, ever: true },
  { slug: 'w', name: 'W Fund', match: 'wider', score: 20, sectors: [], n24: 10, n24_sector: 2, n12: 3, ever: true }] };
const CONTENT = [
  { type: 'text', text: 'Searching.' },
  { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'invented widgets' } },
  { type: 'web_search_tool_result', tool_use_id: 's1', content: [
    { type: 'web_search_result', url: 'https://news.example/widgetly-raises/', title: 'Widgetly raises' },
    { type: 'web_search_result', url: 'https://blog.example/why-oldwidget-closed', title: 'Why OldWidget closed' },
    { type: 'web_search_result', url: 'https://blog.example/gizmo-sold', title: 'Gizmo sold' }] },
  { type: 'text', text: '{"competitors":[{"name":"Widgetly","website":"widgetly.example","what":"Widgets for cows","raised":"$10M Series A","backers":["Backer One"],"your_move":"Say you are cheaper.","source":"https://news.example/widgetly-raises"}],' +
    '"tried_before":[{"name":"OldWidget","years":"2016 to 2020","outcome":"Shut down","what_happened":"Ran out of money.","founders":["A. Person"],"source":"https://blog.example/why-oldwidget-closed"},' +
    '{"name":"Gizmo","years":"2015 to 2018","outcome":"Acquired","what_happened":"Sold to a larger company.","founders":[],"source":"https://blog.example/gizmo-sold"},' +
    '{"name":"Nobody Inc","years":"2010","outcome":"Closed it, kind of","what_happened":"Unclear.","founders":[],"source":"https://blog.example/gizmo-sold"}]}' }];

const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
const MAIN = { company: { name: 'Invented Co', stage: 'Seed', sector: 'Consumer', country: 'ua', ask_usd: 2000000 }, flags: [{ n: 4, level: 'red', fix_by: 'words' }] };

// A dry run of /api/report with stand-ins for the database (as the signed-in visitor sees it) and the model.
function world(o = {}) {
  const { credits = 'ok', charge = 'ok', paid = false, claim = true, status = 'new', result = null, user = { id: 'u1', email: 'founder@invented.test' }, searchFail = 0, mainFail = 0, quickFail = false } = o;
  const calls = [], st = { row: { id: ID, deck_path: 'u1/a.pdf', linkedin: null, note: null, status, result }, paid, charges: 0, searchTries: 0, mainTries: 0, progress: [], picksLogged: null, quickFail };
  const fetchStub = async (url, opt = {}) => {
    const u = String(url), body = opt.body ? JSON.parse(opt.body) : null;
    calls.push(u.replace(/\?.*/, '').replace('https://db.example', ''));
    if (u.includes('/auth/v1/user')) return ok(user);
    if (u.includes('/rest/v1/ready_reports') && (opt.method || 'GET') === 'GET') return ok([st.row]);
    if (u.includes('/rest/v1/ready_reports') && opt.method === 'PATCH' && st.quickFail && body.status === 'done') return new Response('{"message":"gone"}', { status: 500 });
    if (u.includes('/rest/v1/ready_reports') && opt.method === 'PATCH') { st.patched = (st.patched || 0) + 1; Object.assign(st.row, body); return new Response(null, { status: 204 }); }
    if (u.includes('/rpc/report_paid')) return ok(st.paid);
    if (u.includes('/rpc/report_credits_ok')) return ok({ status: credits, need: 25, left: 3 });
    if (u.includes('/rpc/report_claim')) { if (claim) { st.row.status = 'working'; st.row.result = { ...(st.row.result || {}), job: { ...((st.row.result || {}).job || {}), v: 1, kind: 'full' } }; } return ok(claim); }
    if (u.includes('/rpc/report_progress')) { st.progress.push(body.p_job); if (body.p_job.draft) st.draftAfterCharge = st.paid === true; const j = (st.row.result || {}).job; if (j) st.row.result = { ...st.row.result, job: { ...j, ...body.p_job } }; return ok(true); }
    if (u.includes('/rpc/report_charge')) { if (charge === 'ok') { st.charges++; st.paid = true; st.chargeAt = calls.length; } return ok({ status: charge, cost: 25 }); }
    if (u.includes('/rpc/report_picks_log')) { st.picksLogged = body.p_picks; return ok({ status: 'ok', logged: 5 }); }
    if (u.includes('/storage/v1/object/sign/')) return ok({ signedURL: '/object/sign/decks/u1/a.pdf?token=t' });
    if (u.includes('api.anthropic.com')) {
      const sys = typeof body.system === 'string' ? body.system : JSON.stringify(body.system);
      if (/narrow sectors it belongs to/.test(sys)) return ok({ content: [{ type: 'text', text: JSON.stringify({ sectors: [{ name: 'Media', why: 'Slide 2: a content app.' }] }) }], usage: { input_tokens: 5, output_tokens: 5 } });
      if (/You research the market/.test(sys)) { st.searchTries++; if (st.searchTries <= searchFail) return new Response('{"error":"overloaded"}', { status: 529 }); return ok({ stop_reason: 'end_turn', content: CONTENT, usage: { input_tokens: 7, output_tokens: 3 } }); }
      if (/compare what venture firms say/.test(sys)) return ok({ content: [{ type: 'text', text: '{"matches":[]}' }], usage: { input_tokens: 1, output_tokens: 1 } });
      st.mainTries++; if (st.mainTries <= mainFail) return new Response('{"error":"overloaded"}', { status: 529 });
      return ok({ content: [{ type: 'text', text: JSON.stringify(MAIN) }], usage: { input_tokens: 10, output_tokens: 5 } });
    }
    if (u.includes('/rpc/v2_ready_firms_v3')) { (st.v3 = st.v3 || []).push(body); return ok(V3); }
    if (u.includes('/rpc/v2_ready_research')) return ok({ competitors: [], skip: [], rounds: null, stage: 'Seed', sector_known: true });
    if (u.includes('/rpc/v2_ready_firm_tips')) return ok([]);
    if (u.includes('/rpc/v2_firm_signals_for')) return ok({ signals: [] });
    if (u.includes('/rpc/v2_ready_ask_peers')) return ok(null);
    // the old path's own calls (used only by the same-result test)
    if (u.includes('/rpc/ready_credits_ok')) return ok({ status: 'ok', need: 10, left: 90 });
    if (u.includes('/rpc/ready_research_charged')) return ok(false);
    if (u.includes('/rpc/ready_charge')) { st.old = (st.old || []).concat(body.p_kind); return ok({ status: 'ok' }); }
    if (u.includes('/rpc/ready_picks_save')) { st.oldPicks = body.p_picks; return ok({ status: 'ok', logged: 2 }); }
    if (u.includes('/rpc/ready_picks_open')) return ok(st.oldPicks);
    throw new Error('unexpected ' + u);
  };
  const env = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k', REPORT_ONE: '1', REPORT_RETRY_MS: '0', ...(o.env || {}) };
  const ask = (body = {}) => onRequestPost({ env, request: new Request('https://site.example/api/report', { method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify({ id: ID, ...body }) }) });
  return { calls, st, fetchStub, ask, env };
}
const withFetch = async (w, fn) => { const real = globalThis.fetch; globalThis.fetch = w.fetchStub; try { return await fn(); } finally { globalThis.fetch = real; } };
const idx = (calls, part) => calls.findIndex((c) => c.includes(part));

test('the whole report in one run: checked first, charged once and only after the slow work, saved, and the old two-part functions are never called', async () => {
  const w = world();
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.ok(r.report && r.report.research, JSON.stringify(r).slice(0, 300));
  assert.equal(w.st.row.status, 'done');
  assert.equal(w.st.charges, 1);
  const c = w.calls;
  assert.ok(idx(c, 'report_credits_ok') < idx(c, 'report_claim') && idx(c, 'report_claim') < idx(c, 'api.anthropic.com'));      // asked before the model
  assert.ok(idx(c, 'report_charge') > c.lastIndexOf('https://api.anthropic.com/v1/messages'));       // after every model call except the small "You have" one
  // the charge comes after the search and after the second picker call (the firms checked again), before the quick steps
  assert.ok(idx(c, 'report_charge') > c.lastIndexOf('/rpc/v2_ready_firms_v3'));
  assert.ok(idx(c, 'report_charge') < idx(c, 'report_picks_log') && idx(c, 'report_picks_log') < idx(c, 'v2_ready_firm_tips'));
  for (const old of ['ready_credits_ok', 'ready_charge', 'ready_picks_save', 'ready_picks_open', 'ready_research_charged']) assert.ok(!c.some((x) => x.endsWith('/rpc/' + old)), old);
  assert.equal(w.st.v3.length, 2);                                       // the report-time picks, then the picks again with the competitors found
  assert.deepEqual(w.st.v3[1].p_competitors.slice(0, 1), ['Widgetly']);
  assert.equal(r.report.v, 3); assert.equal(r.report.research.competitors[0].name, 'Widgetly');
  assert.equal(r.job.kind, 'full'); assert.equal(r.job.stage, 'done'); assert.equal(r.job.price, 25);
  assert.equal(w.st.row.result.job.kind, 'full'); assert.ok(!('draft' in w.st.row.result.job));      // the finished report carries no draft
  assert.ok(w.st.picksLogged.firms.length >= 5);                         // every firm is paid for, so every firm is stored and logged at once
});

test('the same report the two old calls make: same company, same scores, same firms and research for the same answers', async () => {
  const a = world({ env: { REPORT_ONE: '1' } });
  const one = await withFetch(a, async () => (await a.ask()).json());
  const b = world();
  b.st.row = { id: ID, deck_path: 'u1/a.pdf', linkedin: null, note: null, status: 'new', result: null };
  const oldEnv = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k' };
  const mk = (fn, path) => fn({ env: oldEnv, request: new Request('https://site.example/api/' + path, { method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify({ id: ID }) }) });
  const two = await withFetch(b, async () => { await (await mk(oldReady, 'ready')).json(); return (await mk(oldResearch, 'research')).json(); });
  const mine = one.report, theirs = two.report;
  assert.deepEqual(mine.company, theirs.company);
  assert.deepEqual(mine.scores, theirs.scores);
  assert.deepEqual(mine.firms.map((f) => f.slug), theirs.firms.map((f) => f.slug));
  assert.deepEqual(mine.research.competitors.map((c) => c.name), theirs.research.competitors.map((c) => c.name));
  assert.deepEqual(mine.research.tried.map((t) => t.name), ['OldWidget', 'Gizmo']);          // "Closed it, kind of" has no status: left out here, as vetted() empties it
  assert.equal(mine.recheck.done, theirs.recheck.done);
  assert.deepEqual(b.st.old, ['report', 'research']);                    // the old path still charges 10 and 15 in two kinds
});

test('not enough credits: nothing is read, nothing is charged, the row stays as it was', async () => {
  const w = world({ credits: 'out' });
  const res = await withFetch(w, () => w.ask());
  assert.equal(res.status, 402); assert.deepEqual(await res.json(), { error: 'out_of_credits', need: 25, left: 3 });
  assert.ok(!w.calls.some((c) => c.includes('anthropic') || c.includes('report_charge') || c.includes('report_claim')));
  assert.equal(w.st.row.status, 'new');
  const cap = world({ credits: 'limit' });
  const rc = await withFetch(cap, () => cap.ask()); assert.equal(rc.status, 429); assert.equal((await rc.json()).error, 'daily_limit');
  const nosign = world({ credits: 'sign_in' });
  assert.equal((await withFetch(nosign, () => nosign.ask())).status, 401);
});

test('the credits are gone while the report is made: not delivered, not charged, nothing the founder can read', async () => {
  const w = world({ charge: 'out' });
  const body = await withFetch(w, async () => (await w.ask()).json());
  assert.deepEqual(body, { error: 'out_of_credits' });      // the slow part has started: the error travels in the body (keep_open.js)
  assert.equal(w.st.charges, 0); assert.equal(w.st.row.status, 'failed');
  assert.equal(w.st.row.result.research, undefined); assert.equal(w.st.row.result.firms, undefined);
  assert.ok(!('draft' in w.st.row.result.job));                          // no draft before a charge: the founder can read their own row
  assert.equal(w.st.row.result.job.fail.code, 'out_of_credits');
});

test('a part that fails is tried once more: the search fails once and the report is made, with one charge', async () => {
  const w = world({ searchFail: 1 });
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.equal(w.st.searchTries, 2); assert.ok(r.report && r.report.research); assert.equal(w.st.charges, 1);
  const m = world({ mainFail: 1 });
  const rm = await withFetch(m, async () => (await m.ask()).json());
  assert.equal(m.st.mainTries, 2); assert.ok(rm.report); assert.equal(m.st.charges, 1);
});

test('a part that fails twice: no charge, no partial report, and the page is told which screen fits', async () => {
  const w = world({ searchFail: 5 });
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.equal(w.st.searchTries, 2);                                     // once, then one retry, then stop
  assert.equal(r.error, 'model_529'); assert.equal(w.st.charges, 0); assert.equal(w.st.row.status, 'failed');
  assert.equal(w.st.row.result.research, undefined); assert.equal(w.st.row.result.firms, undefined);   // the reading is not left behind
  assert.deepEqual(w.st.row.result.job.fail, { code: 'model_529', screen: 'still_working', paid: false });
  const d = world({ mainFail: 5 });
  const rd = await withFetch(d, async () => (await d.ask()).json());
  assert.equal(d.st.mainTries, 2); assert.equal(d.st.charges, 0); assert.equal(rd.error, 'model_529');
});

test('charged, then a quick step breaks: the draft is saved, and pressing again finishes with no second charge, no credit check, no model', async () => {
  const w = world({ quickFail: true });
  const first = await withFetch(w, async () => (await w.ask()).json());
  assert.deepEqual(first, { error: 'unfinished', paid: true });
  assert.equal(w.st.charges, 1); assert.equal(w.st.row.status, 'failed');
  assert.ok(draftOf(w.st.row), 'the draft is on the row');
  assert.deepEqual(w.st.row.result.job.fail, { code: 'unfinished', screen: 'still_working', paid: true }); assert.equal(w.st.row.status, 'failed');
  w.st.quickFail = false; w.calls.length = 0;
  const second = await withFetch(w, async () => (await w.ask()).json());
  assert.ok(second.report && second.report.research, JSON.stringify(second).slice(0, 200));
  assert.equal(w.st.charges, 1);                                         // still one
  assert.ok(!w.calls.some((c) => c.includes('anthropic') || c.includes('report_credits_ok') || c.includes('report_charge') || c.endsWith('/v2_ready_firms_v3')));
  assert.equal(second.report.research.finished_later, true); assert.equal(w.st.row.status, 'done');
});

test('a run that is alive is not started twice; a saved report is opened, never made twice; an old-path report stays on the old path', async () => {
  const live = world({ claim: false, status: 'working', result: { job: { kind: 'full', stage: 'research' } } });
  const r = await withFetch(live, async () => (await live.ask()).json());
  assert.equal(r.running, true); assert.equal(r.job.stage, 'research');
  assert.ok(!live.calls.some((c) => c.includes('anthropic') || c.includes('report_charge')));
  const done = world({ status: 'done', result: { v: 3, firms: [], research: {}, job: { kind: 'full', stage: 'done' } } });
  const rd = await withFetch(done, async () => (await done.ask()).json());
  assert.ok(rd.report && !done.calls.some((c) => c.includes('anthropic') || c.includes('report_c')));
  const old = world({ status: 'done', result: { v: 3, firms: [], scores: { deck: 5 } } });
  const ro = await withFetch(old, () => old.ask());
  assert.equal(ro.status, 409); assert.equal((await ro.json()).error, 'old_report');
});

test('the private switch, the visitor, and the report row: unknown to anyone who should not use it', async () => {
  const off = world({ env: { REPORT_ONE: 'off' } });
  assert.equal((await withFetch(off, () => off.ask())).status, 404); assert.equal(off.calls.length, 0);                    // off: no database call at all
  const list = world({ env: { REPORT_ONE: 'pm@invented.test, founder@invented.test' } });
  assert.ok((await withFetch(list, async () => (await list.ask()).json())).report);                                       // on the list
  const out = world({ env: { REPORT_ONE: 'pm@invented.test' } });
  assert.equal((await withFetch(out, () => out.ask())).status, 404); assert.ok(!out.calls.some((c) => c.includes('anthropic') || c.includes('report_')));   // not on the list
  const other = world(); other.st.row.deck_path = 'u2/a.pdf';
  assert.equal((await withFetch(other, () => other.ask())).status, 404);                                                  // someone else's deck
  const bad = world();
  assert.equal((await withFetch(bad, () => bad.ask({ id: 'nope' }))).status, 400);
  assert.deepEqual([switchState({}).everyone, switchState({ REPORT_ONE: 'off' }).on, switchState({ REPORT_ONE: 'on' }).everyone, mayUse({ on: true, emails: ['a@b.c'] }, { email: 'A@B.C' })], [true, false, true, true]);
});

test('progress: the seven lines, the stage each stage covers, and only counts that were really read', () => {
  assert.equal(LINES.length, 7);
  assert.equal(POINTS, CHECKLIST.length); assert.equal(POINTS, 217);                  // the real size of the list the model answers against
  const r = progress('reading'), m = progress('matching', {}), x = progress('research', { firms: 38 });
  assert.deepEqual(r.lines.map((l) => l.state), ['now', 'now', 'now', 'wait', 'wait', 'wait', 'wait']);
  assert.deepEqual(m.lines.map((l) => l.state), ['done', 'done', 'done', 'now', 'now', 'wait', 'wait']);
  assert.deepEqual(x.lines.map((l) => l.state), ['done', 'done', 'done', 'done', 'done', 'now', 'wait']);
  assert.deepEqual(progress('writing').lines.map((l) => l.state).slice(5), ['done', 'now']);
  assert.ok(progress('done').lines.every((l) => l.state === 'done'));
  assert.equal(r.counts.firms, null); assert.equal(m.counts.firms, null); assert.equal(x.counts.firms, 38);      // never a number nobody read
  assert.ok(!('deals' in r.counts));                                                                           // no deals count: the PM has to say which one
});

test('progress is written while the job runs, and holds no part of the report', async () => {
  const w = world();
  await withFetch(w, async () => (await w.ask()).json());
  assert.deepEqual(w.st.progress.map((p) => p.stage).filter(Boolean), ['reading', 'matching', 'research', 'writing']);
  const text = JSON.stringify(w.st.progress.filter((p) => !p.draft));
  assert.ok(!/Widgetly|A Fund|Invented Co/.test(text));                  // progress carries stage, lines and counts only
  assert.ok(w.st.progress.some((p) => p.draft)); assert.equal(w.st.draftAfterCharge, true);          // the draft is written only once the charge is made
});

test('the fixed sizes: 5 competitors at most, 3 who tried before at most, each with one of three statuses and a source', () => {
  const comps = Array.from({ length: 7 }, (_, i) => ({ name: 'C' + i }));
  const tried = [
    { name: 'T1', outcome: 'Shut down', src: 'https://s.example/1' }, { name: 'T2', outcome: 'Acquired', src: 'https://s.example/2' },
    { name: 'T3', outcome: 'Changed direction', src: 'https://s.example/3' }, { name: 'T4', outcome: 'Acquired', src: 'https://s.example/4' },
    { name: 'T5', outcome: '', src: 'https://s.example/5' }, { name: 'T6', outcome: 'Shut down', src: '' }];
  const r = limitResearch({ competitors: comps, competitors_more: 2, tried });
  assert.equal(r.competitors.length, 5); assert.equal(r.competitors_more, 0);
  assert.deepEqual(r.tried.map((t) => [t.name, t.status]), [['T1', 'Shut down'], ['T2', 'Acquired'], ['T3', 'Changed direction']]);
  assert.deepEqual(r.limits, { competitors: 5, tried: 3, competitors_cut: 4, tried_cut: 1, tried_no_status: 2 });
  assert.deepEqual(limitResearch({ competitors: [], tried: [] }).tried, []);
});

test('failing clean: which screen, which errors are tried again, and the retry helper', async () => {
  assert.equal(failScreen('deck_missing'), 'could_not_read'); assert.equal(failScreen('model_answer_unreadable'), 'could_not_read'); assert.equal(failScreen('model_400'), 'could_not_read');
  assert.equal(failScreen('model_529'), 'still_working'); assert.equal(failScreen('model_unreachable'), 'still_working'); assert.equal(failScreen('unfinished'), 'still_working');
  assert.deepEqual(['model_529', 'model_429', 'model_unreachable', 'model_answer_unreadable'].map(retryable), [true, true, true, true]);
  assert.deepEqual(['model_400: bad pdf', 'model_401', 'model_no_credit: credit balance is too low', 'model_403'].map(retryable), [false, false, false, false]);
  let n = 0; const got = await once(async () => (++n === 1 ? { error: 'model_529' } : { value: 1 }), 0);
  assert.equal(n, 2); assert.equal(got.value, 1); assert.equal(got.retried, true);
  n = 0; const stop = await once(async () => { n++; return { error: 'model_400: no' }; }, 0);
  assert.equal(n, 1); assert.equal(stop.error, 'model_400: no');
  n = 0; const twice = await once(async () => { n++; return { error: 'model_529' }; }, 0);
  assert.equal(n, 2); assert.equal(twice.error, 'model_529');
});

test('the copies of the model calls still match the originals (the old files are live and are not imported)', () => {
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  const copy = read('./model.js'), ready = read('../ready.js'), research = read('../research.js');
  // one function's text, found by its name and cut at the brace that closes it, comments and spacing ignored
  const fn = (src, name) => {
    const at = src.search(new RegExp(`(^|\\n)(export )?async function ${name}\\(`)); assert.ok(at >= 0, name);
    const open = src.indexOf('{', src.indexOf(')', src.indexOf(name, at)) );
    let depth = 0, i = open;
    for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
    return src.slice(src.indexOf('async function', at), i + 1).replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
  };
  assert.equal(fn(copy, 'askClaude'), fn(ready, 'askClaude'));
  assert.equal(fn(copy, 'askGemini'), fn(ready, 'askGemini'));
  assert.equal(fn(copy, 'searchWeb').replace('searchWeb', 'search'), fn(research, 'search'));
});

test('the SQL: additive, closed to visitors, one charge per report, 30 per day across all three kinds', () => {
  const sql = fs.readFileSync(new URL('../../../../supabase/migrations/20261203000000_report_one_credits.sql', import.meta.url), 'utf8');
  for (const bad of ['drop function', 'drop table', 'alter table', 'delete from', 'truncate']) assert.ok(!sql.toLowerCase().includes(bad), bad);
  assert.ok(!/update public\.(check_balances|credit_log)/i.test(sql.replace(/update check_balances set paid_left/g, '')));
  assert.equal((sql.match(/kind in \('report', 'research', 'full'\)/g) || []).length, 2);
  assert.ok(/revoke all on function public\.report_credits_ok\(\)[^;]*from public, anon/.test(sql));
  for (const old of ['create or replace function public.ready_credits_ok', 'create or replace function public.ready_charge', 'create or replace function public._balance', 'function public.mi_list', 'function public.ready_picks_save', 'function public.ready_picks_open']) assert.ok(!sql.includes(old), old);
});

test('the founders lookup: the question names the LinkedIn; only sourced rows with a fixed outcome survive; no amount is made up', async () => {
  const { founderNote, foundersBefore } = await import('./job.js');
  assert.match(founderNote('https://www.linkedin.com/in/ann-lee/'), /founders_before/); assert.match(founderNote('https://www.linkedin.com/in/ann-lee/'), /linkedin\.com\/in\/ann-lee/);
  assert.ok(!/linkedin\.com/.test(founderNote('')));
  const seen = new Set(['https://news.io/oldco']), check = (src, name, s) => (s.has(src) ? src : '');
  const got = foundersBefore({ founders_before: [
    { founder: 'Ann Lee', company: 'OldCo', outcome: 'acquired', what: 'BigCo acquired OldCo in 2023 for $100M.', amount: '$100M', source: 'https://news.io/oldco' },
    { founder: 'Ann Lee', company: 'OldCo', outcome: 'Acquired', what: 'again', amount: '', source: 'https://news.io/oldco' },                 // the same company twice
    { founder: 'Ann Lee', company: 'Ghost', outcome: 'Acquired', what: 'no page', amount: '$5M', source: 'https://not.returned/x' },            // the search never returned this page
    { founder: 'Ann Lee', company: 'Vague', outcome: 'Did well', what: 'x', amount: '', source: 'https://news.io/oldco' },                    // not one of the outcomes
    { founder: 'Ann Lee', company: 'Words', outcome: 'Shut down', what: 'Closed.', amount: 'a lot', source: 'https://news.io/oldco' }] }, seen, check);
  assert.deepEqual(got, [{ founder: 'Ann Lee', company: 'OldCo', outcome: 'Acquired', what: 'BigCo acquired OldCo in 2023 for $100M.', amount: '$100M', src: 'https://news.io/oldco' },
    { founder: 'Ann Lee', company: 'Words', outcome: 'Shut down', what: 'Closed.', amount: '', src: 'https://news.io/oldco' }]);
  assert.deepEqual(foundersBefore({}, seen, check), []);
});

// ---- the research bot path (DECK_ENGINE_BOT, _report/bot.js) ----------------------------------------------------------------
// The research bot gives the same answers the model calls give; the rest of the run is the same code.
const BOT_ENV = { DECK_ENGINE_BOT: 'founder@invented.test' };
const RECORD_ANSWERS = () => ({
  reading: { ...MAIN, record: 'Slide 1: Invented Co makes widgets for cows.' },
  sectors: { sectors: [{ name: 'Media', why: 'Slide 2: a content app.' }] },
  research: JSON.parse(CONTENT[CONTENT.length - 1].text),
  pages_seen: CONTENT[2].content.map((r) => ({ url: r.url, title: r.title })),
  searches: 4,
});
function botWorld(o = {}) {
  const w = world({ ...o, env: { ...BOT_ENV, ...(o.env || {}) } });
  const inner = w.fetchStub;
  w.st.queue = o.queue || { status: 'queued', job_id: 'j1', new: true };
  w.st.pings = [];
  w.fetchStub = async (url, opt = {}) => {
    const u = String(url), body = opt.body ? JSON.parse(opt.body) : null;
    if (u.includes('/rpc/report_bot_queue')) { w.calls.push('/rest/v1/rpc/report_bot_queue'); w.st.queued = body; return ok(w.st.queue); }
    if (u.includes('/rpc/report_bot_claim')) { w.calls.push('/rest/v1/rpc/report_bot_claim'); w.st.row.status = 'working'; w.st.row.result = { ...(w.st.row.result || {}), job: { v: 1, kind: 'full', bot: 'finishing' } }; return ok(o.botClaim !== false); }
    if (u.includes('/rpc/report_bot_fallback')) { w.calls.push('/rest/v1/rpc/report_bot_fallback'); w.st.row.status = 'working'; return ok(o.fallbackClaim !== false); }
    if (u.startsWith('https://hook.example')) { w.st.pings.push({ body: JSON.parse(opt.body), sig: opt.headers['x-regretamin-signature'] || null }); return ok({}); }
    return inner(url, opt);
  };
  return w;
}

test('the switch: only e-mails listed in DECK_ENGINE_BOT go to the bot; empty or unset = the API for everyone', () => {
  const me = { email: 'Founder@Invented.test' };
  assert.equal(botFor({}, me), false);
  assert.equal(botFor({ DECK_ENGINE_BOT: '' }, me), false);
  assert.equal(botFor({ DECK_ENGINE_BOT: 'on' }, me), false);
  assert.equal(botFor({ DECK_ENGINE_BOT: 'all' }, me), false);
  assert.equal(botFor({ DECK_ENGINE_BOT: 'pm@invented.test' }, me), false);
  assert.equal(botFor({ DECK_ENGINE_BOT: 'pm@invented.test, founder@invented.test' }, me), true);
  assert.equal(botFor({ DECK_ENGINE_BOT: 'founder@invented.test' }, {}), false);
});

test('bot path, first press: a job is queued with the exact questions, the webhook is pinged (signed), nothing is charged, no model is called', async () => {
  const w = botWorld({ env: { DECK_BOT_WEBHOOK_URL: 'https://hook.example/x', DECK_BOT_WEBHOOK_SECRET: 's3cret', SCORE_RULES: 'founder@invented.test' } });
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.equal(r.running, true);
  assert.equal(r.job.stage, 'reading');
  assert.equal(w.st.pings.length, 1);
  const p = w.st.pings[0];
  assert.equal(p.body.event, 'deck_job'); assert.equal(p.body.job_id, 'j1'); assert.equal(p.body.report_id, ID);
  assert.equal(p.sig, `sha256=${await signBody('s3cret', JSON.stringify(p.body))}`);
  const pr = w.st.queued.p_prompts;
  assert.equal(pr.score_rules, 5);
  assert.equal(pr.reading_system, systemPrompt({ rules: 5 }));
  assert.equal(pr.sector_system, sectorPrompt());
  assert.ok(pr.research_note.includes('founder_facts') && pr.research_note.includes('founders_before'));
  assert.ok(pr.reading_ask.includes('Review this deck'));
  assert.ok(!w.calls.some((c) => c.includes('anthropic') || c.includes('report_charge') || c.includes('report_claim')));
  assert.ok(idx(w.calls, 'report_credits_ok') < idx(w.calls, 'report_bot_queue'));   // the credit check still comes first
});

test('bot path, a second press while the bot works: no second ping; no webhook set: just queued', async () => {
  const w = botWorld({ queue: { status: 'working', job_id: 'j1', new: false }, env: { DECK_BOT_WEBHOOK_URL: 'https://hook.example/x' } });
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.equal(r.running, true); assert.deepEqual(w.st.pings, []);
  const w2 = botWorld();
  const r2 = await withFetch(w2, async () => (await w2.ask()).json());
  assert.equal(r2.running, true); assert.deepEqual(w2.st.pings, []);
});

test('bot path, answered: the report is made from the bot\'s answers with the same code, charged once; only the "You have" call goes to the API', async () => {
  const w = botWorld({ queue: { status: 'answered', job_id: 'j1', answers: RECORD_ANSWERS() } });
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.ok(r.report && r.report.research, JSON.stringify(r).slice(0, 300));
  assert.equal(w.st.row.status, 'done'); assert.equal(w.st.charges, 1);
  const a = world();
  const api = await withFetch(a, async () => (await a.ask()).json());
  const apiCalls = a.calls.filter((c) => c.includes('anthropic')).length, botCalls = w.calls.filter((c) => c.includes('anthropic')).length;
  assert.ok(apiCalls > botCalls);
  assert.equal(botCalls, r.report.research.match ? 1 : 0);   // the small match call only
  assert.equal(r.report.research.competitors[0].name, 'Widgetly');
  assert.equal(w.st.row.model, 'grok-bot');
  // the same report as the API path for the same answers
  assert.deepEqual(r.report.company, api.report.company);
  assert.deepEqual(r.report.scores, api.report.scores);
  assert.deepEqual(r.report.firms.map((f) => f.slug), api.report.firms.map((f) => f.slug));
  assert.deepEqual(r.report.research.competitors.map((c) => c.name), api.report.research.competitors.map((c) => c.name));
});

test('bot path: a research row whose source the bot did not open is dropped, as with the API search', async () => {
  const ans = RECORD_ANSWERS(); ans.pages_seen = ans.pages_seen.filter((p) => !/widgetly/.test(p.url));
  const w = botWorld({ queue: { status: 'answered', job_id: 'j1', answers: ans } });
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.ok(!r.report.research.competitors.some((c) => c.name === 'Widgetly'));
});

test('bot path, fallback (the bot failed or took over 15 minutes): the API makes the report, once', async () => {
  const w = botWorld({ queue: { status: 'fallback', job_id: 'j1' }, env: { DECK_BOT_WEBHOOK_URL: 'https://hook.example/x' } });
  const r = await withFetch(w, async () => (await w.ask()).json());
  assert.ok(r.report, JSON.stringify(r).slice(0, 300));
  assert.ok(w.calls.some((c) => c.includes('report_bot_fallback')));
  assert.ok(w.calls.some((c) => c.includes('anthropic')));
  assert.notEqual(w.st.row.model, 'grok-bot');
  assert.deepEqual(w.st.pings, []);
  // a second press while that API run is alive: the progress, no second run
  const busy = botWorld({ queue: { status: 'fallback', job_id: 'j1' }, fallbackClaim: false, claim: false });
  const r2 = await withFetch(busy, async () => (await busy.ask()).json());
  assert.equal(r2.running, true); assert.ok(!busy.calls.some((c) => c.includes('anthropic')));
});

test('accounts not in DECK_ENGINE_BOT: exactly the API path, the bot functions are never called', async () => {
  for (const env of [{}, { DECK_ENGINE_BOT: '' }, { DECK_ENGINE_BOT: 'malytskyyo@gmail.com' }]) {
    const w = world({ env });
    const r = await withFetch(w, async () => (await w.ask()).json());
    assert.ok(r.report);
    assert.ok(!w.calls.some((c) => c.includes('report_bot_')));
    assert.ok(w.calls.some((c) => c.includes('anthropic')));
  }
});
