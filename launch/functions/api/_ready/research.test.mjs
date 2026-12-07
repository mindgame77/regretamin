import test from 'node:test';
import assert from 'node:assert/strict';
import { markLastText, researchPrompt, researchAsk, normUrl, domainOf, pagesSeen, checkSource, answerText, vetted, buildResearch, askLine, investorTips, tooOld, peersOf } from './research.js';
import { legacyPost as onRequestPost } from '../research.js';
import { competitorsToCheck } from './recheck.js';

const CONTENT = [
  { type: 'text', text: 'I will search.' },
  { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'cow collar startups' } },
  { type: 'web_search_tool_result', tool_use_id: 's1', content: [
    { type: 'web_search_result', url: 'https://www.news.example/halter-raises-100m/', title: 'Halter raises $100M Series D' },
    { type: 'web_search_result', url: 'https://nofence.no/about', title: 'About Nofence' },
    { type: 'web_search_result', url: 'https://blog.example/why-cowlar-closed', title: 'Why Cowlar closed' }] },
  { type: 'text', text: '{"competitors":[' +
    '{"name":"Halter","website":"https://www.halterhq.com/","what":"Solar collars that fence and track dairy cows","raised":"$100M Series D, 2025","backers":["Bessemer"],"your_move":"Say your collars cost a third as much and need no base station.","source":"https://news.example/halter-raises-100m","strengths":[{"what":"Collars on 300,000 cows in three countries","source":"https://news.example/halter-raises-100m"},{"what":"Invented strength","source":"https://made-up.example/x"}],"news":[{"what":"Raised a $100M Series D in 2025","source":"https://www.news.example/halter-raises-100m/"},{"what":"Bought a rival in 2024","source":"https://made-up.example/halter-buys"}]},' +
    '{"name":"Nofence","website":"nofence.no","what":"Virtual fencing for grazing animals","raised":"","backers":[],"your_move":"","source":"https://nofence.no/press/funding-2024"},' +
    '{"name":"Ghost Co","website":"ghost.example","what":"Invented","raised":"$9M","backers":["Nobody"],"your_move":"","source":"https://made-up.example/ghost"}],' +
    '"tried_before":[{"name":"Cowlar","years":"2016 to 2020","outcome":"shut down","what_happened":"Shut down after its funding ran out.","founders":["A. Founder"],"source":"https://blog.example/why-cowlar-closed"},' +
    '{"name":"Nobody Inc","years":"2010","what_happened":"Unknown.","founders":[],"source":""}]}' }];

test('addresses are compared by page, and a website becomes a bare domain', () => {
  assert.equal(normUrl('https://WWW.News.example/a/b/?utm=1#x'), 'news.example/a/b');
  assert.equal(normUrl('javascript:alert(1)'), '');
  assert.equal(domainOf('https://www.halterhq.com/about'), 'halterhq.com');
  assert.equal(domainOf('nofence.no'), 'nofence.no');
  assert.equal(domainOf('not a site'), '');
});

test('a looked-up row is kept only with a source the search really returned', () => {
  const seen = pagesSeen(CONTENT);
  assert.equal(seen.size, 3);
  assert.equal(checkSource('https://news.example/halter-raises-100m', 'Halter', seen), 'https://www.news.example/halter-raises-100m/');   // same page, written differently
  assert.equal(checkSource('https://nofence.no/press/funding-2024', 'Nofence', seen), 'https://nofence.no/about');   // another page of the same site that names the company
  assert.equal(checkSource('https://nofence.no/press/funding-2024', 'Halter', seen), '');   // same site, but it does not name this company
  assert.equal(checkSource('https://made-up.example/ghost', 'Ghost Co', seen), '');
  const rows = vetted(JSON.parse(answerText(CONTENT)), seen);
  assert.deepEqual(rows.competitors.map((c) => c.name), ['Halter', 'Nofence']);   // the invented one is gone
  assert.deepEqual(rows.tried.map((t) => t.name), ['Cowlar']);                      // the one with no source is gone
  assert.equal(rows.competitors[0].site, 'halterhq.com');
  assert.deepEqual(rows.competitors[0].news, [{ what: 'Raised a $100M Series D in 2025', src: 'https://www.news.example/halter-raises-100m/' }]);   // the news item with an invented page is gone
  assert.equal(rows.tried[0].outcome, 'Shut down');
  assert.deepEqual(rows.competitors[0].strong, [{ what: 'Collars on 300,000 cows in three countries', src: 'https://www.news.example/halter-raises-100m/' }]);
  assert.equal(rows.competitors[0].move, undefined);   // no "Your move" any more (founder, 6 Dec 2026): the answer's your_move is ignored
});

test('our data replaces looked-up funding where we hold the company, and firms that hold a competitor are not offered', () => {
  const rows = vetted(JSON.parse(answerText(CONTENT)), pagesSeen(CONTENT));
  const ours = { competitors: [{ asked: 'Halter', name: 'Halter', round: 'Series D', date: '2025-06-01', amount: 100000000, currency: 'USD', backers: [{ slug: 'bessemer-venture-partners', name: 'Bessemer Venture Partners' }], founders: 2, worked_at: ['Rocket Lab'], studied_at: ['Auckland'], built_before: [{ name: 'Farm Co', outcome: 'acquired', acquirer: 'Big Ag' }, { name: 'Other Co', outcome: 'shut_down', acquirer: null }] }],
    skip: [{ slug: 'bessemer-venture-partners', name: 'Bessemer Venture Partners', backed: ['Halter'] }], rounds: { n: 14, p25: 1325000, p50: 1500000, p75: 2012500, p90: 4265000 }, stage: 'Pre-seed', sector_known: true };
  const r = buildResearch(rows, ours, { company: { stage: 'Pre-seed', sector: 'Hardware', ask_usd: 1200000 } }, { at: '2026-11-26T22:00:00Z', searches: 6, model: 'claude-opus-5-5', tokens_in: 1, tokens_out: 2 });
  assert.deepEqual(r.competitors[0].raised, { ours: true, text: '$100M Series D', date: '2025-06-01' });
  assert.equal(r.competitors[0].backers.ours, true);
  assert.equal(r.competitors[1].raised, null);                       // nothing reported, nothing shown
  assert.deepEqual(r.competitors[1].backers, { ours: false, list: [] });
  assert.deepEqual(r.skip.map((s) => s.slug), ['bessemer-venture-partners']);
  assert.ok(!('instead' in r));   // the firms to pitch are step 4 of the report; the research does not repeat them
  assert.equal(r.rounds.n, 14);
  assert.equal(r.rounds.line, 'Your ask is below most rounds like yours. Announced rounds lean large, so the true middle is lower than $1.5M.');
  assert.equal(r.tried[0].src, 'https://blog.example/why-cowlar-closed');
  assert.equal(r.v, 2);
  assert.deepEqual(r.competitors[0].facts, [{ k: 'work', v: 'Rocket Lab', n: 'Founders worked at' }, { k: 'study', v: 'Auckland', n: 'Founders studied at' },
    { k: 'built', v: 'Farm Co', n: 'A founder built it before, acquired by Big Ag' }, { k: 'built', v: 'Other Co', n: 'A founder built it before, shut down' }]);
  assert.deepEqual(r.competitors[1].facts, []);   // a competitor we do not hold: nothing is said about its founders from our side
  assert.deepEqual(r.now, { competitors: '2 companies an investor will compare you with.', firms: '1 firm we list already holds one of your competitors.', tried: '1 company tried this before you.' });
  assert.deepEqual(r.todo, { competitors: 'Put these on your competition slide. Have your answer ready for each one.', firms: 'Take the firms that hold a competitor off your target list.',
    tried: 'Message one of these founders this week. Ask the three questions.', ask: 'Be ready to defend your number against these rounds.' });
  assert.equal(buildResearch({ competitors: [], tried: [] }, { rounds: ours.rounds }, { company: {} }, {}).todo.ask, 'Add your ask to the deck: the amount and what it pays for.');
});

test('the ask is placed in plain words, never as a forecast, and not at all on thin data', () => {
  const r = { n: 262, p25: 3e6, p50: 5e6, p75: 8.1e6, p90: 15e6 };
  assert.match(askLine(3e6, r), /at the low end of the usual range/);
  assert.match(askLine(7e6, r), /at the high end of the usual range/);
  assert.match(askLine(2e7, r), /above most rounds like yours/);
  assert.equal(askLine(null, r), 'Your deck names no ask, so we cannot place it.');
  assert.equal(askLine(3e6, { ...r, n: 3 }), '');
  assert.equal(buildResearch({ competitors: [], tried: [] }, { rounds: { n: 3 } }, {}, {}).rounds, null);
  for (const t of [3e6, 7e6, 2e7]) assert.ok(!/will|won't|cannot raise|too much|too little/i.test(askLine(t, r)));
});

test('the model is asked for sources and told what never to say', () => {
  const p = researchPrompt();
  assert.ok(/Every row needs a "source"/.test(p) && /Never invent a company, a number, a person or an address/.test(p));
  assert.ok(/Never say the startup will or will not raise money\. Never advise dropping the idea\./.test(p));
  const ask = researchAsk({ company: { name: 'HEFT', one_line: 'Collars for dairy cows', stage: 'Pre-seed', sector: 'Hardware' }, facts: [{ claim: 'Three farms pay monthly' }], competitors_named: ['Halter'] });
  assert.ok(/HEFT/.test(ask) && /Collars for dairy cows/.test(ask) && /Competitors the deck names: Halter/.test(ask) && /Three farms pay monthly/.test(ask));
});

test('the function: only the owner of a finished report, made once, saved on the report', async () => {
  const calls = [];
  let saved = null;
  const report = { v: 2, company: { name: 'HEFT', one_line: 'Collars for dairy cows', stage: 'Pre-seed', sector: 'Hardware', ask_usd: 1200000 }, facts: [], reds: [], firms: [{ slug: 'true-ventures', name: 'True Ventures' }],
    record: 'SLIDES\nSlide 1: Collars for dairy cows.' };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opt = {}) => {
    const u = String(url); calls.push(u.replace(/\?.*/, ''));
    const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/auth/v1/user')) return opt.headers.authorization === 'Bearer good' ? ok({ id: 'u1' }) : new Response('{}', { status: 401 });
    if (u.includes('/rest/v1/ready_reports') && (opt.method || 'GET') === 'GET') return ok([{ id: 'x', status: 'done', note: 'Our note.', result: saved ? { ...report, research: saved } : report }]);
    if (u.includes('/storage/v1/')) throw new Error('the research must not be sent the deck');
    if (u.includes('/rest/v1/ready_reports') && opt.method === 'PATCH') { const b = JSON.parse(opt.body); if (b.result) saved = b.result.research; return new Response(null, { status: 204 }); }
    if (u.includes('api.anthropic.com')) {
      const b = JSON.parse(opt.body);
      assert.equal(b.tools[0].type, 'web_search_20250305'); assert.equal(b.tools[0].max_uses, 25); assert.equal(b.max_tokens, 16000); assert.ok(!('temperature' in b));
      // no deck: the record and the founder's note are in the question; the stable parts carry a cache mark
      assert.equal(b.messages[0].content.length, 1); assert.equal(b.messages[0].content[0].type, 'text');
      assert.ok(b.messages[0].content[0].text.includes('The deck, as recorded slide by slide:\nSLIDES\nSlide 1: Collars'));
      assert.ok(b.messages[0].content[0].text.includes("The founder's note:\nOur note."));
      assert.deepEqual(b.messages[0].content[0].cache_control, { type: 'ephemeral' }); assert.deepEqual(b.system[0].cache_control, { type: 'ephemeral' });
      if (b.messages.length > 1) { const last = b.messages[1].content.filter((x) => x.type === 'text').pop(); if (last) assert.deepEqual(last.cache_control, { type: 'ephemeral' }); }
      if (b.messages.length === 1) return ok({ stop_reason: 'pause_turn', content: CONTENT.slice(0, 3), usage: { input_tokens: 100, output_tokens: 10, server_tool_use: { web_search_requests: 1 } } });
      assert.equal(b.messages[1].role, 'assistant'); assert.equal(b.messages[1].content.length, 3);   // the paused answer goes back unchanged
      return ok({ stop_reason: 'end_turn', content: CONTENT.slice(3), usage: { input_tokens: 200, output_tokens: 300 } });
    }
    if (u.includes('/rpc/ready_credits_ok')) { assert.deepEqual(JSON.parse(opt.body), { p_kind: 'research' }); return ok({ status: 'ok', need: 15, left: 30 }); }
    if (u.includes('/rpc/ready_charge')) { assert.deepEqual(JSON.parse(opt.body), { p_report: '11111111-1111-1111-1111-111111111111', p_kind: 'research' }); return ok({ status: 'ok' }); }
    if (u.includes('/rpc/v2_firm_signals_for')) { assert.equal(JSON.parse(opt.body).p_slug, 'true-ventures'); return ok({ signals: ['top'], deals_now: 24, led_now: 6 }); }
    if (u.includes('/rpc/v2_ready_ask_peers')) { assert.equal(JSON.parse(opt.body).p_ask, 1200000); return ok({ rounds: 9, known: 6, uni: 3, co: 3, built: 0, unis: ['Harvard'], cos: [] }); }
    if (u.includes('/rpc/v2_ready_firm_tips')) { assert.deepEqual(JSON.parse(opt.body).p_slugs, ['true-ventures']); return ok([{ slug: 'true-ventures', apply: 'https://www.trueventures.com/pitch', audience: { platform: 'X', followers: 112795, url: 'https://x.com/trueventures' }, cheque: null, deals: 24, led: 6 }]); }
    if (u.includes('/rpc/v2_ready_research')) { const b = JSON.parse(opt.body); assert.deepEqual(b.p_names, ['Halter', 'Nofence']); assert.deepEqual(b.p_domains, ['halterhq.com', 'nofence.no']); return ok({ competitors: [], skip: [], rounds: { n: 14, p25: 1325000, p50: 1500000, p75: 2012500, p90: 4265000 }, stage: 'Pre-seed', sector_known: true }); }
    throw new Error('unexpected ' + u);
  };
  const ask = (token) => onRequestPost({ env: { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k' },
    request: new Request('https://site.example/api/research', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ id: '11111111-1111-1111-1111-111111111111' }) }) });
  try {
    assert.equal((await ask('bad')).status, 401);
    const a = await (await ask('good')).json();
    assert.deepEqual(a.research.competitors.map((c) => c.name), ['Halter', 'Nofence']);
    assert.equal(a.research.searches, 1); assert.equal(a.research.tokens_in, 300);
    assert.equal(a.research.tokens_cache_read, 0); assert.equal(a.research.tokens_cache_write, 0);   // recorded (the stub reports none)
    assert.ok(saved && saved.tried.length === 1);
    assert.equal(a.research.investors[0].apply, 'https://www.trueventures.com/pitch');
    assert.equal(a.research.investors[0].badges[0].v, 'The Magnificent 100');
    assert.equal(a.research.todo.firms, 'Press Pitch on the first one today.');
    assert.equal(a.research.now.firms, '1 firm that fit you: why we suggest each one, what to say, and how to get in.');
    const before = calls.filter((c) => c.includes('anthropic')).length;
    const b = await (await ask('good')).json();                                  // asked again: the saved one, no second search
    assert.equal(calls.filter((c) => c.includes('anthropic')).length, before);
    assert.deepEqual(b.research.competitors.map((c) => c.name), ['Halter', 'Nofence']);
  } finally { globalThis.fetch = real; }
});

test('ten competitors at most (founder, 28 Nov 19:34), and only real ones', () => {
  const seen = new Map(Array.from({ length: 14 }, (_, i) => ['site.example/c' + i, { url: 'https://site.example/c' + i, title: 'C' + i }]));
  const rows = vetted({ competitors: Array.from({ length: 14 }, (_, i) => ({ name: 'C' + i, source: 'https://site.example/c' + i })) }, seen);
  assert.equal(rows.competitors.length, 10);
  assert.ok(/5 at most and only real ones/.test(researchPrompt()) && /never pad/.test(researchPrompt()) && /Fewer or zero is a correct answer only after a full search/.test(researchPrompt()));
  assert.ok(!/at most \d+ searches/i.test(researchPrompt()) && !/your_move/.test(researchPrompt()));
});
test('coverage instead of limits, competitors still operating, news per competitor (founder, 6 Dec 2026)', () => {
  const q = researchPrompt();
  assert.ok(/no limit on searches, turns or time/.test(q) && /every competitor you keep/.test(q) && /every person the deck calls a founder/.test(q) && !/hired leader named on the team slide/.test(q) && /who tried this idea before/.test(q));
  assert.ok(/Only companies that still operate/.test(q) && /put it under 2 \(TRIED BEFORE\) with that source/.test(q) && /HomeAway/.test(q));
  assert.ok(/search the news of every competitor you keep/.test(q) && /an item without a source is dropped/.test(q));
  assert.ok(!/Your move/i.test(q));
});
test('the question carries the founder\'s note and up to 20 named competitors', () => {
  const q = researchAsk({ company: { name: 'X' }, competitors_named: Array.from({ length: 25 }, (_, i) => 'Rival' + i) }, 'We sell to dentists, not hospitals.');
  assert.ok(q.includes('Rival19') && !q.includes('Rival20'));
  assert.ok(q.includes("The founder's note:\nWe sell to dentists, not hospitals."));
  assert.ok(!/attached/.test(q));
});

test('investor badges say only what we hold, and a firm with nothing to say is left out', () => {
  const firms = [{ slug: 'true-ventures', name: 'True Ventures' }, { slug: 'draper', name: 'Draper Associates' }, { slug: 'sparrow', name: 'Sparrow Capital' }, { slug: 'quiet', name: 'Quiet Fund' }];
  const tips = [{ slug: 'true-ventures', apply: 'https://www.trueventures.com/pitch', audience: { platform: 'X', followers: 112795, url: 'https://x.com/trueventures' }, cheque: null, deals: 24, led: 6 },
    { slug: 'draper', apply: 'javascript:alert(1)', audience: { platform: 'LinkedIn', followers: 459, url: 'https://linkedin.com/x' }, cheque: null, deals: 37, led: 18 },
    { slug: 'sparrow', apply: null, audience: null, cheque: '$1M-$2M', deals: 10, led: 0 }, { slug: 'quiet', apply: null, audience: null, cheque: null, deals: 3, led: 0 }];
  const out = investorTips(firms, tips, 'Consumer', { 'true-ventures': ['top', 'down'], draper: ['lead'] });
  assert.deepEqual(out.map((f) => f.slug), ['true-ventures', 'draper', 'sparrow']);
  assert.deepEqual(out[0], { slug: 'true-ventures', name: 'True Ventures', apply: 'https://www.trueventures.com/pitch', badges: [
    { k: 'top', v: 'The Magnificent 100', n: 'Top 100 firms' },                                     // the badge the site already awards; "slowing down" has none
    { k: 'lead', v: 'Sometimes leads', n: 'Led 6 of its 24 deals in the last year' }] });                 // follower counts are not shown
  assert.equal(out[1].apply, '');                                                                  // not a web address: no button
  assert.deepEqual(out[1].badges, [{ k: 'lead', v: 'Shot Caller', n: 'Led 18 of its 37 deals in the last year. Ask it to lead.' }]);   
  assert.deepEqual(out[2].badges, [{ k: 'chq', v: '$1M-$2M', n: 'Cheque size' }]);                  // no recorded lead: nothing is said about leading
  assert.ok(!JSON.stringify(out).includes('followers') && !out.some((f) => f.badges.some((b) => b.k === 'aud')));
});

test('a round we hold without a name reads "round", not "Other"', () => {
  const rows = { competitors: [{ name: 'Oura', site: 'ouraring.com', what: 'x', raised: '', backers: [], move: '', src: 'https://ouraring.com' }], tried: [] };
  const r = buildResearch(rows, { competitors: [{ asked: 'Oura', name: 'Oura', round: 'Other', date: '2025-10-14', amount: 900000000, currency: 'USD', backers: [] }] }, {}, {});
  assert.equal(r.competitors[0].raised.text, '$900M round');
});

test('news older than ten years is dropped, and "press Pitch" waits for a ready deck', () => {
  const now = new Date('2026-11-26T00:00:00Z');
  assert.equal(tooOld('Raised Series C from Global Brain and 500 Startups in 2014', now), true);
  assert.equal(tooOld('Raised $12.5M in 2022 in a round led by Sam Altman', now), false);
  assert.equal(tooOld('Founded in 2012, acquired in 2021', now), false);   // the newest year counts
  assert.equal(tooOld('Bought a smaller rival', now), false);              // no year named: kept
  const firms = [{ slug: 'true-ventures', name: 'True Ventures' }], tips = [{ slug: 'true-ventures', apply: 'https://www.trueventures.com/pitch', deals: 24, led: 6 }];
  const weak = buildResearch({ competitors: [], tried: [] }, {}, { company: {}, scores: { deck: 5 }, firms, reds: [{ what: 'r' }] }, {}, tips, {});
  assert.equal(weak.todo.firms, 'Fix the red flags in step 1 first. Then press Pitch.');
  // What's good is number 1 on the page, so the red flags are step 2 whenever the report has something good to show.
  const weak2 = buildResearch({ competitors: [], tried: [] }, {}, { company: {}, scores: { deck: 5 }, firms, reds: [{ what: 'r' }], good: [{ what: 'x' }] }, {}, tips, {});
  assert.equal(weak2.todo.firms, 'Fix the red flags in step 2 first. Then press Pitch.');
  // no red flags but under 8 (29 Nov 15:24): polish, not fix
  const almost = buildResearch({ competitors: [], tried: [] }, {}, { company: {}, scores: { deck: 7.4 }, firms }, {}, tips, {});
  assert.equal(almost.todo.firms, 'Polish the yellow items to reach 8. Then pitch.');
  const good = buildResearch({ competitors: [], tried: [] }, {}, { company: {}, scores: { deck: 8 }, firms }, {}, tips, {});
  assert.equal(good.todo.firms, 'Press Pitch on the first one today.');
});

test('what founders who raised as much had: shares of the rounds we know, and only from five rounds', () => {
  const r = { n: 127, p25: 2.9e6, p50: 5e6, p75: 7.75e6, p90: 11.7e6 };
  const p = peersOf({ rounds: 60, known: 40, uni: 22, co: 18, built: 10, unis: ['Stanford', 'Harvard', 'MIT', 'Yale'], cos: ['Google', 'Meta'] }, 8e6, r);
  assert.deepEqual(p, { known: 40, uni: 55, co: 45, built: 25, unis: ['Stanford', 'Harvard', 'MIT'], cos: ['Google', 'Meta'], line: 'An ask this high needs proof like theirs, or proof that replaces it: customers, revenue, a signed pilot.' });
  assert.equal(peersOf({ known: 40, uni: 22 }, 3e6, r).line, '');     // an ask at or under the middle gets the facts, not the warning
  assert.equal(peersOf({ known: 4, uni: 4 }, 8e6, r), null);
  const built = buildResearch({ competitors: [], tried: [] }, { rounds: r, sector_known: true }, { company: { ask_usd: 8e6, sector: 'Consumer' } }, {}, [], {}, { known: 40, uni: 22, co: 18, built: 10, unis: [], cos: [] });
  assert.equal(built.rounds.peers.uni, 55);
});

test('new-picker reports: the research is charged, then the stored firms open and all of them get their tips', async () => {
  const order = [];
  let saved = null, savedPicks = null, draft = null;
  const report = { v: 3, company: { name: 'HEFT', stage: 'Pre-seed', sector: 'Hardware' }, facts: [], reds: [], scores: { deck: 9 },
    firms: [{ slug: 'true-ventures', name: 'True Ventures' }], firms_more: 1 };
  const picks = { firms: [{ slug: 'true-ventures', name: 'True Ventures' }, { slug: 'hidden-fund', name: 'Hidden Fund' }], wider: false, outstanding: null };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opt = {}) => {
    const u = String(url);
    const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/auth/v1/user')) return ok({ id: 'u1' });
    if (u.includes('/rest/v1/ready_reports') && (opt.method || 'GET') === 'GET') return ok([{ id: 'x', status: 'done', result: report }]);
    if (u.includes('/rest/v1/ready_reports') && opt.method === 'PATCH') { saved = JSON.parse(opt.body).result; order.push(saved.research ? 'done' : 'draft'); if (!saved.research) draft = saved; return new Response(null, { status: 204 }); }
    if (u.includes('api.anthropic.com')) return ok({ stop_reason: 'end_turn', content: CONTENT, usage: { input_tokens: 1, output_tokens: 1 } });
    if (u.includes('/rpc/ready_research_charged')) return ok(false);
    if (u.includes('/rpc/ready_credits_ok')) return ok({ status: 'ok', need: 15, left: 30 });
    if (u.includes('/rpc/ready_charge')) { order.push('charge'); return ok({ status: 'ok' }); }
    if (u.includes('/rpc/v2_ready_firms_v3')) { order.push('recheck'); const b = JSON.parse(opt.body); assert.deepEqual(b.p_competitors.slice(0, 2), ['Halter', 'Nofence']); assert.deepEqual(b.p_competitor_sites.slice(0, 2), ['halterhq.com', 'nofence.no']);
      return ok({ firms: [{ slug: 'hidden-fund', name: 'Hidden Fund', match: 'narrow', score: 30, sectors: [], n24: 4, n24_sector: 2, n12: 3, ever: true }], conflicts: {}, latest: [] }); }
    if (u.includes('/rpc/ready_picks_save')) { order.push('save'); savedPicks = JSON.parse(opt.body).p_picks; return ok({ status: 'ok', logged: 0 }); }
    if (u.includes('/rpc/ready_picks_open')) { order.push('open'); return ok(savedPicks || picks); }
    if (u.includes('/rpc/v2_ready_firm_tips')) { order.push('tips'); assert.deepEqual(JSON.parse(opt.body).p_slugs, ['true-ventures', 'hidden-fund']); return ok([]); }
    if (u.includes('/rpc/v2_firm_signals_for')) return ok({ signals: [] });
    if (u.includes('/rpc/v2_ready_research')) return ok({ competitors: [], skip: [], rounds: null, stage: 'Pre-seed', sector_known: true });
    if (u.includes('/rpc/v2_ready_ask_peers')) return ok(null);
    throw new Error('unexpected ' + u);
  };
  try {
    const r = await (await onRequestPost({ env: { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k' },
      request: new Request('https://site.example/api/research', { method: 'POST', headers: { authorization: 'Bearer good', 'content-type': 'application/json' }, body: JSON.stringify({ id: '11111111-1111-1111-1111-111111111111' }) }) })).json();
    // re-checked (slow), then charged, the work saved at once (draft), the picks saved and opened, the tips, the finished report
    assert.deepEqual(order, ['recheck', 'charge', 'draft', 'save', 'open', 'tips', 'done']);
    assert.ok(draft.research_paid && draft.research_draft.rows.competitors.length === 2 && draft.research_draft.picks.firms.length >= 1);
    assert.equal(draft.research_draft.recheck.done, true);
    assert.ok(!('research_draft' in saved) && !('research_paid' in saved));             // the finished report carries no draft
    assert.deepEqual(r.report.firms.map((f) => f.slug), ['true-ventures', 'hidden-fund']);
    assert.equal(r.report.firms_more, undefined);
    assert.deepEqual(saved.firms.map((f) => f.slug), ['true-ventures', 'hidden-fund']);
    assert.equal(saved.recheck.done, true); assert.equal(saved.recheck.tries, 1);
  } finally { globalThis.fetch = real; }
});

test('the cache mark goes on a copy of the last text block only', () => {
  const c = [{ type: 'server_tool_use', id: 's1' }, { type: 'text', text: 'a' }, { type: 'web_search_tool_result', content: [] }];
  const m = markLastText(c, { type: 'ephemeral' });
  assert.deepEqual(m[1].cache_control, { type: 'ephemeral' }); assert.equal(m[2].cache_control, undefined);
  assert.equal(c[1].cache_control, undefined);   // the kept turns are not changed
});

// 29 Nov (PR 574 follow-up): a research that was charged but not saved is finished without a second charge.
function recoverStub(report, { charged = true, onCharge } = {}) {
  const st = { order: [], saved: null };
  st.fetch = async (url, opt = {}) => {
    const u = String(url);
    const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/auth/v1/user')) return ok({ id: 'u1' });
    if (u.includes('/rest/v1/ready_reports') && (opt.method || 'GET') === 'GET') return ok([{ id: 'x', status: 'done', result: report }]);
    if (u.includes('/rest/v1/ready_reports') && opt.method === 'PATCH') { st.saved = JSON.parse(opt.body).result; st.order.push(st.saved.research ? 'done' : 'draft'); return new Response(null, { status: 204 }); }
    if (u.includes('/rpc/ready_research_charged')) return ok(charged);
    if (u.includes('/rpc/ready_credits_ok')) { st.order.push('gate'); return ok({ status: 'out', need: 15, left: 0 }); }   // the balance is empty now
    if (u.includes('api.anthropic.com')) { st.order.push('search'); return ok({ stop_reason: 'end_turn', content: CONTENT, usage: { input_tokens: 1, output_tokens: 1 } }); }
    if (u.includes('/rpc/ready_charge')) { st.order.push('charge'); return ok(onCharge || { status: 'ok', cost: 0, already: true }); }
    if (u.includes('/rpc/v2_ready_firms_v3')) { st.order.push('recheck'); return ok({ firms: [], conflicts: {}, latest: [] }); }
    if (u.includes('/rpc/ready_picks_save')) { st.order.push('save'); return ok({ status: 'opened' }); }
    if (u.includes('/rpc/ready_picks_open')) { st.order.push('open'); return ok({ firms: [{ slug: 'true-ventures', name: 'True Ventures' }, { slug: 'hidden-fund', name: 'Hidden Fund' }], wider: false, outstanding: null }); }
    if (u.includes('/rpc/v2_ready_firm_tips')) { st.order.push('tips'); return ok([]); }
    if (u.includes('/rpc/v2_firm_signals_for')) return ok({ signals: [] });
    if (u.includes('/rpc/v2_ready_research')) return ok({ competitors: [], skip: [], rounds: null, stage: 'Pre-seed', sector_known: true });
    if (u.includes('/rpc/v2_ready_ask_peers')) return ok(null);
    throw new Error('unexpected ' + u);
  };
  return st;
}
const askResearch = () => onRequestPost({ env: { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k' },
  request: new Request('https://site.example/api/research', { method: 'POST', headers: { authorization: 'Bearer good', 'content-type': 'application/json' }, body: JSON.stringify({ id: '11111111-1111-1111-1111-111111111111' }) }) });

test('charged and saved as a draft: pressing again finishes from the draft, with no credit check, no search, no charge', async () => {
  const rows = { competitors: [{ name: 'Halter', site: 'halterhq.com', what: 'x', raised: '', backers: [], move: '', src: 'https://halterhq.com' }], tried: [] };
  const report = { v: 3, company: { name: 'HEFT', stage: 'Pre-seed', sector: 'Hardware' }, facts: [], reds: [], scores: { deck: 9 },
    firms: [{ slug: 'true-ventures', name: 'True Ventures' }], firms_more: 1, research_paid: '2026-11-29T06:25:02Z',
    research_draft: { rows, meta: { searches: 7, model: 'claude-opus-5-5', tokens_in: 9, tokens_out: 9, tokens_cache_read: 3, tokens_cache_write: 1 },
      recheck: { done: true, tries: 1 }, picks: { firms: [{ slug: 'true-ventures' }, { slug: 'hidden-fund' }] } } };
  const st = recoverStub(report);
  const real = globalThis.fetch; globalThis.fetch = st.fetch;
  try {
    const res = await askResearch(), j = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(st.order, ['save', 'open', 'tips', 'done']);
    assert.deepEqual(j.research.competitors.map((c) => c.name), ['Halter']);
    assert.equal(j.research.searches, 7); assert.equal(j.research.finished_later, true);
    assert.deepEqual(j.report.firms.map((f) => f.slug), ['true-ventures', 'hidden-fund']);
    assert.ok(!('research_draft' in st.saved) && !('research_paid' in st.saved));
  } finally { globalThis.fetch = real; }
});

test('charged before the draft existed (the run of 29 Nov 06:25): the research runs again, the charge costs nothing', async () => {
  const report = { v: 3, company: { name: 'HEFT', stage: 'Pre-seed', sector: 'Hardware' }, facts: [], reds: [], scores: { deck: 9 },
    firms: [{ slug: 'true-ventures', name: 'True Ventures' }], firms_more: 1 };
  const st = recoverStub(report);
  const real = globalThis.fetch; globalThis.fetch = st.fetch;
  try {
    const res = await askResearch(), j = await res.json();
    assert.equal(res.status, 200);
    assert.ok(!st.order.includes('gate'));                                   // the empty balance is not asked: it was paid
    assert.deepEqual(st.order.slice(0, 4), ['search', 'recheck', 'charge', 'draft']);
    assert.ok(j.research && st.saved.research);
  } finally { globalThis.fetch = real; }
});

test('not charged yet: the credit check still stops an empty balance before any search', async () => {
  const report = { v: 3, company: { name: 'HEFT' }, facts: [], reds: [], firms: [] };
  const st = recoverStub(report, { charged: false });
  const real = globalThis.fetch; globalThis.fetch = st.fetch;
  try {
    const res = await askResearch();
    assert.equal(res.status, 402);
    assert.deepEqual(st.order, ['gate']);
  } finally { globalThis.fetch = real; }
});

test('up to 5 competitors are listed (founder, 6 Dec 2026): most direct first, then by funding; fewer or zero is fine, never padded', async () => {
  const { strongest, moneyOf, SHOWN } = await import('./research.js');
  assert.deepEqual(SHOWN, { min: 0, max: 5 });
  assert.equal(moneyOf('$12M Series A, 2025'), 12e6); assert.equal(moneyOf('raised $850K seed'), 850e3); assert.equal(moneyOf('$1.2B total'), 1.2e9);
  assert.equal(moneyOf('Series A, amount not disclosed'), 0);
  const c = (name, direct, funding) => ({ name, direct, funding });
  // 10 found, 3 of them direct: the 3 direct first (by funding), then the best of the rest fill to 5
  const ten = [c('a', 1, 5e6), c('b', 2, 1e6), c('c', 0, 9e9), c('d', 2, 20e6), c('e', 1, 0), c('f', 1, 30e6), c('g', 2, 3e6), c('h', 0, 1e6), c('i', 1, 2e6), c('j', 0, 0)];
  let out = strongest(ten);
  assert.deepEqual(out.shown.map((x) => x.name), ['d', 'g', 'b', 'f', 'a']); assert.equal(out.more, 5);
  // 9 direct: never more than 5
  out = strongest(Array.from({ length: 9 }, (_, i) => c('x' + i, 2, i)));
  assert.equal(out.shown.length, 5); assert.equal(out.shown[0].name, 'x8'); assert.equal(out.more, 4);
  // 6 direct of 8: the 5 strongest direct listed, the others left off
  out = strongest([...Array.from({ length: 6 }, (_, i) => c('d' + i, 2, i)), c('o1', 1, 9e9), c('o2', 0, 9e9)]);
  assert.equal(out.shown.length, 5); assert.ok(out.shown.every((x) => x.direct === 2));
  // only 3 real ones: 3, no padding; two: 2; none: none
  out = strongest([c('a', 0, 0), c('b', 1, 0), c('c', 2, 0)]);
  assert.deepEqual(out.shown.map((x) => x.name), ['c', 'b', 'a']); assert.equal(out.more, 0);
  out = strongest([c('a', 1, 0), c('b', 0, 0)]);
  assert.deepEqual(out.shown.map((x) => x.name), ['a', 'b']); assert.equal(out.more, 0);
  out = strongest([]);
  assert.equal(out.shown.length, 0); assert.equal(out.more, 0);
  assert.ok(/"direct"/.test(researchPrompt()) && /same buyer AND the same problem/.test(researchPrompt()));
  assert.ok(/Fewer or zero is a correct answer only after a full search/.test(researchPrompt()) && /never pad with a weak match/.test(researchPrompt()));
});

test('all the competitors found still exclude firms; only the strongest are listed', () => {
  const seen = new Map(Array.from({ length: 10 }, (_, i) => ['site.example/c' + i, { url: 'https://site.example/c' + i, title: 'C' + i }]));
  const rows = vetted({ competitors: Array.from({ length: 10 }, (_, i) => ({ name: 'C' + i, website: 'c' + i + '.com', direct: i < 2 ? 2 : 0, source: 'https://site.example/c' + i })) }, seen);
  assert.equal(rows.competitors.length, 10);
  const r = buildResearch(rows, { competitors: [], skip: [{ slug: 'f', name: 'F', backed: ['C9'] }] }, { company: {} }, {});
  assert.equal(r.competitors.length, 5); assert.equal(r.competitors_more, 5);
  assert.deepEqual(r.competitors.slice(0, 2).map((x) => x.name), ['C0', 'C1']);
  assert.deepEqual(r.skip[0].backed, ['C9']);                     // a firm holding an unlisted competitor is still named, with it
  assert.equal(competitorsToCheck(rows, { competitors_named: [] }).names.length, 10);   // and the re-check uses all ten
});
