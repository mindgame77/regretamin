/* My investors, step 4: Save. The bookmark and the cross in the last column, the order (saved first, crossed last), saved firms that are
   not on the list, and search over the startup's tab. Pure functions with no page access, so they can be tested; launch/js/my-investors.js
   draws with them. Loaded only while the private switch is on. Rules: claude/my-investors-rules.md ("Order", "Saved firms and search"). */
(function (root) {
  const RANK = { gold: 1, green: 2, blue: 3, q: 4, red: 5 };
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const rank = (f) => RANK[f.light] || 6;                       // a row with no light comes after the lit ones

  // The firms of a startup's tab in the order of the rules file. firms: the list (engine order), extra: saved firms not on it (no light),
  // saves: [{slug, state}]. Returns [{ f, state }] where state is 'saved', 'crossed' or ''.
  //   saved: first (lit ones in the engine's order, then the ones with no light, most deals at the stage in 2 years first)
  //   then the rest of the list in the engine's order, with red last (the engine already puts it there)
  //   crossed: at the bottom, in the engine's order
  function order(firms, extra, saves) {
    const st = {}; (saves || []).forEach((s) => { st[s.slug] = s.state; });
    const have = {}; (firms || []).forEach((f) => { have[f.slug] = true; });
    const off = (extra || []).filter((f) => f && f.slug && !have[f.slug] && st[f.slug] === 'saved');
    const idx = {}; (firms || []).forEach((f, i) => { idx[f.slug] = i; });
    const mk = (f) => ({ f: f, state: st[f.slug] || '' });
    const all = (firms || []).map(mk);
    const saved = all.filter((x) => x.state === 'saved').concat(off.sort((a, b) => (b.stage2 || 0) - (a.stage2 || 0) || String(a.name).localeCompare(String(b.name))).map(mk));
    saved.sort((a, b) => {
      const ra = a.f.light ? rank(a.f) : 9, rb = b.f.light ? rank(b.f) : 9;
      return ra - rb || (idx[a.f.slug] == null ? 1e9 : idx[a.f.slug]) - (idx[b.f.slug] == null ? 1e9 : idx[b.f.slug]) || 0;
    });
    // a saved red firm is still a saved firm: it sits with the saved, red light on
    return saved.concat(all.filter((x) => x.state === '')).concat(all.filter((x) => x.state === 'crossed'));
  }

  // Letters only, no accents, lower case: "Sequoia" finds "sequoia capital" and "Ünal" finds "unal".
  const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const matches = (q, name) => { const a = fold(q); return a.length > 0 && fold(name).indexOf(a) !== -1; };

  // Search on the startup's tab: the rows already on the tab that match, in the tab's order, then the firms the server found that are not on
  // the tab (numbers, no light; a saved or crossed firm found this way keeps its mark). ordered: order(...) output; found: mi_find's firms.
  function search(q, ordered, found, saves) {
    const hit = ordered.filter((x) => matches(q, x.f.name));
    const have = {}; ordered.forEach((x) => { have[x.f.slug] = true; });
    const st = {}; (saves || []).forEach((s) => { st[s.slug] = s.state; });
    const more = (found || []).filter((f) => f && f.slug && !have[f.slug] && matches(q, f.name)).map((f) => ({ f: f, state: st[f.slug] || '', found: true }));
    return hit.concat(more);
  }

  // ---- Sorting the column headers (step 5, items 6). The rules are the live list's: first press of a text column sorts A to Z, of a number
  // column biggest first; the same header again flips it; blanks stay last both ways. One more: a third press goes back to the engine's order.
  const TEXT_FIRST = { name: true, place: true, fit: true };      // fit: gold first
  // cur: { key, asc } or null. Returns the new state: a different key starts that key; the same key flips; a flipped key clears.
  function nextSort(cur, key) {
    if (!cur || cur.key !== key) return { key: key, asc: !!TEXT_FIRST[key] };
    if (cur.asc === !!TEXT_FIRST[key]) return { key: key, asc: !cur.asc };
    return null;
  }
  const textOf = (f, key) => String(key === 'name' ? f.name : [f.city, f.state && f.country === 'US' ? f.state : ''].filter(Boolean).join(', ') || f.country || '');
  // rows: order(...)/search(...) output. sort: { key, asc } or null (then rows come back as they are, the engine's order).
  // by: { activity(f) -> rank number or null, want(f) -> count } for the two columns that need data this file does not hold.
  // The groups of the rules file stay: saved, then the rest, then crossed out; found rows after the tab's own; each group sorts inside itself.
  function sortRows(rows, sort, by) {
    if (!sort || !sort.key) return rows;
    const dir = sort.asc ? 1 : -1, k = sort.key, by2 = by || {};
    const grp = (x) => (x.state === 'saved' ? 0 : x.state === 'crossed' ? 3 : x.found ? 2 : 1);
    const val = (f) => {
      if (k === 'name' || k === 'place') { const t = textOf(f, k); return t ? t : null; }
      if (k === 'fit') return RANK[f.light] || null;                          // gold, green, blue, question mark, red; no light last
      if (k === 'activity') { const r = by2.activity ? by2.activity(f) : null; return r == null ? null : r; }
      if (k === 'want') { const n = by2.want ? by2.want(f) : 0; return n > 0 ? n : null; }
      const n = Number(f[k]); return Number.isFinite(n) ? n : null;          // stage2, stage5, sector5, geo5: a 0 is a number
    };
    const cmpName = (a, b) => String(a.f.name || '').localeCompare(String(b.f.name || ''));
    return rows.map((x, i) => ({ x: x, i: i })).sort((A, B) => {
      const g = grp(A.x) - grp(B.x);
      if (g) return g;
      const a = val(A.x.f), b = val(B.x.f);
      if (a == null || b == null) { if (a == null && b == null) return cmpName(A.x, B.x) || A.i - B.i; return a == null ? 1 : -1; }
      const d = typeof a === 'string' ? a.localeCompare(b) : a - b;
      return d ? d * dir : (cmpName(A.x, B.x) * (k === 'activity' ? dir : 1)) || A.i - B.i;
    }).map((o) => o.x);
  }

  // The two buttons. A pressed bookmark means saved, a pressed cross means crossed out; pressing either again clears it.
  const BM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
  const XX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function cell(state, name) {
    const n = esc(name || 'this firm');
    return '<span class="mi-sv">'
      + '<button type="button" class="mi-bm' + (state === 'saved' ? ' on' : '') + '" data-act="saved" aria-pressed="' + (state === 'saved') + '" aria-label="' + (state === 'saved' ? 'Remove ' + n + ' from saved' : 'Save ' + n) + '" title="' + (state === 'saved' ? 'Saved' : 'Save') + '">' + BM + '</button>'
      + '<button type="button" class="mi-xx' + (state === 'crossed' ? ' on' : '') + '" data-act="crossed" aria-pressed="' + (state === 'crossed') + '" aria-label="' + (state === 'crossed' ? 'Bring ' + n + ' back' : 'Cross out ' + n) + '" title="' + (state === 'crossed' ? 'Crossed out' : 'Cross out') + '">' + XX + '</button>'
      + '</span>';
  }
  // What pressing a button does: the same button again clears, the other one switches.
  const next = (state, act) => (state === act ? null : act);
  // The saves list after one change (a copy).
  function apply(saves, slug, state) {
    const out = (saves || []).filter((s) => s.slug !== slug);
    if (state) out.unshift({ slug: slug, state: state });
    return out;
  }

  const api = { order: order, search: search, matches: matches, fold: fold, cell: cell, next: next, apply: apply, nextSort: nextSort, sortRows: sortRows };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MiSave = api;
})(typeof window !== 'undefined' ? window : this);
