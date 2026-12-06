// The phone score card (founder, 6 Dec): the picture sits beside the phrase at 108px on every screen height. It used to shrink to 56px on a tall phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const css = fs.readFileSync(new URL('../launch/rn-phone.css', import.meta.url), 'utf8');
test('phone score card: hero is a row with a 108px picture, not "display:contents", and no tall-screen growth of the phrase', () => {
  assert.ok(/\.rp-hero\{display:flex;align-items:center;gap:14px;flex:none\}\.rp-hero \.rp-pic\{flex:none;width:108px;height:108px/.test(css));
  assert.ok(!css.includes('.rp-hero{display:contents}'));
  assert.ok(!css.includes('@media (min-height:801px)'));
  assert.ok(!/rp-after\) \.rp-hero \.rp-pic\{width:84px/.test(css));          // the scores strip no longer shrinks the picture
});
