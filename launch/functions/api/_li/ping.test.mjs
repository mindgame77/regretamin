// People you know: the ping that wakes the research bot. No account and no names travel in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pingPeopleCheck } from '../li-ping.js';

test('no webhook set: nothing is sent', async () => { let n = 0; assert.equal(await pingPeopleCheck({}, async () => { n++; return { ok: true }; }), false); assert.equal(n, 0); });
test('the ping names the event only, and is signed when a secret is set', async () => {
  let got = null;
  const ok = await pingPeopleCheck({ DECK_BOT_WEBHOOK_URL: 'https://hook.example/x', DECK_BOT_WEBHOOK_SECRET: 's' }, async (url, opt) => { got = { url, opt }; return { ok: true }; });
  assert.equal(ok, true);
  const b = JSON.parse(got.opt.body);
  assert.deepEqual(Object.keys(b).sort(), ['event', 'sent_at']); assert.equal(b.event, 'people_check');
  assert.match(got.opt.headers['x-regretamin-signature'], /^t=\d+,v1=[0-9a-f]{64}$/);
});
test('a bot that is down changes nothing', async () => {
  assert.equal(await pingPeopleCheck({ DECK_BOT_WEBHOOK_URL: 'https://hook.example/x' }, async () => { throw new Error('down'); }), false);
});
