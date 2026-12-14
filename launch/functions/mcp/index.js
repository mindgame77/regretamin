// POST https://regretamin.com/mcp: the MCP endpoint (Streamable HTTP, JSON answers, no sessions). Logic in ./_core.js.
// No token or a bad token: 401 with WWW-Authenticate pointing at our protected-resource metadata, so the assistant starts the sign-in.
import { handle, db, RESOURCE, SITE } from './_core.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id',
  'access-control-expose-headers': 'www-authenticate, mcp-session-id', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
const META = SITE + '/.well-known/oauth-protected-resource/mcp';

export function unauthorized(why) {
  return new Response(JSON.stringify({ error: 'unauthorized', error_description: why || 'Sign in to Regretamin' }), { status: 401,
    headers: { ...CORS, 'content-type': 'application/json', 'www-authenticate': `Bearer realm="Regretamin", resource_metadata="${META}"` } });
}
const json = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });

// Who is calling: the token must be a live Supabase session (also the tokens our OAuth server gives assistants).
async function whoIs(env, token, fetchImpl) {
  const r = await fetchImpl(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + token } });
  if (!r.ok) return null;
  return r.json();
}
function clientOf(token) {
  try { const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return p.client_id || null; } catch (e) { return null; }
}

export async function serve(request, env, fetchImpl = fetch) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method === 'GET' || request.method === 'DELETE') return new Response(null, { status: 405, headers: { ...CORS, allow: 'POST' } });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...CORS, allow: 'POST' } });
  const auth = request.headers.get('authorization') || '';
  const token = /^Bearer\s+(.+)$/i.exec(auth);
  if (!token) return unauthorized();
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Server not configured' } }, 500);
  const user = await whoIs(env, token[1], fetchImpl).catch(() => null);
  if (!user || !user.id) return unauthorized('Your Regretamin sign-in has expired');
  let body;
  try { body = await request.json(); } catch (e) { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  const ctx = { rpc: db(env, token[1], fetchImpl), client: clientOf(token[1]) };
  try {
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => handle(m, ctx)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
    }
    const out = await handle(body, ctx);
    return out ? json(out) : new Response(null, { status: 202, headers: CORS });
  } catch (e) {
    if (e && e.unauthorized) return unauthorized('Your Regretamin sign-in has expired');
    return json({ jsonrpc: '2.0', id: body && body.id !== undefined ? body.id : null, error: { code: -32603, message: 'Internal error' } }, 500);
  }
}

export const onRequest = (ctx) => serve(ctx.request, ctx.env || {});
export { RESOURCE };
