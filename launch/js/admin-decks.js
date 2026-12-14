// Admin page: the one-time "Delete old deck files" line (3 Dec 2026). Talks to /api/admin-old-decks, which does the work and the admin check.
// Shows "Old deck files: N files, X MB" and a button; the button asks once, deletes, then shows "Deleted N files" and goes when the count is 0.
// Counts only: no file names anywhere.
(function () {
  const mb = (b) => { const m = (Number(b) || 0) / 1048576; return (m >= 100 ? Math.round(m) : Math.round(m * 10) / 10) + ' MB'; };
  const plural = (n) => n + (n === 1 ? ' file' : ' files');
  function line(st) {
    if (st.error) return `<span>Old deck files: could not count just now.</span>`;
    return `<span>Old deck files: ${plural(st.files)}, ${mb(st.bytes)}</span>` + (st.done != null ? ` <b>Deleted ${plural(st.done)}</b>` : '')
      + (st.files > 0 ? ` <button type="button" id="adm-olddecks-go" class="btn">Delete old deck files</button>` : '');
  }
  const call = (fetchImpl, token, body) => fetchImpl('/api/admin-old-decks', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json().then((j) => ({ ok: r.ok, status: r.status, j })));

  // host: an element to draw into; env: { token, fetch, confirm } (injected so it can be tested).
  async function mount(host, env) {
    const st = { files: 0, bytes: 0, done: null, error: false };
    const draw = () => {
      host.innerHTML = line(st);
      const go = host.querySelector('#adm-olddecks-go');
      if (go) go.addEventListener('click', run);
    };
    const count = async () => {
      try { const r = await call(env.fetch, env.token, { mode: 'count' }); if (!r.ok) throw new Error(); st.files = r.j.files; st.bytes = r.j.bytes; st.error = false; }
      catch (e) { st.error = true; }
    };
    async function run() {
      const shown = st.files;
      if (!env.confirm(`Delete ${plural(shown)} for good? This cannot be undone.`)) return;
      let res = null;
      try { res = await call(env.fetch, env.token, { mode: 'delete', expect: shown }); } catch (e) { res = null; }
      if (res && res.ok) { st.done = res.j.deleted; await count(); }
      else if (res && res.status === 409) { st.files = res.j.files; st.bytes = res.j.bytes; st.done = null; }   // it changed since it was shown: nothing was deleted, show the new count
      else { st.error = true; }
      draw();
    }
    await count(); draw();
    return st;
  }
  const api = { mount, line, mb };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.AdminDecks = api;
})();
