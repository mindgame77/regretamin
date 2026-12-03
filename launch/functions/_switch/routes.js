// Where the old addresses go since the switch-on (onboarding step 6). One pure function; _middleware.js answers with a 302.
// Nothing here reads a database or a variable. The same rules are in the home page's own script (pages/new_pages.py HOME_REDIRECT) and the
// static redirect pages, for hosts that serve the files without these functions; a test runs all of them on the same addresses.
//
//   /?view=...        a shared map link (flow, founders, pathfinders, hot, top ... and every other setting after it) -> /map/ with the query kept
//   /?paid=1&...      the return from Stripe -> /account/ (query kept: the sign-in claim reads it)
//   /?i=CODE          a friend's invite link -> /?signin=1&i=CODE (the one sign-in screen, in its "invited" wording)
//   /login/           the old sign-in page -> /?signin=1 (query kept; one sign-in for the whole site since 3 Dec)
//   /?pricing=1       the pricing popup -> /plans/
//   /home-new/        the private address of steps 3 to 5 -> /
//   /ready/           the old upload page: with ?report=<id> the new report, otherwise the home page
//   /account/score/   the old list of pitch reports -> /
export function redirectFor(input) {
  const u = new URL(input, 'https://regretamin.com');
  const p = u.pathname.replace(/\/index\.html$/, '/'), q = u.searchParams, s = u.search;
  const dir = p.endsWith('/') ? p : p + '/';
  if (dir === '/') {
    if (q.has('view')) return '/map/' + s;
    if (q.get('paid') === '1') return '/account/' + s;
    if (q.has('i') && q.get('signin') !== '1') return '/?signin=1&' + s.slice(1);
    if (q.get('pricing') === '1') return '/plans/';
    return null;
  }
  if (dir === '/login/') return '/?signin=1' + (s ? '&' + s.slice(1) : '');
  if (dir === '/home-new/') return '/' + s;
  if (dir === '/ready/') return /[?&]report=[^&]/.test(s) ? '/report-new/' + s : '/';
  if (dir === '/account/score/') return '/';
  return null;
}
