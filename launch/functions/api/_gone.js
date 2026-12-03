// The answer of the closed old endpoints (/api/ready, /api/ready-view, /api/ready-demo, /api/research), 3 Dec 2026.
// The old "Am I ready to pitch?" flow ended at the switch-on; the report is made by /api/report. These addresses answer 410 to every method,
// before anything else: no sign-in check, no database call, no model call, no credits. The old code stays in each file as legacy*
// (nothing is deleted; only the new handler below is a route, because only onRequest* exports are).
export const GONE_MESSAGE = 'This address is closed. Reports are made on the home page, https://regretamin.com/';
export const gone = () => new Response(JSON.stringify({ error: 'gone', message: GONE_MESSAGE }), {
  status: 410, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
