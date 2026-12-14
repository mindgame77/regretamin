// www.regretamin.com -> https://regretamin.com/ (path and query kept).
// /firms/ -> /investors/ (query kept).
// Since the switch-on the old addresses lead to the new pages (_switch/routes.js): a 302, never a 301, so a rollback is not remembered by browsers.
// /.well-known/oauth-*: sign-in discovery for the MCP server at /mcp (functions/mcp). Supabase Auth's OAuth 2.1 server signs people in.
import { redirectFor } from './_switch/routes.js';

const WK_HEADERS = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300' };
export async function wellKnown(u, env, fetchImpl = fetch) {
  const auth = (env.SUPABASE_URL || '') + '/auth/v1';
  if (u.pathname.startsWith('/.well-known/oauth-protected-resource')) {
    return new Response(JSON.stringify({ resource: 'https://regretamin.com/mcp', authorization_servers: [auth], bearer_methods_supported: ['header'],
      scopes_supported: ['openid', 'email', 'profile'], resource_name: 'Regretamin', resource_documentation: 'https://regretamin.com/connect/' }), { headers: WK_HEADERS });
  }
  // Older assistants look for the sign-in server's own description on our address: pass Supabase's along.
  const path = u.pathname === '/.well-known/openid-configuration' ? '/.well-known/openid-configuration/auth/v1' : '/.well-known/oauth-authorization-server/auth/v1';
  const r = await fetchImpl((env.SUPABASE_URL || '') + path).catch(() => null);
  if (!r || !r.ok) return new Response('{}', { status: 404, headers: WK_HEADERS });
  return new Response(await r.text(), { headers: WK_HEADERS });
}

export async function onRequest(ctx) {
  const u = new URL(ctx.request.url);
  if (u.hostname === 'www.regretamin.com') {
    u.hostname = 'regretamin.com'; u.protocol = 'https:'; u.port = '';
    return Response.redirect(u.toString(), 301);
  }
  if (u.pathname.startsWith('/.well-known/oauth-protected-resource') || u.pathname.startsWith('/.well-known/oauth-authorization-server') || u.pathname === '/.well-known/openid-configuration') {
    return wellKnown(u, ctx.env || {});
  }
  // The directory moved from /firms/ to /investors/.
  if (u.pathname === '/firms' || u.pathname === '/firms/' || u.pathname === '/firms/index.html') {
    u.pathname = '/investors/';
    return Response.redirect(u.toString(), 301);
  }
  if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') {
    const to = redirectFor(ctx.request.url);
    if (to) return Response.redirect(new URL(to + u.hash, u).toString(), 302);
  }
  return ctx.next();
}
