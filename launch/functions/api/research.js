// POST /api/research  { id }  with the visitor's own sign-in token: the full research for their finished report.
// Step 3 of "Am I ready to pitch?" (founder, 26 Nov 2026). One request while the page waits; the result is saved on the
// report (result.research), so it is made once per report and reopens with it. Costs 15 credits (ready_credits_ok before, ready_charge after the slow steps). A run that stops before the charge costs
// nothing; once charged, the work is saved at once and a second press finishes it without a second charge.
//   1. who is asking, and their own finished report;
//   2. the model searches the web (Claude's own web search tool) for competitors and for who tried the idea before;
//   3. rows without a source the search really returned are dropped (./_ready/research.js);
//   4. our database adds who funded the competitors, what we know about their founders, the firms that hold one, and the
//      range of rounds like the founder's (v2_ready_research), and tips about the firms to pitch (v2_ready_firm_tips).
// Needs the Cloudflare secret ANTHROPIC_API_KEY (the search tool is Claude's). READY_MODEL may name another Claude model.
import { parseModelJson } from './_ready/rules.js';
import { researchPrompt, researchAsk, pagesSeen, answerText, vetted, buildResearch, SEARCHES, MAX_TOKENS, TURNS } from './_ready/research.js';
import { openPicks, splitPicks, forPage } from './_ready/pick.js';
import { pickArgs } from './_ready/rules.js';
import { callPicker } from './_ready/picker_call.js';
import { competitorsToCheck, recheckFirms } from './_ready/recheck.js';
import { markLastText, matchPrompt, matchAsk, applyMatches } from './_ready/research.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_key' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const id = body && typeof body.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  if (!token || !id) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine });
  if (!who.ok) return json({ error: 'sign_in' }, 401);

  const rr = await fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}&select=id,status,result,note`, { headers: mine });
  const row = rr.ok ? (await rr.json())[0] : null;
  if (!row || row.status !== 'done' || !row.result) return json({ error: 'not_found' }, 404);
  if (row.result.research) return json({ research: forPage(row.result).research, id });

  const rpcw = async (fn, args) => {
    try { const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  };
  // A research that was already charged (it stopped before it was saved) is finished without the credit check and without
  // a second charge (29 Nov, PR 574 follow-up). ready_charge itself never charges a report twice.
  const charged = (await rpcw('ready_research_charged', { p_report: id })) === true;
  if (!charged) {
    const gate = await rpcw('ready_credits_ok', { p_kind: 'research' });
    if (!gate) return json({ error: 'credits_unavailable' }, 503);
    if (gate.status === 'out') return json({ error: 'out_of_credits', need: gate.need, left: gate.left }, 402);
    if (gate.status === 'limit') return json({ error: 'daily_limit' }, 429);
    if (gate.status !== 'ok') return json({ error: 'sign_in' }, 401);
  }

  const save = (patch) => fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}`, { method: 'PATCH', headers: { ...mine, prefer: 'return=minimal' }, body: JSON.stringify(patch) }).catch(() => {});
  // A failed research leaves the report as it is; the reason is kept on the row so it can be read later.
  const fail = async (error, status = 502) => { await save({ error: `research: ${String(error).slice(0, 1100)}` }); return json({ error: String(error).split(':')[0] }, status); };
  const rpc = rpcw;
  const { research_draft: draft0, research_paid: _p, ...clean } = row.result;   // never carried into the finished report

  // The slow part: the model's web search and, for reports from the new picker (v: 3), the firm re-check. A research that was
  // charged and saved as a draft (below) skips it and goes straight to the quick steps.
  let work = charged && draft0 && Array.isArray(draft0.rows && draft0.rows.competitors) ? draft0 : null;
  if (!work) {
    // The research works from the deck's full record, written once by the main reading, plus the founder's note. It is not sent
    // the deck (founder, 28 Nov 20:50: read the deck once).
    const got = await search(env, researchAsk(clean, row.note));
    if (got.error) return fail(/credit balance|quota|billing/i.test(got.error) ? `model_no_credit: ${got.error}` : got.error);
    const answer = parseModelJson(answerText(got.content));
    if (!answer) return fail('model_answer_unreadable');
    const rows = vetted(answer, pagesSeen(got.content));
    const meta = { searches: got.searches, model: got.model, tokens_in: got.usage.in, tokens_out: got.usage.out,
      tokens_cache_read: got.usage.cache_read, tokens_cache_write: got.usage.cache_write };
    work = { rows, meta };
    if (clean.v === 3) {
      // Reports from the new picker hold only the 2 firms the report showed; the rest open once the research is charged
      // (founder, 28 Nov). First check the firms again with the competitors the research found (names and websites). This is
      // slow, so it runs BEFORE the charge (29 Nov: a run that stopped here had taken the 15 credits and saved nothing).
      const shown = Array.isArray(clean.firms) ? clean.firms : [];
      const { sc, args } = pickArgs(clean, null, id);
      const comp = competitorsToCheck(rows, clean);
      const re = await callPicker(SB, mine, { ...args, p_competitors: comp.names, p_competitor_sites: comp.sites });
      const checked = re.answer ? recheckFirms(shown, re.answer, clean, sc) : null;
      work.recheck = checked ? { ...checked.recheck, tries: re.tries, ...(re.misses.length ? { misses: re.misses } : {}) }
        : { done: false, tries: re.tries, reason: re.reason };   // the report-time picks open instead, as before
      if (checked) work.picks = splitPicks({ ...clean, firms: checked.firms, outstanding: checked.outstanding, wider: checked.wider }).picks;
    }
    // The charge comes only now; only quick steps follow it. A report charged before is not charged again (cost 0).
    const paid = await rpcw('ready_charge', { p_report: id, p_kind: 'research' });
    if (!paid || paid.status !== 'ok') return fail(paid ? 'out_of_credits' : 'credits_unavailable', paid ? 402 : 503); // not delivered, not charged
    // Saved as soon as it is charged: if anything after this stops, pressing again finishes from here, with no new charge and
    // no new search.
    await save({ result: { ...clean, research_paid: new Date().toISOString(), research_draft: work } });
  }

  try {
    let base = clean;
    if (clean.v === 3) {
      // the founder's final list goes to the private store; opening it logs every firm not logged yet, once
      if (work.picks) await rpc('ready_picks_save', { p_report: id, p_picks: work.picks });
      base = { ...openPicks(clean, await rpc('ready_picks_open', { p_report: id })), recheck: work.recheck };
    }
    const rows = work.rows, co = base.company || {};
    const slugs = (Array.isArray(base.firms) ? base.firms : []).map((f) => f && f.slug).filter(Boolean);   // every firm shown
    const [ours, tips, peers] = await Promise.all([
      rpc('v2_ready_research', { p_names: rows.competitors.map((c) => c.name), p_domains: rows.competitors.map((c) => c.site || null), p_stage: String(co.stage || 'Seed'), p_sector: String(co.sector || 'Other') }),
      rpc('v2_ready_firm_tips', { p_slugs: slugs }),
      Number(co.ask_usd) > 0 ? rpc('v2_ready_ask_peers', { p_stage: String(co.stage || 'Seed'), p_sector: String(co.sector || 'Other'), p_ask: Number(co.ask_usd) }) : null,
    ]);
    // The badges the site already awards each of those firms (the same read the firm pages use).
    const signals = {};
    await Promise.all(slugs.map(async (slug) => { const g = await rpc('v2_firm_signals_for', { p_slug: slug }); if (g && Array.isArray(g.signals)) signals[slug] = g.signals; }));

    const research = buildResearch(rows, ours, base, { at: new Date().toISOString(), ...work.meta }, tips, signals, peers);
    // "You have" on the firm cards (round 4): one small model call, no web search, from the deck's record. If it fails the cards
    // show "They want" alone; the research is delivered as normal and the failure is recorded.
    const ask = matchAsk(clean.record, research.investors);
    if (ask) {
      const m = await matchCall(env, ask);
      const answer = m.text ? parseModelJson(m.text) : null;
      if (answer) { const got = applyMatches(research.investors, answer, clean.record); research.investors = got.investors; research.match = { ok: true, matched: got.matched, model: m.model, tokens_in: m.in, tokens_out: m.out }; }
      else research.match = { ok: false, reason: m.error || 'unreadable', model: m.model || null };
    }
    if (work === draft0) research.finished_later = true;   // recorded: this one was finished by a second press
    const done = { ...base, research };
    await save({ result: done, error: null });
    // The page is sent the report without the hidden groups (forPage); the stored report keeps them (founder, 29 Nov 15:04).
    const shown = forPage(done);
    return json(base.v === 3 ? { research: shown.research, id, report: shown } : { research: shown.research, id });   // v: 3: the page redraws with all the firms
  } catch (e) {
    await save({ error: `research: after the charge: ${String(e && e.message || e).slice(0, 600)}` });
    return json({ error: 'unfinished', paid: true }, 502);   // charged and saved as a draft: pressing again finishes it
  }
}

// The "You have" call: a small model call with no tools and a time limit, so it never holds up the research.
async function matchCall(env, ask) {
  const model = /^claude/.test(env.READY_MATCH_MODEL || '') ? env.READY_MATCH_MODEL : 'claude-sonnet-5-5';
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal,
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1500, system: matchPrompt(), messages: [{ role: 'user', content: ask }] }) });
    if (!r.ok) return { model, error: `model_${r.status}` };
    const out = await r.json(), u = out.usage || {};
    return { model, text: (out.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''), in: u.input_tokens || 0, out: u.output_tokens || 0 };
  } catch (e) { return { model, error: ctl.signal.aborted ? 'timeout' : 'model_unreachable' }; } finally { clearTimeout(timer); }
}

// The model with its web search tool. A long search can come back paused: the same conversation is sent again to carry on.
async function search(env, ask) {
  const model = /^claude/.test(env.READY_MODEL || '') ? env.READY_MODEL : 'claude-opus-5-5';
  const content = [], usage = { in: 0, out: 0, cache_read: 0, cache_write: 0 };
  let searches = 0;
  // Prompt caching (28 Nov 20:50): the stable part of each request (the instructions, the question with the deck's record, and the
  // turns so far) carries a cache mark, so a carried-on turn is billed at the cached rate. The marks change nothing the model sees.
  const mark = { type: 'ephemeral' };
  const system = [{ type: 'text', text: researchPrompt(), cache_control: mark }];
  const question = [{ type: 'text', text: ask, cache_control: mark }];
  for (let turn = 0; turn < TURNS; turn++) {
    const messages = [{ role: 'user', content: question }];
    if (content.length) messages.push({ role: 'assistant', content: markLastText(content, mark) });
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: MAX_TOKENS, system, messages,   // no temperature: Opus 5.5 refuses the setting
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: SEARCHES }] }),
      });
    } catch (e) { return { error: 'model_unreachable' }; }
    if (!r.ok) return { error: `model_${r.status}: ${(await r.text().catch(() => '')).slice(0, 500)}` };
    const out = await r.json(), u = out.usage || {};
    content.push(...(out.content || []));
    usage.in += u.input_tokens || 0; usage.out += u.output_tokens || 0;
    usage.cache_read += u.cache_read_input_tokens || 0; usage.cache_write += u.cache_creation_input_tokens || 0;
    searches += (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
    if (out.stop_reason !== 'pause_turn') break;
  }
  return { model, content, usage, searches };
}
