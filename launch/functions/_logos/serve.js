// /assets/logos/<file> from the R2 bucket regretamin-logos (binding LOGOS), 14 Dec 2026 (claude/plans/logos-to-storage.md).
// The logos left the website code so a new logo never needs a deploy: upload it to the bucket under the same name and it is served.
// Same addresses as before, so no page changes:
//   f-<slug>.png, s-<id>.png, c-<slug>.png, u-<slug>.png   the picture, from the bucket (404 when missing, so pages show initials)
//   firms.json      which firms have a logo: the f-*.png names in the bucket, as before ["sequoia", ...]
//   companies.json  which companies have a logo: the c-*.png names, as before
//   startups.json   a file kept in the bucket (lower-case startup name -> startup id), as before
//   startup-ids.json  the ids of all startups with a logo (the s-*.png names, as numbers): read by v2_startup_logos_sync()
// Answers are kept in the edge cache: pictures a day, the two made lists 10 minutes, a missing file an hour.
const NAME = /^[a-z0-9][a-z0-9._-]{0,200}\.(png|json)$/;
export const LISTS = { 'firms.json': 'f-', 'companies.json': 'c-', 'startup-ids.json': 's-' };
const TYPES = { png: 'image/png', json: 'application/json' };
const DAY = 'public, max-age=86400', TEN_MIN = 'public, max-age=600', HOUR = 'public, max-age=3600';

const notFound = (cache) => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain', 'cache-control': cache || 'no-store' } });

// Every name in the bucket with this start, as the list files always held them: "f-sequoia.png" -> "sequoia".
export async function listNames(bucket, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor, limit: 1000 });
    for (const o of page.objects) if (o.key.endsWith('.png')) out.push(o.key.slice(prefix.length, -4));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out.sort();
}

export async function logoResponse(name, bucket) {
  if (!bucket || !NAME.test(name)) return notFound();
  if (LISTS[name]) {
    let names = await listNames(bucket, LISTS[name]);
    if (name === 'startup-ids.json') names = names.filter((n) => /^[0-9]+$/.test(n)).map(Number).sort((a, b) => a - b);
    return new Response(JSON.stringify(names), { headers: { 'content-type': TYPES.json, 'cache-control': TEN_MIN } });
  }
  const obj = await bucket.get(name);
  if (!obj) return notFound(HOUR);
  const h = new Headers({ 'content-type': (obj.httpMetadata && obj.httpMetadata.contentType) || TYPES[name.split('.').pop()], 'cache-control': name.endsWith('.json') ? TEN_MIN : DAY });
  if (obj.httpEtag) h.set('etag', obj.httpEtag);
  return new Response(obj.body, { headers: h });
}

export async function serveLogo(ctx) {
  const { request, env, params } = ctx;
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const parts = [].concat(params && params.path != null ? params.path : []);
  const name = parts.length === 1 ? String(parts[0]) : '';
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL('/assets/logos/' + name, request.url).toString());   // the ?v= tag does not split the cache
  let res = cache && name ? await cache.match(key) : null;
  if (!res) {
    res = await logoResponse(name, env && env.LOGOS);
    if (cache && name && res.headers.get('cache-control') !== 'no-store') {
      const keep = res.clone();
      const put = cache.put(key, keep);
      if (ctx.waitUntil) ctx.waitUntil(put); else await put;
    }
  }
  return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
}
