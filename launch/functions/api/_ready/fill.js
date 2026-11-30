// Reports researched before 29 Nov 2026 (16:05 release) lack what the research now keeps: what each firm looks for (with its
// source and year) and each similar round's amount (the dot chart on "Your ask"). When such a report is opened, this fills them
// in from our database for the page only: read-only calls, nothing is saved, no model is asked, nothing is charged. "You have"
// lines are not made here (they need the model and are saved; see claude/report-round4-status-2026-11-29.md).
import { wantsOf, askLine } from './research.js';

// rpc(fn, args) -> the database's answer or null. report: as the page will get it (after forPage).
export async function fillOld(report, rpc) {
  const r = report && typeof report === 'object' ? report : null;
  const x = r && r.research;
  if (!x || typeof x !== 'object') return report;
  const co = r.company || {};
  let research = x;
  const firms = (Array.isArray(r.firms) ? r.firms : []).filter((f) => f && f.slug && f.tier !== 'held');
  const inv = Array.isArray(x.investors) ? x.investors : [];
  if (firms.length && !inv.some((i) => i && Array.isArray(i.wants) && i.wants.length)) {
    const tips = await rpc('v2_ready_firm_tips', { p_slugs: firms.map((f) => f.slug) });
    const by = new Map((Array.isArray(tips) ? tips : []).map((t) => [t && t.slug, wantsOf(t && t.wants)]));
    if ([...by.values()].some((w) => w.length)) {
      const have = new Set(inv.map((i) => i && i.slug));
      const investors = inv.map((i) => (by.get(i && i.slug) || []).length ? { ...i, wants: by.get(i.slug) } : i)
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
