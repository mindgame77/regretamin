// POST /api/report-view  { id }  with the visitor's own sign-in token: the new report page's data (onboarding step 2).
// It never starts a reading and never charges; it writes only the report's saved phrase and saved firms, the first time it opens. The page gets only what its blocks show (_report/view.js).
//  - the private switch (REPORT_ONE, the same as /api/report): off = 404, as if the address did not exist;
//  - the founder's own row only (the database's row rules decide, with their token);
//  - the report must be a finished new-flow report AND paid as 'full': the database says so from credit_log (report_paid), not a
//    field of the row, which its owner can edit. Not paid = 404 and nothing else: no part of an unpaid report is sent.
import { switchState, mayUse, isNewFlowDone } from './_report/job.js';
import { buildView, backerNames, savedFirms, firmsToSave } from './_report/view.js';
import { rangeKey, choose, valid, show } from './_report/phrases.js';
import { PICS } from './_report/phrase_pics.js';

// a repeatable stand-in for Math.random, from the report's id: used only when the pick cannot be saved, so the phrase still does not change
const fromId = (id) => { let h = 2166136261; return () => { h = Math.imul(h ^ id.length, 16777619) >>> 0; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return (h % 100000) / 100000; }; };

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost(ctx) {
  const env = ctx.env || {};
  const sw = switchState(env);
  if (!sw.on) return json({ error: 'not_found' }, 404);
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503);
  const token = (ctx.request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await ctx.request.json(); } catch (e) { body = null; }
  const id = body && typeof body.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  if (!token || !id) return json({ error: 'bad_request' }, 400);
  const mine = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const who = await fetch(`${SB}/auth/v1/user`, { headers: mine }).catch(() => null);
  if (!who || !who.ok) return json({ error: 'sign_in' }, 401);
  const user = await who.json();
  if (!mayUse(sw, user)) return json({ error: 'not_found' }, 404);

  const rr = await fetch(`${SB}/rest/v1/ready_reports?id=eq.${id}&select=id,status,result`, { headers: mine }).catch(() => null);
  const row = rr && rr.ok ? (await rr.json())[0] : null;
  if (!row || !isNewFlowDone(row)) return json({ error: 'not_found' }, 404);
  const rpc = async (fn, args) => { try { const q = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: mine, body: JSON.stringify(args) }); return q.ok ? await q.json() : null; } catch (e) { return null; } };
  if ((await rpc('report_paid', { p_report: id })) !== true) return json({ error: 'not_found' }, 404);
  // The five firms are the My investors list itself and its "They want / You have" lines (the same functions the Investors page calls).
  // mi_list is the full list, so only the first rows of it are passed on, never the whole list. Null: the rows show their empty state.
  // These lookups do not depend on each other, so they run side by side (3 Dec, founder: opening a report was slow; the two heaviest each take about 1.4 seconds in the database):
  // the firm list and then its lines; the numbers; the investor names matched to the firms we hold.
  // The five firms and the count are saved in the report the first time it opens (founder, 22 Dec 2026), so it shows the same firms every
  // time: report_firms_save keeps the first one saved. If it cannot save (not installed), the firms of this opening are shown.
  const firmsPart = (async () => {
    const miList = await rpc('mi_list', { p_report: id });
    let saved = savedFirms(row.result && row.result.job);
    if (!saved) {
      const pick = firmsToSave(miList);
      if (pick) saved = savedFirms({ firms: await rpc('report_firms_save', { p_report: id, p_firms: pick }) }) || savedFirms({ firms: pick });
    }
    const top = saved ? saved.rows.map((f) => f.slug) : [];
    const miLines = top.length ? await rpc('mi_lines', { p_report: id, p_slugs: top }) : null;
    return { miList, miLines, saved };
  })();
  const names = backerNames(row.result);
  const [{ miList, miLines, saved }, numbers, slugs] = await Promise.all([
    firmsPart,
    rpc('report_view_numbers', { p_report: id }),   // null (not found, or the function is not installed yet): the blocks that need it show their empty state
    names.length ? rpc('report_firm_slugs', { p_names: names }) : Promise.resolve(null),   // null when the function is not installed: the names show as plain text
  ]);
  // The phrase of the score's range: chosen once at random and saved with the report (report_phrase_save: the first one saved wins).
  const score = row.result && row.result.scores ? row.result.scores.deck : null, key = rangeKey(score);
  let pick = null;
  if (key) {
    const saved = row.result.job && row.result.job.phrase;
    pick = valid(saved, key, PICS) ? saved : null;
    if (!pick) {
      const fresh = choose(key, PICS);
      const kept = await rpc('report_phrase_save', { p_report: id, p_pick: fresh });
      pick = valid(kept, key, PICS) ? kept : choose(key, PICS, fromId(id));
    }
  }
  return json({ view: buildView(id, row.result, numbers, pick ? show(pick, PICS) : null, { list: miList, lines: miLines, saved }, slugs && typeof slugs === 'object' ? slugs : null), id });
}
