// Deals, this year. Year-only dates show the year. Sectors and Rounds use This year / Since 2021.
// Deals announced is all time, one bar per year. node --test tests/deal_year.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root), 'utf8');
const copy = JSON.parse(read('launch/copy.json'));
const js = read('launch/js/company.js');

function el() {
  const node = {
    hidden: false, innerHTML: '', textContent: '', style: {}, className: '', dataset: {},
    attrs: {},
    classList: { toggle() {}, add() {}, remove() {} },
    querySelector(sel) { return (node.kids && node.kids[sel]) || null; },
    querySelectorAll() { return []; },
    appendChild() {},
    setAttribute(k, v) { node.attrs[k] = v; },
    getAttribute(k) { return node.attrs[k]; },
    remove() {},
    insertAdjacentElement() {},
  };
  return node;
}
function mainEl() {
  const kids = {};
  const main = el();
  main.querySelector = (sel) => kids[sel] || null;
  main.querySelectorAll = () => main.charts || [];
  main.set = (sel, child) => { kids[sel] = child; return child; };
  return main;
}
const sandbox = {
  window: { REGRET: { copy } },
  document: { addEventListener() {}, getElementById() { return null; }, createElement: () => el(), body: { appendChild() {} } },
  console, URL, Intl, Date,
};
sandbox.window.window = sandbox.window;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(read('launch/js/dates.js'), sandbox, { filename: 'dates.js' });
vm.runInContext(js, sandbox, { filename: 'company.js' });
const { render } = sandbox.window.RegretCompany;

function paint(activity) {
  const main = mainEl();
  const act = main.set('.actw', el());
  const pmain = main.set('.pmain', el());
  main.set('.ph .m', el());
  const year = new Date().getFullYear();
  const charts = ['s', 'r', 'd'].map(k => {
    const tile = el();
    tile.attrs['data-chart'] = k;
    const sw = el();
    const box = el();
    tile.kids = { '.segw': sw, '.cc': box };
    tile.sw = sw;
    tile.box = box;
    return tile;
  });
  main.charts = charts;
  render(main, {
    open: true, checks: [],
    firm: { name: 'Example', slug: 'example' },
    activity, sections: [],
  });
  return { act: act.innerHTML, pmain: pmain.innerHTML, charts, year };
}

test('a year-only deal shows the year, and this year is counted in the browser', () => {
  const y = String(new Date().getFullYear());
  const { act } = paint({
    deals_12m: 99,
    latest_deal: { company: 'YearCo', date: y + '-01-01', date_precision: 'year', url: 'https://example.com/y' },
    deals: [
      { company: 'YearCo', date: y + '-01-01', date_precision: 'year', sector: 'Fintech' },
      { company: 'Full', date: y + '-03-02', date_precision: 'full date', sector: 'Health' },
      { company: 'Old', date: '2019-06-01', date_precision: 'full date', sector: 'Security' },
    ],
  });
  assert.match(act, /Deals, this year/);
  assert.match(act, />2</);
  assert.match(act, new RegExp('Last deal: YearCo · ' + y));
  assert.doesNotMatch(act, /Jan 1|last 12 mo|99/);
});

test('Sectors and Rounds have This year \/ All time, and Deals announced is all time with a year bar', () => {
  const y = String(new Date().getFullYear());
  const { charts } = paint({
    deals: [
      { company: 'YearCo', date: y + '-01-01', date_precision: 'year', sector: 'Fintech', round: 'Seed' },
      { company: 'YearTwo', date: y + '-04-02', date_precision: 'full date', sector: 'Health', round: 'Seed' },
      { company: 'YearThree', date: y + '-05-03', date_precision: 'full date', sector: 'Bio', round: 'Series A' },
      { company: 'Old', date: '2019-06-01', date_precision: 'full date', sector: 'Security', round: 'Series A' },
    ],
  });
  const [sectors, rounds, announced] = charts;
  assert.match(sectors.sw.innerHTML, /This year/);
  assert.match(sectors.sw.innerHTML, /Since 2021/);
  assert.doesNotMatch(sectors.sw.innerHTML, /12 months/);
  assert.match(rounds.sw.innerHTML, /This year/);
  assert.equal(announced.sw.innerHTML, '');
  assert.match(announced.box.innerHTML, new RegExp("'" + y.slice(2)));
  assert.match(announced.box.innerHTML, /'19/);
  assert.doesNotMatch(announced.box.innerHTML, /Jan|12 months/);
});

test('This year on Sectors and Rounds uses the same window as Deals, this year', () => {
  const fresh = {
    window: { REGRET: { copy } },
    document: { addEventListener() {}, getElementById() { return null; }, createElement: () => el(), body: { appendChild() {} } },
    console, URL, Intl, Date,
  };
  fresh.window.window = fresh.window;
  fresh.globalThis = fresh;
  vm.createContext(fresh);
  vm.runInContext(read('launch/js/dates.js'), fresh, { filename: 'dates.js' });
  vm.runInContext(js, fresh, { filename: 'company.js' });
  const now = new Date();
  const utcYear = now.getUTCFullYear();
  const start = now.getUTCMonth() < 5 ? utcYear - 1 : utcYear;
  const main = mainEl();
  const act = main.set('.actw', el());
  main.set('.pmain', el());
  main.set('.ph .m', el());
  const charts = ['s', 'r', 'd'].map(k => {
    const tile = el();
    tile.attrs['data-chart'] = k;
    const sw = el();
    const box = el();
    tile.kids = { '.segw': sw, '.cc': box };
    tile.sw = sw;
    tile.box = box;
    return tile;
  });
  main.charts = charts;
  fresh.window.RegretCompany.render(main, {
    open: true, checks: [],
    firm: { name: 'Example', slug: 'example' },
    activity: {
      deals: [
        { company: 'WinA', date: start + '-03-01', date_precision: 'full date', sector: 'Fintech', round: 'Seed' },
        { company: 'WinB', date: start + '-04-02', date_precision: 'full date', sector: 'Health', round: 'Seed' },
        { company: 'WinC', date: start + '-05-03', date_precision: 'full date', sector: 'Bio', round: 'Series A' },
        { company: 'Old', date: '2019-06-01', date_precision: 'full date', sector: 'Security', round: 'Series A' },
      ],
    },
    sections: [],
  });
  const [sectors, rounds] = charts;
  assert.match(act.innerHTML, /Deals, this year/);
  assert.match(act.innerHTML, />3</);
  assert.match(sectors.sw.innerHTML, /This year/);
  assert.match(rounds.sw.innerHTML, /This year/);
  assert.match(sectors.box.innerHTML, /aria-label="3 deals"/);
  assert.doesNotMatch(sectors.box.innerHTML, /No deals in this range|Security/);
  assert.doesNotMatch(rounds.box.innerHTML, /No deals in this range/);
  assert.match(rounds.box.innerHTML, /Seed/);
  assert.match(js, /RegretActivity\.inThisYear/);
  assert.doesNotMatch(js, /pacificYear/);
});

test('fewer than 3 deals this year hides the switch and shows all time', () => {
  const y = String(new Date().getFullYear());
  const { charts } = paint({
    deals: [
      { company: 'YearCo', date: y + '-01-01', date_precision: 'year', sector: 'Fintech', round: 'Seed' },
      { company: 'Old', date: '2019-06-01', date_precision: 'full date', sector: 'Security', round: 'Series A' },
    ],
  });
  assert.equal(charts[0].sw.innerHTML, '');
  assert.equal(charts[1].sw.innerHTML, '');
  assert.match(charts[0].box.innerHTML, /Security/);
  assert.match(charts[2].box.innerHTML, /'19/);
});
