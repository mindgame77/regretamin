// People you know: reading LinkedIn's file and drawing the cell. Invented names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('./people-you-know.js');

const NOTE = 'Notes:\n"When exporting your connection data, you may notice that some of the email addresses are missing. More, with a comma."\n\n';
const HEAD = 'First Name,Last Name,URL,Email Address,Company,Position,Connected On\n';
const CSV = NOTE + HEAD
  + 'Mara,Lindqvist,https://www.linkedin.com/in/mara-lindqvist,,Lumen Seed,Partner,16 Dec 2026\n'
  + 'Ivo,Brandt,https://www.linkedin.com/in/ivo-brandt,,"Loomwise, Inc.","Founder, ""CEO""",03 Mar 2010\n'
  + ',,,,,,05 Jan 2024\n';

test('a quoted cell keeps its commas, quotes and line ends', () => {
  assert.deepEqual(P.parseCsv('a,"b, ""c""\nd",e\r\nf,g'), [['a', 'b, "c"\nd', 'e'], ['f', 'g']]);
});
test('dates: "16 Dec 2026" becomes 2026-12-16; anything else is empty', () => {
  assert.equal(P.isoDate('16 Dec 2026'), '2026-12-16');
  assert.equal(P.isoDate('3 Mar 2010'), '2010-03-03');
  assert.equal(P.isoDate('12/16/2026'), '');
});
test('LinkedIn\'s file: the note on top is skipped, people without a name are left out', () => {
  const rows = P.connections(CSV);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { first: 'Mara', last: 'Lindqvist', url: 'https://www.linkedin.com/in/mara-lindqvist', company: 'Lumen Seed', position: 'Partner', connected: '2026-12-16' });
  assert.equal(rows[1].company, 'Loomwise, Inc.');
  assert.equal(rows[1].position, 'Founder, "CEO"');
});
test('a file without company and title columns (LinkedIn after 20 Dec 2026) still reads: names and links', () => {
  const rows = P.connections(NOTE + 'First Name,Last Name,URL,Connected On\nMara,Lindqvist,https://www.linkedin.com/in/mara-lindqvist,16 Dec 2026\n');
  assert.deepEqual(rows, [{ first: 'Mara', last: 'Lindqvist', url: 'https://www.linkedin.com/in/mara-lindqvist', company: '', position: '', connected: '2026-12-16' }]);
});
test('some other file is not LinkedIn\'s', () => {
  assert.equal(P.connections('name,amount\nx,1\n'), null);
  assert.equal(P.connections(''), null);
});

const R = [
  { firm_slug: 'lumen-seed', kind: 'founder', person: 'Ivo Brandt', title: 'Founder', startup: 'Loomwise', deal_year: 2025, li_url: 'https://www.linkedin.com/in/ivo-brandt', sure: true },
  { firm_slug: 'lumen-seed', kind: 'works', person: 'Mara Lindqvist', title: 'Partner', startup: null, deal_year: null, li_url: 'https://www.linkedin.com/in/mara-lindqvist', sure: true },
  { firm_slug: 'ostwind', kind: 'founder', person: 'Ivo Brandt', title: 'Founder', startup: 'Loomwise', deal_year: 2024, li_url: 'https://www.linkedin.com/in/ivo-brandt', sure: true },
  { firm_slug: 'ostwind', kind: 'founder', person: 'Dario Keller', title: 'Founder', startup: 'Harbor', deal_year: null, li_url: 'https://www.linkedin.com/in/dario-keller', sure: false }
];
test('people by firm: those who work there first, then founders, sure ones before not sure; a person counts once', () => {
  const g = P.group(R);
  assert.deepEqual(g.by['lumen-seed'].map((p) => p.person), ['Mara Lindqvist', 'Ivo Brandt']);
  assert.deepEqual(g.by.ostwind.map((p) => p.person), ['Ivo Brandt', 'Dario Keller']);
  assert.equal(g.investors, 1);
  assert.equal(g.founders, 2);
  assert.equal(P.summary(g), 'You know 1 investor and 2 founders they backed');
});
test('a line: the name, then the position in brackets; a founder names the startup and the year', () => {
  const g = P.group(R);
  assert.equal(P.role(g.by['lumen-seed'][0]), 'Partner');
  assert.equal(P.role(g.by['lumen-seed'][1]), 'Founder, Loomwise · backed 2025');
  const html = P.lineHtml(g.by['lumen-seed'][1]);
  assert.match(html, /<a class="pk-n" href="https:\/\/www\.linkedin\.com\/in\/ivo-brandt" target="_blank" rel="noopener">Ivo Brandt<\/a> <span class="pk-r">\(Founder, Loomwise · backed 2025\)<\/span>/);
});
test('no line is marked as unsure: only confirmed people reach the page', () => {
  const html = P.lineHtml(P.group(R).by.ostwind[1]);
  assert.ok(!/pk-q|not sure/.test(html));
  assert.match(html, /\(Founder, Harbor\)/);
});
test('names and titles are text, never markup; only a LinkedIn profile address becomes a link', () => {
  const html = P.lineHtml({ kind: 'works', person: '<img src=x>', title: '"><script>', url: 'javascript:alert(1)', sure: true });
  assert.ok(!/<img|<script|javascript:/.test(html));
  assert.match(html, /<span class="pk-n">&lt;img src=x&gt;<\/span>/);
});

// A small ZIP made here: one stored file and one deflated file, as LinkedIn's archive has them.
function zip(files) {
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), raw = Buffer.from(f.text), data = f.store ? raw : zlib.deflateRawSync(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(f.store ? 0 : 8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(f.store ? 0 : 8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, name, data); central.push(ch, name); off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const all = Buffer.concat([...parts, cd, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
const fileOf = (buf) => ({ arrayBuffer: async () => buf });
test('the ZIP as LinkedIn sends it: Connections.csv is found among the other files and read', async () => {
  const rows = await P.readFile(fileOf(zip([{ name: 'Profile.csv', text: 'x,y\n1,2\n', store: true }, { name: 'Connections.csv', text: CSV }])));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].first, 'Mara');
});
test('a ZIP with no connections list, and a file that is no ZIP and no list, are refused', async () => {
  assert.equal(await P.readFile(fileOf(zip([{ name: 'Profile.csv', text: 'x,y\n', store: true }]))), null);
  assert.equal(await P.readFile(fileOf(new TextEncoder().encode('hello').buffer)), null);
});
test('the bare Connections.csv is taken too', async () => {
  const rows = await P.readFile(fileOf(new TextEncoder().encode(CSV).buffer));
  assert.equal(rows.length, 2);
});

test('the card: who the person is to the firm', () => {
  assert.equal(P.whoLine({ kind: 'founder', title: 'Co-founder', startup: 'Nordhaus', year: 2023 }, 'Ostwind Partners'), 'Co-founder of Nordhaus. Ostwind Partners backed Nordhaus in 2023.');
  assert.equal(P.whoLine({ kind: 'founder', title: 'CEO', startup: 'Nordhaus' }, 'Ostwind'), 'Founder of Nordhaus. Ostwind backed Nordhaus.');
  assert.equal(P.whoLine({ kind: 'works', title: 'Partner' }, 'Ostwind'), 'Partner at Ostwind.');
  assert.equal(P.whoLine({ kind: 'works', title: '' }, 'Ostwind'), 'Works at Ostwind.');
});
test('the card: two buttons in the same places in every state, and no price on any of them', () => {
  const p = { kind: 'founder', person: 'Tessa Vogel', title: 'Co-founder', startup: 'Nordhaus', year: 2023, url: 'https://www.linkedin.com/in/tessa-vogel' };
  const st = (o) => P.cardHtml(Object.assign({ p: p, firm: 'Ostwind Partners', state: 'ready', message: '', free: 7, want: null }, o));
  const left = (h) => /<div class="pk-cbs"><(?:button|a)[^>]*>([^<]+)</.exec(h)[1];
  assert.equal(left(st({})), 'Generate message'); assert.match(st({}), /7 of 10 free messages left\./);
  assert.equal(left(st({ state: 'writing' })), 'Writing…'); assert.match(st({ state: 'writing' }), /About a minute\./);
  assert.equal(left(st({ state: 'slow' })), 'Writing…'); assert.match(st({ state: 'slow' }), /Still writing\. It will be here when you come back\./);
  assert.equal(left(st({ state: 'done', message: 'Hi Tessa <b>', free: 6 })), 'Copy message'); assert.match(st({ state: 'done', message: 'Hi Tessa <b>', free: 6 }), /Hi Tessa &lt;b&gt;/);
  assert.equal(left(st({ state: 'out', free: 0 })), 'Add credits'); assert.match(st({ state: 'out', free: 0 }), /data-open="paywall"/);
  ['ready', 'writing', 'slow', 'done', 'out', 'error'].forEach((s) => { const h = st({ state: s, message: 'm' }); assert.match(h, /Open LinkedIn ↗/); assert.ok(!/0\.25|credit each/.test(h)); });
  assert.ok(!/free messages left/.test(st({ free: 0 })));
});
test('the card: what the firm looks for and what the deck shows, only when both are known', () => {
  const p = { kind: 'works', person: 'A B', title: 'Partner', url: '' };
  assert.match(P.cardHtml({ p: p, firm: 'Ostwind', state: 'ready', free: 3, want: { want: 'a technical co-founder', have: 'CTO, 10 years in AI' } }), /Ostwind says it looks for <b>a technical co-founder<\/b>\. Your deck shows <b class="pk-g">CTO, 10 years in AI<\/b>\./);
  assert.ok(!/looks for/.test(P.cardHtml({ p: p, firm: 'Ostwind', state: 'ready', free: 3, want: { want: 'x', have: '' } })));
});
