// www.regretamin.com -> https://regretamin.com/ (path and query kept).
// /firms/ -> /investors/ (query kept).
// Since the switch-on the old addresses lead to the new pages (_switch/routes.js): a 302, never a 301, so a rollback is not remembered by browsers.
import { redirectFor } from './_switch/routes.js';
export async function onRequest(ctx) {
  const u = new URL(ctx.request.url);
  if (u.hostname === 'www.regretamin.com') {
    u.hostname = 'regretamin.com'; u.protocol = 'https:'; u.port = '';
    return Response.redirect(u.toString(), 301);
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
