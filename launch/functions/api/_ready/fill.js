// Reports researched before 29 Nov 2026 (16:05 release) lack what the research now keeps: what each firm looks for (with its
// source and year) and each similar round's amount (the dot chart on "Your ask"). When such a report is opened, this fills them
// in from our database for the page only: read-only calls, nothing is saved, no model is asked, nothing is charged. "You have"
// lines are not made here (they need the model and are saved; see claude/report-round4-status-2026-11-29.md).
import { wantsOf, askLine, matchAsk, applyMatches } from './research.js';
import { parseModelJson } from './rules.js';

// rpc(fn, args) -> the database's answer or null. report: as the page will get it (after forPage).
export async function fillOld(report, rpc) {
  const r = report && typeof report === 'object' ? report : null;
  const x = r && r.research;
  if (r && (!x || typeof x !== 'object')) return withWords(r, rpc);
  const co = r.company || {};
  let research = x;
  const firms = (Array.isArray(r.firms) ? r.firms : []).filter((f) => f && f.slug && f.tier !== 'held');
  const inv = Array.isArray(x.investors) ? x.investors : [];
  // What each firm looks for: filled when the report has none, or has them without the firm's own words (made before 29 Nov
  // 17:04). "You have" lines already made are kept, by statement.
  const hasWants = inv.some((i) => i && (i.wants || []).length), hasQuotes = inv.some((i) => i && (i.wants || []).some((w) => w.quoted));
  if (firms.length && !hasQuotes) {
    const tips = await rpc('v2_ready_firm_tips', { p_slugs: firms.map((f) => f.slug) });
    const by = new Map((Array.isArray(tips) ? tips : []).map((t) => [t && t.slug, wantsOf(t && t.wants)]));
    const fresh = [...by.values()];
    if (fresh.some((w) => w.length) && (!hasWants || fresh.some((w) => w.some((q) => q.quoted)))) {
      const keepHave = (old, fresh) => { const h = new Map((old || []).filter((w) => w.have).map((w) => [String(w.id), w.have])); return fresh.map((w) => (h.has(String(w.id)) ? { ...w, have: h.get(String(w.id)) } : w)); };
      const have = new Set(inv.map((i) => i && i.slug));
      const investors = inv.map((i) => (by.get(i && i.slug) || []).length ? { ...i, wants: keepHave(i.wants, by.get(i.slug)) } : i)
        .concat(firms.filter((f) => !have.has(f.slug) && (by.get(f.slug) || []).length).map((f) => ({ slug: f.slug, name: f.name, apply: '', badges: [], wants: by.get(f.slug) })));
      research = { ...research, investors };
    }
  }
  const rr = x.rounds;
  if (rr && !(Array.isArray(rr.amounts) && rr.amounts.length >= 5)) {
    const o = await rpc('v2_ready_research', { p_names: [], p_domains: [], p_stage: String(x.stage || co.stage || 'Seed'), p_sector: String(co.sector || 'Other') });
    const g = o && o.rounds;
    const amts = g && Array.isArray(g.amounts) ? g.amounts.map(Number).filter((v) => v > 0).sort((a, b) => a - b).slice(0, 400) : [];
    if (g && Number(g.n) >= 5 && amts.length >= 5) {
      const n = { n: Number(g.n), p25: Number(g.p25), p50: Number(g.p50), p75: Number(g.p75), p90: Number(g.p90), amounts: amts, ...(Number(g.months) === 60 ? { months: 60 } : {}) };
      const { months: _m, ...keep } = rr;
      research = { ...research, rounds: { ...keep, ...n, line: askLine(rr.ask, n) } };
    }
  }
  return research === x ? report : { ...r, research: { ...research, filled_on_view: true } };
}

// "You have" for a report researched before the 29 Nov release (founder, 29 Nov 16:29: the design has They want and You have).
// Run once, when the founder opens the report: the same small model call as the research, from the deck's record, and only lines
// whose words are really in the record. Saved on the report with research.match.on_open, so it never runs twice, and it costs
// the founder nothing. stored: the saved report; shown: what fillOld gave the page. Returns the report to save, or null.
export async function addHaves(stored, shown, call) {
  const x = stored && stored.research, sx = shown && shown.research;
  if (!x || !sx || x.match || !stored.record) return null;
  const inv = Array.isArray(sx.investors) ? sx.investors : [];
  if (!inv.some((i) => i && Array.isArray(i.wants) && i.wants.length) || inv.some((i) => i && (i.wants || []).some((w) => w.have))) return null;
  const ask = matchAsk(stored.record, inv);
  if (!ask) return null;
  const m = await call(ask);
  const answer = m && m.text ? parseModelJson(m.text) : null;
  const got = answer ? applyMatches(inv, answer, stored.record) : null;
  const bySlug = new Map((got ? got.investors : inv).map((i) => [i.slug, i]));
  const old = Array.isArray(x.investors) ? x.investors : [];
  const kept = new Set(old.map((i) => i && i.slug));
  const investors = old.map((i) => (bySlug.has(i && i.slug) ? { ...i, wants: bySlug.get(i.slug).wants } : i))
    .concat([...bySlug.values()].filter((i) => !kept.has(i.slug)));
  const match = got ? { ok: true, matched: got.matched, model: m.model, tokens_in: m.in, tokens_out: m.out, on_open: new Date().toISOString() }
    : { ok: false, reason: (m && m.error) || 'unreadable', model: (m && m.model) || null, on_open: new Date().toISOString() };
  return { ...stored, research: { ...x, investors, match } };
}

// Before the research: the firms the report shows (the two free ones) get the firm's own words too, from the same read-only call.
async function withWords(r, rpc) {
  const firms = (Array.isArray(r.firms) ? r.firms : []).filter((f) => f && f.slug && f.tier !== 'held');
  if (!firms.length || firms.some((f) => Array.isArray(f.wants))) return r;
  const tips = await rpc('v2_ready_firm_tips', { p_slugs: firms.map((f) => f.slug) });
  const by = new Map((Array.isArray(tips) ? tips : []).map((t) => [t && t.slug, wantsOf(t && t.wants)]));
  if (![...by.values()].some((w) => w.length && w.some((x) => x.quoted))) return r;
  return { ...r, firms: r.firms.map((f) => (f && (by.get(f.slug) || []).length ? { ...f, wants: by.get(f.slug) } : f)) };
}
