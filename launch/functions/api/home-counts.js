// GET /api/home-counts: the four numbers on the new home page and how many of each were added in the last 7 days.
// Reads the database function v2_home_counts() (counts only: no names, no ids) and keeps the answer for 15 minutes, so a visit does not
// cost a count. Public: these are the same totals the map shows. What each number means: project doc claude/home-counts.md.
// A number that could not be read is left out. The page then shows the tile without it; it never shows a made-up number.
const KEEP = 900;   // seconds
const KINDS = ['deals', 'firms', 'startups', 'cases'];
const whole = (v) => (Number.isInteger(v) && v >= 0 ? v : null);

// Only whole numbers get through, whatever the database answers.
export function clean(data) {
  const out = {};
  for (const k of KINDS) {
    const s = data && typeof data === 'object' ? data[k] : null, n = whole(s && s.n), week = whole(s && s.week);
    out[k] = {};
    if (n !== null && n > 0) out[k].n = n;
    if (n !== null && n > 0 && week !== null && week > 0) out[k].week = week;
  }
  return out;
}

const json = (o, status, cache) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

export async function onRequestGet(ctx) {
  const env = ctx.env || {}, SB = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY;
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const key = new Request(new URL('/api/home-counts?k=2', ctx.request.url).toString(), { method: 'GET' });   // k: raise it when a number's meaning changes, so the kept answer is dropped
  if (cache) { const hit = await cache.match(key); if (hit) return hit; }
  if (!SB || !ANON) return json({ error: 'not_configured' }, 503, 'no-store');
  let data = null;
  try {
    const r = await fetch(`${SB}/rest/v1/rpc/v2_home_counts`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${ANON}`, 'content-type': 'application/json' }, body: '{}' });
    if (r.ok) data = await r.json();
  } catch (e) { data = null; }
  if (!data || typeof data !== 'object') return json({ error: 'unavailable' }, 502, 'no-store');
  const res = json(clean(data), 200, `public, max-age=${KEEP}`);
  if (cache && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
