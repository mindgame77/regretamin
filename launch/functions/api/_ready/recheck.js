// The firms, checked again once the research has found the competitors (founder, 28 Nov 20:50).
// Before this, the research opened the picks made at report time, when only the competitors the deck named were known.
// Now the picker runs again with the competitors the research found (names and websites) plus the ones the deck named, and the
// research opens that list. The 2 firms the report already showed stay visible; one that turns out to hold a same-market
// competitor is not removed silently: it is marked "Holds a competitor: <name>" and moved below the others.
import { withPicks, READY_SCORE } from './rules.js';
import { PICK, GROUPS_AT } from './pick.js';

// The competitors to check: the research's first (they come with a website and a source), then the deck's, without repeats.
export function competitorsToCheck(researchRows, report, max = 20) {
  const seen = new Set(), names = [], sites = [];
  const key = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const add = (n, s) => { const k = key(n); if (!k || seen.has(k) || names.length >= max) return; seen.add(k); names.push(String(n).slice(0, 60)); sites.push(s || null); };
  for (const c of (researchRows && researchRows.competitors) || []) add(c.name, c.site);
  const named = (report && report.competitors_named) || [], nsites = (report && report.competitor_sites) || [];
  named.forEach((n, i) => add(n, nsites[i]));
  return { names, sites };
}

// shown: the firms the report already showed (2); answer: the picker's new answer; report: the report; sc: its stage check.
export function recheckFirms(shown, answer, report, sc) {
  const r = report || {};
  const deck = r.scores ? r.scores.deck : null, ready = deck == null || deck >= READY_SCORE, groups = deck == null || deck >= GROUPS_AT;
  const full = withPicks({ ...r, firms: [] }, answer, sc);
  const conflicts = (answer && answer.conflicts && typeof answer.conflicts === 'object') ? answer.conflicts : {};
  const shownSlugs = new Set((shown || []).map((f) => f.slug));
  const keep = (shown || []).filter((f) => !conflicts[f.slug]);
  const held = (shown || []).filter((f) => conflicts[f.slug]).map((f) => ({ ...f, tier: 'held', holds: conflicts[f.slug],
    reasons: [{ k: 'held', text: `Holds a competitor: ${conflicts[f.slug].join(', ')}.` }, ...(f.reasons || []).filter((x) => x.k !== 'held')] }));
  const fresh = full.firms.filter((f) => !shownSlugs.has(f.slug));
  const want = ready ? PICK.MAX_SHOWN : PICK.AIM_SHOWN;
  const main = keep.concat(fresh.filter((f) => f.tier !== 'feedback' && f.tier !== 'long')).slice(0, want)
    .map((f, i) => ({ ...f, tier: !groups ? 'aim' : i === 0 ? 'best' : i < PICK.TOP ? 'strong' : 'rest' }));
  const feedback = ready ? fresh.filter((f) => f.tier === 'feedback') : [];
  const long = fresh.filter((f) => f.tier === 'long');   // long shots stay last, in their own group
  const firms = main.concat(held, feedback, long).map((f, i) => ({ ...f, position: i + 1 }));
  return { firms, outstanding: full.outstanding || null, wider: !!full.wider,
    recheck: { done: true, held: held.map((f) => ({ slug: f.slug, holds: f.holds })), competitors: (answer && answer.competitors_held) || [] } };
}
