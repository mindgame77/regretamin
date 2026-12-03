// GET /api/report-status: is the report open? The home page asks this before it takes a deck, so a visitor is never walked through a
// sign-in and an upload that /api/report would then answer with 404.
// It reads only the private switch (REPORT_ONE, _report/job.js switchState): no database, no sign-in, nothing stored.
//   { open: true }                      REPORT_ONE is "1" or "on" (everyone), or a list of e-mail addresses (the private test: the server
//                                       still checks each visitor in /api/report, so the page lets them try)
//   { open: false }                     REPORT_ONE is unset, empty, "0" or "off"
import { switchState } from './_report/job.js';

export function statusOf(env) {
  const sw = switchState(env);
  return { open: !!sw.on };
}
export async function onRequestGet(ctx) {
  return new Response(JSON.stringify(statusOf(ctx.env || {})), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
