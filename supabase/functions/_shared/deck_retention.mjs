// The daily removal of original decks, as plain JavaScript so it runs in the Edge Function (Deno) and in the node tests.
// claude/plans/slide-pictures.md, part 2. One run: ask the database which decks are due, then either write the list
// (mode 'list', the start) or remove the files through the Storage API (mode 'delete', after the founder's yes) and record each.
// Never SQL on storage rows; never a report row deleted. The pictures (bucket deck-slides) and the report stay.
export const DAYS = 3;    // the one constant: days after the report before its original PDF is removed
export const BATCH = 100; // files per Storage API call

// deps: { rpc(name, args) -> data, removeFiles(paths) -> { removed: string[] } | throws }
export async function runRetention(deps, opts = {}) {
  const days = opts.days || DAYS;
  const mode = (await deps.rpc('deck_retention_mode', {})) === 'delete' ? 'delete' : 'list';
  const due = (await deps.rpc('deck_retention_due', { p_days: days, p_limit: opts.limit || 200 })) || [];
  const out = { mode, days, looked: due.length, would_delete: 0, deleted: 0, already_gone: 0, errors: 0 };
  if (mode === 'list') {
    for (const d of due) { await deps.rpc('deck_retention_record', { p_report: d.report_id, p_mode: 'list', p_action: 'would_delete' }); out.would_delete++; }
    return out;
  }
  for (let i = 0; i < due.length; i += BATCH) {
    const part = due.slice(i, i + BATCH);
    let removed = null, err = null;
    try { removed = new Set(((await deps.removeFiles(part.map((d) => d.deck_path))) || {}).removed || []); } catch (e) { err = String(e && e.message || e).slice(0, 300); }
    for (const d of part) {
      const action = err ? 'error' : removed.has(d.deck_path) ? 'deleted' : 'already_gone';   // a file the store did not have is gone already
      await deps.rpc('deck_retention_record', { p_report: d.report_id, p_mode: 'delete', p_action: action, p_error: err });
      out[action === 'error' ? 'errors' : action]++;
    }
  }
  return out;
}

// The pictures of one report, or of every report of one person: listed and removed through the Storage API. Used when a report
// or an account is deleted (the founder's own delete on My score does the same in the browser, under the owner rules).
// deps: { list(prefix) -> [{ name, id }] (a folder has no id), remove(paths) }
export async function removeFolder(deps, prefix) {
  const files = [];
  const walk = async (p) => { for (const e of (await deps.list(p)) || []) { if (e.id) files.push(p + e.name); else await walk(p + e.name + '/'); } };
  await walk(prefix.endsWith('/') ? prefix : prefix + '/');
  for (let i = 0; i < files.length; i += BATCH) await deps.remove(files.slice(i, i + BATCH));
  return files.length;
}
