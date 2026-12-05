// POST /api/report  { id }  with the visitor's own sign-in token: ONE job that makes the whole report (onboarding step 1).
// Build plan: claude/plans/onboarding-redesign-build.md. What /api/ready and /api/research do in two parts and two prices, this does
// in one run for 25 credits, charged once. The old endpoints are not changed and keep working until the switch-on (step 6).
//   0. the private switch (REPORT_ONE), the visitor's own session, their own report row; one run at a time (report_claim);
//   1. reading: the deck, the sector call, the fixed rules, the firms (the same calls, in the same order, as /api/ready);
//   2. research: the web search, the firms checked again with the competitors it found (the same as /api/research);
//   3. the charge, only now: nothing is charged for a job that did not finish. The work is saved as a draft at once, so a second
//      press after a stop finishes with no second charge and no second search;
//   4. the quick steps and the save; the report goes to the page in one piece. There is no half report: a job that does not finish
//      saves nothing the founder can read and charges nothing.
// The reading screen polls its own row: result.job holds the progress (stage, lines, counts), never any of the report.
// Nothing the founder has not paid for is ever written where they can read it: the work lives in memory until the charge.
import { parseModelJson, assemble, pickArgs, withPicks, systemPrompt, rescore } from './_ready/rules.js';
import { FREE_FIRMS, forPage } from './_ready/pick.js';
import { sectorPrompt, checkSectors } from './_ready/sectors.js';
import { callPicker } from './_ready/picker_call.js';
import { keepOpen } from './_ready/keep_open.js';
import { researchAsk, pagesSeen, answerText, vetted, checkSource, buildResearch, matchAsk, applyMatches } from './_ready/research.js';
import { competitorsToCheck, recheckFirms } from './_ready/recheck.js';
import { matchCall } from './_ready/match_call.js';
import { askClaude, askGemini, searchWeb } from './_report/model.js';
import { PRICE, switchState, mayUse, scoreRules, SCORE_NOTE, founderFacts, progress, failScreen, once, limitResearch, TRIED_NOTE, founderNote, foundersBefore, jobOf, isNewFlowDone, isOldFlowDone, draftOf } from './_report/job.js';
import { botOn, botEngine, pingBot } from './_report/bot.js';
import { researchPrompt } from './_ready/research.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const creditWords = (e) => /credit balance|quota|billing/i.test(String(e || '').split('; then ').pop());

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const sw = switchState(env);
  if (!sw.on) return json({ error: 'not_found' }, 404);   // the private switch is off: the address does not exist
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_key' }, 503);   // the research needs the search tool, which is Claude's
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const id = body && typeof body.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  if (!token || !id) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine });
  if (!who.ok) return json({ error: 'sign_in' }, 401);
  const user = await who.json();
  if (!mayUse(sw, user)) return json({ error: 'not_found' }, 404);

  const rr = await fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}&select=id,deck_path,linkedin,note,status,result`, { headers: mine });
  const row = rr.ok ? (await rr.json())[0] : null;
  if (!row || !String(row.deck_path || '').startsWith(`${user.id}/`)) return json({ error: 'not_found' }, 404);
  if (isNewFlowDone(row)) return json({ report: forPage(row.result), id, job: jobOf(row) });   // made before: opened, never made twice
  if (isOldFlowDone(row)) return json({ error: 'old_report' }, 409);                              // the old path made it: it stays on the old path

  const rpc = async (fn, args) => {
    try { const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch (e) { return null; }
  };
  // Paid already (the job was stopped after the charge): finish from the draft, with no credit check and no second charge.
  const charged = (await rpc('report_paid', { p_report: id })) === true;
  const draft = charged ? draftOf(row) : null;
  if (!charged) {
    const gate = await rpc('report_credits_ok', {});
    if (!gate) return json({ error: 'credits_unavailable' }, 503);
    if (gate.status === 'out') return json({ error: 'out_of_credits', need: gate.need, left: gate.left }, 402);
    if (gate.status === 'limit') return json({ error: 'daily_limit' }, 429);
    if (gate.status !== 'ok') return json({ error: 'sign_in' }, 401);
  }
  // The questions the run asks (the same for the API and the bot): the deck reading, the sector call, the research's extra notes.
  const note = [row.note ? `The founder's note:\n${String(row.note).slice(0, 8000)}` : '', row.linkedin ? `The founder's LinkedIn (cannot be opened): ${String(row.linkedin).slice(0, 200)}` : '']
    .filter(Boolean).join('\n\n') || 'The founder sent the deck only.';
  const ask = `${note}\n\nReview this deck. Answer with the JSON object only.`;
  const secAsk = `${note}\n\nWhich narrow sectors is this startup in? Answer with the JSON object only.`;
  const how = { rules: scoreRules(env, user) };   // the scoring this report gets (SCORE_RULES); the reading is asked for the signals only then
  const readPrompt = systemPrompt(how);
  const researchNote = TRIED_NOTE + founderNote(row.linkedin) + (how.rules === 5 ? SCORE_NOTE : '');

  // Who does the research (_report/bot.js): the API, unless DECK_ENGINE is 'bot'. On the bot path the first
  // press only queues a job for the bot (deck_research_jobs) and answers "running"; the page keeps reading the progress. When the bot
  // has written its answers the page presses again and the run below goes on with the bot's answers in place of the model calls;
  // everything else (picker, charge, draft, score, "You have", save) is the same code. A bot that fails, or has not answered within
  // 15 minutes, hands the same report to the API path (report_bot_queue says 'fallback'): a founder is never left waiting.
  let bot = null;
  if (!draft && botOn(env)) {
    const prompts = { reading_system: readPrompt, reading_ask: ask, sector_system: sectorPrompt(), sector_ask: secAsk,
      research_system: researchPrompt(), research_note: researchNote, score_rules: how.rules };
    const q = await rpc('report_bot_queue', { p_report: id, p_job: progress('reading'), p_prompts: prompts });
    if (!q || !q.status) return json({ error: 'server_error' }, 503);
    if (q.status === 'busy') return json({ running: true, id, job: jobOf(row) });
    if (q.status === 'answered') {
      if ((await rpc('report_bot_claim', { p_report: id })) !== true) return json({ running: true, id, job: jobOf(row) });
      bot = botEngine(q.answers);
    } else if (q.status === 'fallback') {
      // the API path takes over this report (once; a second press while that run is alive gets the progress)
      if ((await rpc('report_bot_fallback', { p_report: id })) !== true && (await rpc('report_claim', { p_report: id })) !== true) return json({ running: true, id, job: jobOf(row) });
    } else {
      if (q.new) await pingBot(env, q.job_id, id);
      return json({ running: true, id, job: progress('reading') });
    }
  } else
  // One run at a time: a second press while a run is alive gets the progress, not a second run (two runs would be two model bills).
  if ((await rpc('report_claim', { p_report: id })) !== true) return json({ running: true, id, job: jobOf(row) });

  const save = (patch) => fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}`, { method: 'PATCH', headers: { ...mine, prefer: 'return=minimal' }, body: JSON.stringify(patch) }).catch(() => {});
  const saveOk = async (patch) => { try { return (await fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}`, { method: 'PATCH', headers: { ...mine, prefer: 'return=minimal' }, body: JSON.stringify(patch) })).ok; } catch (e) { return false; } };
  const stage = (name, counts) => rpc('report_progress', { p_report: id, p_job: progress(name, counts) });
  // Failing clean: nothing charged, nothing delivered. The page reads job.fail to choose its screen (build plan step 4).
  const fail = async (error, status = 502, paid = false) => {
    const code = String(error).split(':')[0];
    await rpc('report_progress', { p_report: id, p_job: { stage: 'failed', fail: { code, screen: failScreen(code), paid } } });
    await save({ status: 'failed', error: String(error).slice(0, 1200), finished_at: new Date().toISOString() });
    return json({ error: code, ...(paid ? { paid: true } : {}) }, status);
  };

  return keepOpen(async () => {
  let report, work, model, usage;
  if (draft) {
    ({ report, work } = draft); model = draft.model || null; usage = draft.usage || {};
  } else {
    // ---- 1. reading --------------------------------------------------------------------------------------------------------
    await stage('reading');
    const path = String(row.deck_path).split('/').map(encodeURIComponent).join('/');
    const sg = await fetch(`${SB}/storage/v1/object/sign/decks/${path}`, { method: 'POST', headers: mine, body: JSON.stringify({ expiresIn: 900 }) });
    const signed = sg.ok ? await sg.json() : null;
    const link = signed && (signed.signedURL || signed.signedUrl);
    if (!link) return fail('deck_missing', 404);
    const deckUrl = `${SB}/storage/v1${link}`;
    const both = !bot && !!(env.GEMINI_API_KEY && env.ANTHROPIC_API_KEY);
    const [first_, spare_] = bot ? [bot.ask, bot.ask] : env.ANTHROPIC_API_KEY ? [askClaude, askGemini] : [askGemini, askClaude];
    // The reading, as /api/ready does it (Claude first, the spare when both keys are set); a failed reading is tried once more.
    const readDeck = async () => {
      let sectorCall = first_(env, deckUrl, secAsk, sectorPrompt(), 2000);   // its own call, next to the main reading
      let got = await first_(env, deckUrl, ask, readPrompt);
      if (both && (got.error || !parseModelJson(got.text))) {
        const first = got.error || 'model_answer_unreadable';
        got = await spare_(env, deckUrl, ask, readPrompt);
        if (got.error) got.error = `${first}; then ${got.error}`;
        else sectorCall = spare_(env, deckUrl, secAsk, sectorPrompt(), 2000);
      }
      if (got.error) return { error: creditWords(got.error) ? `model_no_credit: ${got.error}` : got.error };
      const answers = parseModelJson(got.text);
      return answers ? { got, answers, sectorCall } : { error: 'model_answer_unreadable' };
    };
    const wait = Number.isFinite(Number(env.REPORT_RETRY_MS)) && env.REPORT_RETRY_MS !== undefined && env.REPORT_RETRY_MS !== '' ? Number(env.REPORT_RETRY_MS) : 2000;   // the pause before the one retry
    const read = await once(readDeck, wait);
    if (read.error) return fail(read.error);
    const { got, answers } = read;
    model = got.model; usage = got.usage || {};

    // A deck that does not say where the company is based is read as a US company (founder, 4 Dec 16:41: "If it doesn't show, we assume it's US").
    // Without a country the investors list is empty.
    if (!answers.company || typeof answers.company !== 'object') answers.company = {};
    if (!/^[A-Za-z]{2}$/.test(String(answers.company.country || '').trim())) answers.company.country = 'US';
    const deckCountry = /^[A-Za-z]{2}$/.test(String((answers.company || {}).country || '').trim()) ? String(answers.company.country).trim().toUpperCase() : null;
    const secAnswer = read.sectorCall ? await read.sectorCall : null;
    const secOk = secAnswer && !secAnswer.error ? checkSectors(parseModelJson(secAnswer.text)) : null;
    if (secOk) answers.company = { ...(answers.company || {}), sectors: secOk.sectors.map((x) => x.name) };
    const sectorsRead = secOk
      ? { source: 'sector_call', model: secAnswer.model, reasons: secOk.sectors, closest: secOk.closest, dropped: secOk.dropped, cut: secOk.cut, tokens_in: secAnswer.usage.in || null, tokens_out: secAnswer.usage.out || null }
      : { source: 'main_reading', reason: secAnswer ? (secAnswer.error ? String(secAnswer.error).slice(0, 300) : 'no sector from the list in the answer') : 'sector call not made' };

    // ---- 1b. the firms (the same picks /api/ready makes; the older ones when the new picker fails, recorded as there) --------------
    await stage('matching');
    const ask2 = async (fn, a) => rpc(fn, a);
    const pick = async (co, country) => {
      const args = { p_stage: String(co.stage || 'Seed'), p_sector: String(co.sector || 'Other'), p_limit: 6 };
      return (await ask2('v2_ready_firms_geo', { ...args, p_country: country || null })) || (await ask2('v2_ready_firms', args));
    };
    let pickerMiss = null, pickerTries = 0, candidates = null;
    const pickV3 = async (rep, country) => {
      const { sc, args } = pickArgs(rep, country, id);
      const g = await callPicker(SB, mine, args);
      pickerTries = g.tries;
      if (!g.answer) { pickerMiss = g.reason; return null; }
      candidates = Array.isArray(g.answer.firms) ? g.answer.firms.length : null;   // a count the picker really returned
      return { ...withPicks(rep, g.answer, sc), picker: { used: 'new', tries: g.tries, ...(g.misses.length ? { misses: g.misses } : {}) } };
    };
    const base0 = { ...assemble(answers, null, how), sectors_read: sectorsRead };
    report = await pickV3(base0, deckCountry);
    if (!report) report = { ...assemble(answers, await pick(answers.company || {}, deckCountry), how), sectors_read: sectorsRead, picker: { used: 'old', tries: pickerTries, reason: pickerMiss || 'new picker not asked' } };

    // ---- 2. research --------------------------------------------------------------------------------------------------------------
    await stage('research', { firms: candidates });
    const doSearch = async () => {
      const s = await (bot ? bot.search : searchWeb)(env, researchAsk(report, row.note) + researchNote);
      if (s.error) return { error: creditWords(s.error) ? `model_no_credit: ${s.error}` : s.error };
      const answer = parseModelJson(answerText(s.content));
      return answer ? { s, answer } : { error: 'model_answer_unreadable' };
    };
    const found = await once(doSearch, wait);
    if (found.error) return fail(found.error);
    const seenPages = pagesSeen(found.s.content);
    const rows = vetted(found.answer, seenPages);
    const foundersFound = foundersBefore(found.answer, seenPages, checkSource);   // what the founders built before, each with a page the search returned
    const meta = { searches: found.s.searches, model: found.s.model, tokens_in: found.s.usage.in, tokens_out: found.s.usage.out, tokens_cache_read: found.s.usage.cache_read, tokens_cache_write: found.s.usage.cache_write };
    work = { rows, meta, founders: foundersFound, facts: how.rules === 5 ? founderFacts(found.answer, seenPages, checkSource) : null };
    if (report.v === 3) {
      // The firms again, with the competitors the search found. The first FREE_FIRMS stay (as on the old path); the rest are picked again.
      const shown = (Array.isArray(report.firms) ? report.firms : []).slice(0, FREE_FIRMS);
      const { sc, args } = pickArgs(report, null, id);
      const comp = competitorsToCheck(rows, report);
      const re = await callPicker(SB, mine, { ...args, p_competitors: comp.names, p_competitor_sites: comp.sites });
      const checked = re.answer ? recheckFirms(shown, re.answer, report, sc) : null;
      work.recheck = checked ? { ...checked.recheck, tries: re.tries, ...(re.misses.length ? { misses: re.misses } : {}) } : { done: false, tries: re.tries, reason: re.reason };
      if (checked) work.picks = { firms: checked.firms, outstanding: checked.outstanding || null, wider: !!checked.wider };
    }

    // ---- 3. the charge, and the draft ---------------------------------------------------------------------------------------------
    await stage('writing');
    const paid = await rpc('report_charge', { p_report: id });
    if (!paid || paid.status !== 'ok') return fail(paid ? (paid.status === 'limit' ? 'daily_limit' : 'out_of_credits') : 'credits_unavailable', paid ? 402 : 503);   // not delivered, not charged
    await rpc('report_progress', { p_report: id, p_job: { paid: new Date().toISOString(), draft: { report, work, model, usage } } });
  }

  // ---- 4. the quick steps, after the charge: a stop here is finished by a second press, with no new charge ------------------------
  try {
    let base = report;
    if (report.v === 3) {
      if (work.picks) {
        const { outstanding: _drop, ...rest } = report;
        base = { ...rest, firms: work.picks.firms, wider: !!work.picks.wider, ...(work.picks.outstanding ? { outstanding: work.picks.outstanding } : {}) };
      }
      base = { ...base, recheck: work.recheck };
      await rpc('report_picks_log', { p_report: id, p_picks: { firms: base.firms, outstanding: base.outstanding || null, wider: !!base.wider } });
    }
    const rows = work.rows, co = base.company || {};
    const slugs = (Array.isArray(base.firms) ? base.firms : []).map((f) => f && f.slug).filter(Boolean);
    const [ours, tips, peers] = await Promise.all([
      rpc('v2_ready_research', { p_names: rows.competitors.map((c) => c.name), p_domains: rows.competitors.map((c) => c.site || null), p_stage: String(co.stage || 'Seed'), p_sector: String(co.sector || 'Other') }),
      rpc('v2_ready_firm_tips', { p_slugs: slugs }),
      Number(co.ask_usd) > 0 ? rpc('v2_ready_ask_peers', { p_stage: String(co.stage || 'Seed'), p_sector: String(co.sector || 'Other'), p_ask: Number(co.ask_usd) }) : null,
    ]);
    const signals = {};
    await Promise.all(slugs.map(async (slug) => { const g = await rpc('v2_firm_signals_for', { p_slug: slug }); if (g && Array.isArray(g.signals)) signals[slug] = g.signals; }));
    let research = buildResearch(rows, ours, base, { at: new Date().toISOString(), ...work.meta }, tips, signals, peers);
    // "You have" on the firm cards: one small call; if it fails the cards show "They want" alone and the failure is recorded.
    const q = matchAsk(report.record, research.investors);
    if (q) {
      const m = await matchCall(env, q);   // the small API call, on the bot path too
      const answer = m.text ? parseModelJson(m.text) : null;
      if (answer) { const got = applyMatches(research.investors, answer, report.record); research.investors = got.investors; research.match = { ok: true, matched: got.matched, model: m.model, tokens_in: m.in, tokens_out: m.out }; }
      else research.match = { ok: false, reason: m.error || 'unreadable', model: m.model || null };
    }
    research = limitResearch(research);   // the report's fixed sizes: at most 5 competitors, at most 3 who tried, three statuses
    research.founders_before = work.founders || [];   // what the founders built before, found on the web (job.js foundersBefore)
    if (work.facts) { research.founder_facts = work.facts.facts; research.traction_found = work.facts.traction; research.industry_booming = work.facts.booming || null; }   // the five-part rules: what lifts a score
    if (draft) research.finished_later = true;
    const finished = new Date().toISOString();
    const done = rescore({ ...base, research, job: { ...progress('done'), v: 1, kind: 'full', price: PRICE, finished_at: finished } });   // the five-part rules: the score is finished with the research
    delete done.job.draft;
    // A report that did not reach the row is not delivered: it is finished by a second press, from the draft, with no second charge.
    if (!(await saveOk({ status: 'done', result: done, model: model || null, tokens_in: usage.in || null, tokens_out: usage.out || null, finished_at: finished, error: null }))) throw new Error('the finished report could not be saved');
    return json({ report: forPage(done), id, job: done.job });
  } catch (e) {
    return fail(`unfinished: after the charge: ${String((e && e.message) || e).slice(0, 300)}`, 502, true);   // charged and saved as a draft: pressing again finishes it
  }
  }, (e) => fail(`server_error: ${String((e && e.message) || e).slice(0, 300)}`));
}
