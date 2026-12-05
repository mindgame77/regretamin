// The slide strip of the deck block scrolls sideways and follows the selected slide (founder, 4 Dec: slides 8-14 were never visible).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../launch/rn.css', import.meta.url), 'utf8');
const page = readFileSync(new URL('../launch/js/rn-page.js', import.meta.url), 'utf8');

test('the strip scrolls sideways and the tiles stay in one row', () => {
  assert.match(css, /\.rn-strip\{[^}]*overflow-x:auto/);
  assert.doesNotMatch(css, /\.rn-strip\{overflow:hidden\}/);
  assert.match(css, /\.rn-win\{[^}]*flex-wrap:nowrap;width:max-content/);
});

test('every paint moves the strip to the selected slide', () => {
  assert.match(page, /const paint = \(\) => \{[^}]*wireStrip\(root\); followTile\(\);/);
  assert.match(page, /\.rn-dtile\[aria-pressed=true\]/);
  assert.match(page, /s\.scrollLeft =/);
});

test('the scores strip scrolls away with the page (founder, 4 Dec, 23:02): it is not sticky', () => {
  const rule = css.match(/\.rn-ss\{[^}]*\}/)[0];
  assert.doesNotMatch(rule, /sticky/);
  assert.match(rule, /position:relative/);
});
