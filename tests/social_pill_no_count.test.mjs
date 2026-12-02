// A firm account linked from the firm's own site shows with the platform name when no count is known; never "null" or "0".
// Team cards still need a count. node --test tests/social_pill_no_count.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root), 'utf8');
const copy = JSON.parse(read('launch/copy.json'));
const sandbox = { window: { REGRET: { copy } }, document: { addEventListener() {}, getElementById() { return null; }, createElement() { return {}; } }, console, URL };
sandbox.window.window = sandbox.window; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(read('launch/js/dates.js'), sandbox, { filename: 'dates.js' });
vm.runInContext(read('launch/js/company.js'), sandbox, { filename: 'company.js' });
const { socialPills, teamCard } = sandbox.window.RegretCompany;

test('no count: icon and platform name, no number, no null or 0', () => {
  const h = socialPills({ firm: { social: [{ platform: 'linkedin', url: 'https://www.linkedin.com/company/x', followers: null }] } });
  assert.match(h, /href="https:\/\/www\.linkedin\.com\/company\/x"/);
  assert.match(h, /LinkedIn/);
  assert.doesNotMatch(h, /<b>|null|undefined|>0</);
});
test('with a count: unchanged, icon and compact count', () => {
  const h = socialPills({ firm: { social: [{ platform: 'x', url: 'https://x.com/a', followers: 412345 }] } });
  assert.match(h, /<b>412K<\/b>/);
});
test('a non-https link never shows', () => {
  assert.equal(socialPills({ firm: { social: [{ platform: 'x', url: 'http://x.com/a', followers: null }] } }), '');
});
test('team card with no count still shows no social pill', () => {
  const h = teamCard({ head: 'A B', kind: 'team', role: 'CEO', linkedin_url: 'https://www.linkedin.com/in/ab', linkedin_followers: null });
  assert.doesNotMatch(h, /class="sc soc"/);
});
