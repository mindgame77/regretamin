import test from 'node:test';
import assert from 'node:assert/strict';
import { redirectFor } from './routes.js';
import { statusOf } from '../api/report-status.js';

const R = (u) => redirectFor('https://regretamin.com' + u);

test('every shared map link opens the map with the same view and settings', () => {
  for (const q of ['?view=flow&zoom=us', '?view=flow', '?view=founders', '?view=pathfinders', '?view=hot&days=90&firms=all', '?view=top',
    '?view=founders&fk=unis&fm=blocks', '?view=flow&unit=num&sectors=AI%7CFintech&stages=Seed&from=4&to=14&place=Berlin', '?view=something-new&zoom=eu'])
    assert.equal(R('/' + q), '/map/' + q, q);
  assert.equal(R('/index.html?view=flow'), '/map/?view=flow');
});
test('a home page address without a view stays the home page', () => {
  for (const q of ['', '?utm_source=x', '?resume=1', '?signin=1', '?ref=abc']) assert.equal(R('/' + q), null, q);
});
test('the Stripe return, an invite link and the pricing popup keep working', () => {
  assert.equal(R('/?paid=1&session_id=cs_test_1'), '/account/?paid=1&session_id=cs_test_1');
  assert.equal(R('/?i=ABCD1234'), '/?signin=1&i=ABCD1234');   // the one sign-in screen, invited wording
  assert.equal(R('/?signin=1&i=ABCD1234'), null);              // and it stays there: no loop
  assert.equal(R('/login/'), '/?signin=1'); assert.equal(R('/login/?i=ABCD1234'), '/?signin=1&i=ABCD1234');   // the old sign-in page forwards
  assert.equal(R('/?pricing=1'), '/plans/');
  assert.equal(R('/?paid=0'), null);
});
test('the old addresses lead to the new pages', () => {
  assert.equal(R('/home-new/'), '/');
  assert.equal(R('/home-new/?resume=1'), '/?resume=1');
  assert.equal(R('/home-new'), '/');
  assert.equal(R('/ready/'), '/');
  assert.equal(R('/ready/?demo=finished-8'), '/');
  assert.equal(R('/ready/?report=11111111-2222-3333-4444-555555555555'), '/report-new/?report=11111111-2222-3333-4444-555555555555');
  assert.equal(R('/ready/?report=abc&pdf=1'), '/report-new/?report=abc&pdf=1');
  assert.equal(R('/account/score/'), null);   // My score is a real page again (3 Dec): the list of the account's reports
});
test('the new report pages and every other page are left alone', () => {
  for (const u of ['/report-new/?report=a', '/report-phone/?report=a', '/map/?view=flow', '/investors/', '/vc/a16z/', '/privacy/', '/account/', '/api/report', '/api/report-status'])
    assert.equal(R(u), null, u);
});
test('the home page script and the server give the same answer', async () => {
  const fs = await import('node:fs'), vm = await import('node:vm');
  const py = fs.readFileSync(new URL('../../pages/new_pages.py', import.meta.url), 'utf8');
  const m = py.match(/HOME_REDIRECT = \(([\s\S]*?)\)\n\n\n/)[1];
  const src = [...m.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]).join('');
  for (const q of ['?view=flow&zoom=us', '?view=founders', '?paid=1&session_id=s', '?i=ABCD', '?pricing=1', '', '?utm_source=x', '?resume=1']) {
    let went = null;
    const loc = { search: q, hash: '', replace: (t) => { went = t; } };
    vm.runInNewContext(src, { location: loc, URLSearchParams });
    assert.equal(went, R('/' + q), q);
  }
});
test('the report status reads only the private switch', () => {
  for (const v of ['0', 'off', ' OFF ']) assert.deepEqual(statusOf({ REPORT_ONE: v }), { open: false }, String(v));
  for (const v of [undefined, '', '1', 'on', 'ON', 'a@x.io,b@y.io']) assert.deepEqual(statusOf({ REPORT_ONE: v }), { open: true }, v);
  assert.deepEqual(statusOf({}), { open: true });   // live: open unless the variable says off
});
