// /i/<code>: a personal invite link (invite friends; founder, 28 Nov 2026). It only sends the visitor to the sign-in page (since the switch-on the home page is the deck box) with the code in the address;
// js/rn-home-page.js keeps the code in this browser and shows the sign-up screen in its "invited" wording. The database decides whether the code counts
// (redeem_invite, after the friend's first sign-in): nothing here grants anything or knows whose code it is.
export async function onRequest(ctx) {
  const code = String((ctx.params && ctx.params.code) || '').toUpperCase();
  const to = new URL('/', ctx.request.url); to.searchParams.set('signin', '1');   // the one sign-in screen (3 Dec); it keeps the code in this browser
  if (/^[A-Z0-9]{4,12}$/.test(code)) to.searchParams.set('i', code);
  return Response.redirect(to.toString(), 302);
}
