import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyPost as onRequestPost } from '../ready.js';

// A dry run of /api/ready with stand-ins for the database and the model.
function world({ geo, credits = 'ok', charge = 'ok', v3 = null }) {
  const calls = [], state = { row: { id: 'x', deck_path: 'u1/a.pdf', linkedin: null, note: null, status: 'new', result: null } };
  const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  const fetchStub = async (url, opt = {}) => {
    const u = String(url); calls.push(u.replace(/\?.*/, '').replace('https://db.example', ''));
    if (u.includes('/auth/v1/user')) return ok({ id: 'u1' });
    if (u.includes('/rest/v1/ready_reports') && (opt.method || 'GET') === 'GET') return ok([state.row]);
    if (u.includes('/rest/v1/ready_reports') && opt.method === 'PATCH') { Object.assign(state.row, JSON.parse(opt.body)); return new Response(null, { status: 204 }); }
    if (u.includes('/rpc/ready_credits_ok')) { state.gate = JSON.parse(opt.body); return ok({ status: credits, need: 10, left: 4 }); }
    if (u.includes('/rpc/ready_charge')) { state.charged = JSON.parse(opt.body); return ok({ status: charge }); }
    if (u.includes('/storage/v1/object/sign/')) return ok({ signedURL: '/object/sign/decks/u1/a.pdf?token=t' });
    if (u.includes('api.anthropic.com') && /narrow sectors it belongs to/.test(JSON.parse(opt.body).system)) { state.sectorCalls = (state.sectorCalls || 0) + 1; return state.sectorAnswer === 'fail' ? new Response('{"error":"overloaded"}', { status: 529 }) : ok({ content: [{ type: 'text', text: JSON.stringify(state.sectorAnswer || { sectors: [{ name: 'Media', why: 'Slide 2: a content app.' }, { name: 'Nonsense' }] }) }], usage: { input_tokens: 5, output_tokens: 5 } }); }
    if (u.includes('api.anthropic.com')) return ok({ content: [{ type: 'text', text: JSON.stringify({ company: { name: 'Obimy', stage: 'Seed', sector: 'Consumer', country: 'ua' }, flags: [{ n: 4, level: 'red', fix_by: 'words' }] }) }], usage: { input_tokens: 10, output_tokens: 5 } });
    if (u.includes('/rpc/v2_ready_firms_v3')) { state.v3Args = JSON.parse(opt.body); return v3 ? ok(v3) : new Response('{"message":"no such function"}', { status: 404 }); }
    if (u.includes('/rpc/ready_picks_save')) { state.picks = JSON.parse(opt.body); state.chargedBeforePicks = !!state.charged; return ok({ status: 'ok', logged: 2 }); }
    if (u.includes('/rpc/v2_ready_firms_geo')) { state.geoArgs = JSON.parse(opt.body); return geo ? ok({ firms: [{ slug: 'ta', name: 'TA Ventures', fit: 0, n90: 1, geo: 'country', n_country: 2 }], then: [], country: state.geoArgs.p_country }) : new Response('{"code":"PGRST202"}', { status: 404 }); }
    if (u.includes('/rpc/v2_ready_firms')) return ok({ firms: [{ slug: 'old', name: 'Old Fund', fit: 2, n90: 1 }], then: [] });
    throw new Error('unexpected ' + u);
  };
  const ask = (body) => onRequestPost({ env: { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k' },
    request: new Request('https://site.example/api/ready', { method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify({ id: '11111111-1111-1111-1111-111111111111', ...body }) }) });
  return { calls, state, fetchStub, ask };
}

test('firms are picked for the country the deck shows; the older pick answers when the new one is not there', async () => {
  const real = globalThis.fetch;
  try {
    const a = world({ geo: true }); globalThis.fetch = a.fetchStub;
    const ra = await (await a.ask({})).json();
    assert.equal(a.state.geoArgs.p_country, 'UA'); assert.deepEqual(ra.report.firms.map((f) => f.slug), ['ta']); assert.equal(ra.report.company.country, 'UA');
    const b = world({ geo: false }); globalThis.fetch = b.fetchStub;
    const rb = await (await b.ask({})).json();
    assert.deepEqual(rb.report.firms.map((f) => f.slug), ['old']);   // the database function is missing: the report still gets its firms
  } finally { globalThis.fetch = real; }
});

test('a founder who says where they are based gets the firms picked again, and nothing else changes', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true }); globalThis.fetch = w.fetchStub;
    w.state.row = { ...w.state.row, status: 'done', result: { v: 2, company: { name: 'Obimy', stage: 'Seed', sector: 'Consumer', country: null }, scores: { deck: 5 }, verdict: 'Fix 1 thing first.', reds: [{ n: 4 }], firms: [{ slug: 'old' }], then: [] } };
    const r = await (await w.ask({ country: 'ua' })).json();
    assert.equal(w.state.geoArgs.p_country, 'UA');
    assert.deepEqual(r.report.firms.map((f) => f.slug), ['ta']); assert.equal(r.report.company.country, 'UA'); assert.equal(r.report.verdict, 'Fix 1 thing first.');
    assert.equal(w.state.row.result.company.country_from, 'founder');          // saved
    assert.ok(!w.calls.some((c) => c.includes('anthropic')));                    // the deck is not read again
    w.state.row.result.research = { v: 2 };
    const again = await (await w.ask({ country: 'us' })).json();
    assert.equal(again.report.company.country, 'UA');                           // once the research is made the firms stay
  } finally { globalThis.fetch = real; }
});

test('a report costs 10 credits: checked before the model, taken after, and a refusal costs nothing', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true }); globalThis.fetch = w.fetchStub;
    const r = await (await w.ask({})).json();
    assert.deepEqual(w.state.gate, { p_kind: 'report' });                                   // asked before the deck is read
    assert.deepEqual(w.state.charged, { p_report: '11111111-1111-1111-1111-111111111111', p_kind: 'report' });
    assert.ok(w.calls.findIndex((c) => c.includes('ready_credits_ok')) < w.calls.findIndex((c) => c.includes('anthropic')));
    assert.ok(w.calls.findIndex((c) => c.includes('anthropic')) < w.calls.findIndex((c) => c.includes('ready_charge')));
    assert.ok(r.report && w.state.row.status === 'done');

    const poor = world({ geo: true, credits: 'out' }); globalThis.fetch = poor.fetchStub;
    const res = await poor.ask({});
    assert.equal(res.status, 402); assert.deepEqual(await res.json(), { error: 'out_of_credits', need: 10, left: 4 });
    assert.ok(!poor.calls.some((c) => c.includes('anthropic') || c.includes('ready_charge')));   // the model is not asked, nothing taken
    assert.equal(poor.state.row.status, 'new');

    const cap = world({ geo: true, credits: 'limit' }); globalThis.fetch = cap.fetchStub;
    const rc = await cap.ask({}); assert.equal(rc.status, 429); assert.equal((await rc.json()).error, 'daily_limit');

    const late = world({ geo: true, charge: 'out' }); globalThis.fetch = late.fetchStub;      // credits gone while the report was made
    const rl = await late.ask({});
    assert.equal(rl.status, 200); assert.equal((await rl.json()).error, 'out_of_credits');   // the slow part has started: the error travels in the body (keep_open.js)
    assert.equal(late.state.row.status, 'failed'); assert.ok(!late.state.row.result);          // not delivered, not saved as done

    const done = world({ geo: true }); done.state.row = { ...done.state.row, status: 'done', result: { v: 2, company: {}, firms: [] } }; globalThis.fetch = done.fetchStub;
    await done.ask({});
    assert.ok(!done.calls.some((c) => c.includes('ready_credits_ok') || c.includes('ready_charge'))); // reopening a finished report is free
  } finally { globalThis.fetch = real; }
});

test('Claude is asked first; Gemini is only the spare', async () => {
  const real = globalThis.fetch;
  const run = async (claudeFails) => {
    const w = world({ geo: true }); const seen = [];
    globalThis.fetch = async (url, opt) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) { seen.push('gemini'); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ company: { name: 'Obimy', stage: 'Seed', sector: 'Consumer' }, flags: [] }) }] } }], usageMetadata: {} }), { status: 200, headers: { 'content-type': 'application/json' } }); }
      if (u.includes('api.anthropic.com')) { seen.push('claude'); if (claudeFails) return new Response('{"error":{"message":"overloaded"}}', { status: 529 }); }
      return w.fetchStub(url, opt);
    };
    const res = await onRequestPost({ env: { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k', GEMINI_API_KEY: 'g' },
      request: new Request('https://site.example/api/ready', { method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify({ id: '11111111-1111-1111-1111-111111111111' }) }) });
    await res.text();   // the slow part runs while the answer is read (keep_open.js)
    return { seen, status: res.status };
  };
  try {
    // each maker is asked twice: the sector reading (its own call, 28 Nov) and the main reading
    const a = await run(false); assert.deepEqual(a.seen, ['claude', 'claude']); assert.equal(a.status, 200);        // Gemini is not even asked
    const b = await run(true); assert.deepEqual(b.seen, ['claude', 'claude', 'gemini', 'gemini']);                 // the spare answers both when Claude fails
  } finally { globalThis.fetch = real; }
});

// Firm suggestions, step 1: the new picker answers; its firms are put in slots, the report carries v: 3, and the log is written.
const V3 = { v: 3, stage: 'Seed', decks_30d: 0, ask_rounds: null, latest: [], firms: [
  { slug: 'a', name: 'A Fund', match: 'narrow', score: 50, sectors: ['Consumer'], n24: 10, n24_sector: 6, n12: 5, stage_pct: 40, ever: true, apply: 'https://a.example/apply' },
  { slug: 'b', name: 'B Fund', match: 'narrow', score: 30, sectors: ['Consumer'], n24: 10, n24_sector: 3, n12: 4, ever: true },
  { slug: 'w', name: 'W Fund', match: 'wider', score: 20, sectors: [], n24: 10, n24_sector: 2, n12: 3, ever: true }] };
test('the new picker: 2 firms in the report, the rest stored privately after the charge; the old picks are not asked', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true, v3: V3 }); globalThis.fetch = w.fetchStub;
    const r = await (await w.ask({})).json();
    assert.equal(r.report.v, 3);
    assert.equal(w.state.v3Args.p_country, 'UA'); assert.deepEqual(w.state.v3Args.p_competitors, []);
    // the paid split: the report (and what is saved where the founder can read it) holds 2 firms and the count of the rest
    assert.deepEqual(r.report.firms.map((f) => [f.slug, f.tier, f.match]), [['a', 'aim', 'narrow'], ['b', 'aim', 'narrow']]);
    assert.equal(r.report.firms_more, 1);
    assert.ok(!JSON.stringify(w.state.row.result).includes('W Fund'));             // the hidden firm is not in the saved report
    assert.deepEqual(w.state.picks.p_picks.firms.map((f) => f.slug), ['a', 'b', 'w']);   // all of them go to the private store
    assert.equal(w.state.chargedBeforePicks, true);                                // stored only once the report is charged
    assert.equal(r.report.next.kind, 'fix');                                         // a red flag on the ask: not ready
    assert.ok(r.report.read && r.report.read.story !== undefined);
    assert.ok(!w.calls.some((c) => c.includes('v2_ready_firms_geo')));
  } finally { globalThis.fetch = real; }
});
test('when the new picker fails, the older picks answer and nothing is logged', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true }); globalThis.fetch = w.fetchStub;
    const r = await (await w.ask({})).json();
    assert.deepEqual(r.report.firms.map((f) => f.slug), ['ta']); assert.notEqual(r.report.v, 3); assert.equal(w.state.picks, undefined);
  } finally { globalThis.fetch = real; }
});

test('sectors come from their own call (checked against the list), and the report records it', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true, v3: V3 }); globalThis.fetch = w.fetchStub;
    const r = await (await w.ask({})).json();
    assert.equal(w.state.sectorCalls, 1);
    assert.deepEqual(r.report.company.sectors, ['Media']);                                   // "Nonsense" was dropped
    assert.deepEqual(w.state.v3Args.p_sectors, ['Media']);
    assert.equal(r.report.sectors_read.source, 'sector_call');
    assert.deepEqual(r.report.sectors_read.reasons, [{ name: 'Media', why: 'Slide 2: a content app.' }]);
    assert.deepEqual(r.report.sectors_read.dropped, ['Nonsense']);
    assert.deepEqual(r.report.picker, { used: 'new', tries: 1 });
  } finally { globalThis.fetch = real; }
});
test('the sector call fails or answers nothing from the list: the main reading is used and recorded', async () => {
  const real = globalThis.fetch;
  try {
    for (const bad of ['fail', { sectors: [] }, { sectors: [{ name: 'Underwater' }] }]) {
      const w = world({ geo: true, v3: V3 }); w.state.sectorAnswer = bad; globalThis.fetch = w.fetchStub;
      const r = await (await w.ask({})).json();
      assert.equal(r.report.sectors_read.source, 'main_reading');
      assert.ok(r.report.sectors_read.reason);
      assert.equal(r.report.v, 3);                                                          // the report is still made
    }
  } finally { globalThis.fetch = real; }
});
test('the old picker answering is recorded on the report, with the reason', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true }); globalThis.fetch = w.fetchStub;
    const r = await (await w.ask({})).json();
    assert.equal(r.report.picker.used, 'old'); assert.match(r.report.picker.reason, /v2_ready_firms_v3 try 1: 404/); assert.equal(r.report.picker.tries, 1);   // not a time-out: no retry
  } finally { globalThis.fetch = real; }
});

test('the picker times out twice and answers on the third try: the new picks are used and the tries are recorded', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true, v3: V3 }); let n = 0;
    globalThis.fetch = async (url, opt) => {
      if (String(url).includes('/rpc/v2_ready_firms_v3') && ++n < 3) return new Response('{"code":"57014","message":"canceling statement due to statement timeout"}', { status: 500 });
      return w.fetchStub(url, opt);
    };
    const r = await (await w.ask({})).json();
    assert.equal(r.report.picker.used, 'new'); assert.equal(r.report.picker.tries, 3); assert.equal(r.report.picker.misses.length, 2);
  } finally { globalThis.fetch = real; }
});
test('three time-outs: the old picks answer, and the report says it took three tries', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true, v3: V3 });
    globalThis.fetch = async (url, opt) => (String(url).includes('/rpc/v2_ready_firms_v3')
      ? new Response('{"code":"57014","message":"canceling statement due to statement timeout"}', { status: 500 }) : w.fetchStub(url, opt));
    const r = await (await w.ask({})).json();
    assert.equal(r.report.picker.used, 'old'); assert.equal(r.report.picker.tries, 3); assert.match(r.report.picker.reason, /try 3/);
  } finally { globalThis.fetch = real; }
});
test('the main reading keeps the deck\'s full record on the report, uncut', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true, v3: V3 }); globalThis.fetch = w.fetchStub;
    const r = await (await w.ask({})).json();
    assert.equal(typeof r.report.record, 'string');
  } finally { globalThis.fetch = real; }
});

// 30 Nov: Cloudflare cuts a request that sends nothing for ~100 seconds, and the reading was stopped mid-way with no "failed".
test('the slow part starts answering at once, keeps the line open, and ends with the report', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true }); let release;
    const gate = new Promise((ok) => { release = ok; });
    globalThis.fetch = async (url, opt) => { if (String(url).includes('api.anthropic.com')) await gate; return w.fetchStub(url, opt); };
    const res = await w.ask({});                                   // returned while the model is still "reading"
    assert.equal(res.status, 200);
    const reader = res.body.getReader();
    const first = await reader.read();
    assert.equal(new TextDecoder().decode(first.value), ' ');      // bytes go out before the model answers
    assert.equal(w.state.row.status, 'working');
    release();
    let text = ' ';
    for (;;) { const { done, value } = await reader.read(); if (done) break; text += new TextDecoder().decode(value); }
    const j = JSON.parse(text);                                     // spaces before the JSON are fine for response.json()
    assert.ok(j.report); assert.equal(w.state.row.status, 'done');
  } finally { globalThis.fetch = real; }
});

test('a crash in the slow part is saved as failed, not left in "working"', async () => {
  const real = globalThis.fetch;
  try {
    const w = world({ geo: true });
    globalThis.fetch = async (url, opt) => {   // the main reading comes back broken; the sector call answers as usual
      if (String(url).includes('api.anthropic.com') && !/narrow sectors it belongs to/.test(JSON.parse(opt.body).system)) return new Response('not json', { status: 200 });
      return w.fetchStub(url, opt); };
    const j = await (await w.ask({})).json();
    assert.equal(j.error, 'server_error');
    assert.equal(w.state.row.status, 'failed'); assert.match(w.state.row.error, /^server_error/);
  } finally { globalThis.fetch = real; }
});
