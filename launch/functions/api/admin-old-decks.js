// POST /api/admin-old-decks: a one-time clean-up of deck files whose report no longer exists (3 Dec 2026). Admin only.
//   { mode: 'count' }                  -> { files, bytes }              changes nothing
//   { mode: 'delete', expect: N }      -> { deleted, failed }           deletes exactly the old files, and only if there are N of them now
//
// "Old file" means, and only means (the same rule as scripts/count_orphan_decks.sql):
//   bucket decks:       no row in ready_reports has this file as deck_path
//   bucket deck-slides: the report id in the file's path (<user>/<report>/...) has no row in ready_reports
// A file of an existing report is never touched. If the count in delete mode differs from the count the admin was just shown, or anything
// cannot be read in full, nothing is deleted. Storage refuses a delete from the database, so it goes through the storage service here.
//
// The lock: the caller's own token is asked analytics_is_admin() (the check the Admin page already uses). Anyone else gets 404 "not found",
// before the service key is read or anything is listed. Responses and logs carry counts only: no file names, no paths, no user ids.
// Needs the Pages secret SUPABASE_SERVICE_KEY (the service-role key) in addition to SUPABASE_URL and SUPABASE_ANON_KEY.

const BUCKETS = ['decks', 'deck-slides'];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const notFound = () => json({ error: 'not found' }, 404);
const PAGE = 1000, CHUNK = 100, MAX_DEPTH = 4, MAX_FILES = 20000;

// Every report row we need to compare against, read in full (a short or failed read stops everything: a missing row would make a live
// report's file look old).
async function readReports(SB, svc, f) {
  const ids = new Set(), paths = new Set();
  for (let from = 0; ; from += PAGE) {
    const r = await f(`${SB}/rest/v1/ready_reports?select=id,deck_path&order=id`, { headers: { ...svc, range: `${from}-${from + PAGE - 1}`, 'range-unit': 'items' } });
    if (!r.ok) throw new Error('reports');
    const rows = await r.json();
    if (!Array.isArray(rows)) throw new Error('reports');
    for (const x of rows) { if (x.id != null) ids.add(String(x.id)); if (x.deck_path) paths.add(String(x.deck_path)); }
    if (rows.length < PAGE) break;
  }
  return { ids, paths };
}

// Every object of a bucket: the storage service lists one folder level at a time (a folder has no id).
async function listBucket(SB, svc, f, bucket) {
  const out = [];
  const walk = async (prefix, depth) => {
    if (depth > MAX_DEPTH) throw new Error('too deep');
    for (let offset = 0; ; offset += PAGE) {
      const r = await f(`${SB}/storage/v1/object/list/${bucket}`, { method: 'POST', headers: svc, body: JSON.stringify({ prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }) });
      if (!r.ok) throw new Error('list');
      const items = await r.json();
      if (!Array.isArray(items)) throw new Error('list');
      for (const it of items) {
        if (!it || typeof it.name !== 'string') throw new Error('list');
        const full = prefix ? `${prefix}/${it.name}` : it.name;
        if (it.id == null) await walk(full, depth + 1);
        else { out.push({ name: full, size: Number(it.metadata && it.metadata.size) || 0 }); if (out.length > MAX_FILES) throw new Error('too many'); }
      }
      if (items.length < PAGE) break;
    }
  };
  await walk('', 0);
  return out;
}

// The old files, as { bucket, name, size }. Pure rule on top of the two reads.
export function oldFiles(reports, listed) {
  const old = [];
  for (const o of listed.decks) if (!reports.paths.has(o.name)) old.push({ bucket: 'decks', name: o.name, size: o.size });
  for (const o of listed['deck-slides']) if (!reports.ids.has(o.name.split('/')[1] || '')) old.push({ bucket: 'deck-slides', name: o.name, size: o.size });
  return old;
}

async function find(SB, svc, f) {
  const reports = await readReports(SB, svc, f);
  const listed = {};
  for (const b of BUCKETS) listed[b] = await listBucket(SB, svc, f, b);
  return oldFiles(reports, listed);
}

export async function handle(request, env, f) {
  env = env || {};
  const SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (request.method !== 'POST' || !SB || !ANON || !token) return notFound();
  // Admin check with the caller's own token, before anything else. Anything but a clean "true" is "not found".
  let ok = false;
  try {
    const r = await f(`${SB}/rest/v1/rpc/analytics_is_admin`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}' });
    ok = r.ok && (await r.json()) === true;
  } catch (e) { ok = false; }
  if (!ok) return notFound();

  let body = null;
  try { body = await request.json(); } catch (e) { body = null; }
  const mode = body && body.mode;
  if (mode !== 'count' && mode !== 'delete') return json({ error: 'bad_request' }, 400);
  const KEY = env.SUPABASE_SERVICE_KEY;
  if (!KEY) return json({ error: 'not_configured' }, 503);
  const svc = { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };

  let old;
  try { old = await find(SB, svc, f); } catch (e) { return json({ error: 'could_not_read' }, 502); }   // nothing is changed on any failure
  const files = old.length, bytes = old.reduce((n, o) => n + o.size, 0);
  if (mode === 'count') return json({ files, bytes });

  if (!Number.isInteger(body.expect) || body.expect !== files) return json({ error: 'changed', files, bytes }, 409);   // not the count just shown: delete nothing
  let deleted = 0, failed = 0;
  for (const bucket of BUCKETS) {
    const names = old.filter((o) => o.bucket === bucket).map((o) => o.name);
    for (let i = 0; i < names.length; i += CHUNK) {
      const part = names.slice(i, i + CHUNK);
      try {
        const r = await f(`${SB}/storage/v1/object/${bucket}`, { method: 'DELETE', headers: svc, body: JSON.stringify({ prefixes: part }) });
        const got = r.ok ? await r.json() : null;
        const n = Array.isArray(got) ? got.length : 0;
        deleted += n; failed += part.length - n;
      } catch (e) { failed += part.length; }
    }
  }
  console.log(`admin-old-decks: deleted ${deleted}, failed ${failed}`);   // counts only
  return json({ deleted, failed });
}

export async function onRequest(ctx) { return handle(ctx.request, ctx.env, fetch); }
