import { gone } from './_gone.js';
// CLOSED (3 Dec 2026): every method answers 410 before anything else runs. The old handler below is kept as legacyGet and is not a route.
export const onRequest = gone;
// GET /api/ready-demo?name=<state>  Invented example reports for reviewing the report page (redesign, build plan step 1).
// Preview hosts only (*.pages.dev, and a developer's own machine): on regretamin.com this answers 404 and the page never asks.
// No sign-in, no database, no deck: the examples live in ./_ready/demo.js. GET /api/ready-demo lists the states.
import { DEMOS, demoHost } from './_ready/demo.js';
import { forPage } from './_ready/pick.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export async function legacyGet(ctx) {
  const url = new URL(ctx.request.url);
  if (!demoHost(url.host)) return new Response('Not found', { status: 404 });
  const name = url.searchParams.get('name');
  if (!name) return json({ demos: Object.entries(DEMOS).map(([k, d]) => ({ name: k, title: d.title, address: '/ready/?demo=' + k })) });
  const d = Object.prototype.hasOwnProperty.call(DEMOS, name) ? DEMOS[name] : null;
  if (!d) return json({ error: 'unknown_demo' }, 404);
  // what pressing "Unlock" does in this example: another example's report, or an answer the real research can give
  const after = d.research && DEMOS[d.research] ? { report: forPage(DEMOS[d.research].report) } : d.research ? { error: d.research } : null;
  return json({ name, title: d.title, report: forPage(d.report), after, wait: !!d.wait, pics: !!d.pics });
}
