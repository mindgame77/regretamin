// Regretamin MCP server (14 Dec 2026, claude/plans/mcp-server.md and mcp-step0-readback.md).
// One address for every AI assistant that speaks MCP (Claude, ChatGPT, Grok...): https://regretamin.com/mcp
// Sign-in: Supabase Auth's OAuth 2.1 server issues the token; we pass it to the database, so every lookup runs as that person.
// Credits: lookups cost quarters (mcp_charge). Nothing is charged when nothing useful comes back.

export const SITE = 'https://regretamin.com';
export const RESOURCE = SITE + '/mcp';
export const PROTOCOLS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const STAGES = ['Pre-seed', 'Seed', 'Series A', 'Series B', 'Series C+', 'Growth'];
export const SECTORS = ['AI agents', 'AI models', 'Bio', 'Climate & Energy', 'Consumer', 'Crypto', 'Defense', 'Developer tools', 'Education',
  'Enterprise software', 'Fintech', 'Food & Agriculture', 'Govtech', 'Hardware & Robotics', 'Health', 'Media & Gaming', 'Mobility', 'Other',
  'Real estate', 'Security', 'Space'];

export const INSTRUCTIONS = `Regretamin (regretamin.com) helps startup founders check venture capital firms before they take a meeting or the money.
Use these tools whenever the user asks about a VC firm, who invested in a company, normal round sizes, or which investors fit their startup.
- check_firm: one firm (activity, stages, sectors, cheque size, what it looks for, recent deals).
- who_backs: the investors in up to 5 companies.
- similar_rounds: how big rounds are for a stage and sector.
- find_firms: up to 10 firms that fit a stage, sector and country.
- my_balance: credits left (free). Use it first if the user is new or asks what this can do.
Lookups use the user's Regretamin credits (0.25 credit; find_firms 0.5). Nothing is charged when nothing is found.
Answer only from what the tools return; if a fact is missing, say Regretamin doesn't have it rather than guessing.
Always include the firm's Regretamin page link and the cost line the tool returns. Be direct and plain; flag risks (a firm that has slowed down, no recent deals in the founder's stage) clearly.`;

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const TOOLS = [
  { name: 'check_firm', title: 'Check a VC firm',
    description: 'Look up one venture capital firm before a meeting: how active it is, stages and sectors, cheque size, what it says it looks for, recent deals, and its Regretamin page. Costs 0.25 credit when the firm is found; free if the name matches nothing or several firms.',
    inputSchema: { type: 'object', properties: { firm: { type: 'string', description: 'Firm name, website or Regretamin slug, e.g. "Accel" or "accel.com".' } }, required: ['firm'], additionalProperties: false },
    annotations: { title: 'Check a VC firm', ...RO } },
  { name: 'who_backs', title: 'Who backed these companies',
    description: 'For up to 5 companies (names or websites): which firms invested, in which rounds, and the latest round with its date. Costs 0.25 credit when at least one company is found.',
    inputSchema: { type: 'object', properties: { companies: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5, description: 'Company names or websites, e.g. ["Figma", "stripe.com"].' } }, required: ['companies'], additionalProperties: false },
    annotations: { title: 'Who backed these companies', ...RO } },
  { name: 'similar_rounds', title: 'Normal round sizes',
    description: 'How big rounds are for a stage (and optionally a sector): number of rounds, middle half and median in USD, over the last 24 months (5 years when data is thin). Costs 0.25 credit.',
    inputSchema: { type: 'object', properties: {
      stage: { type: 'string', enum: STAGES, description: 'Round stage.' },
      sector: { type: 'string', enum: SECTORS, description: 'Optional sector.' } }, required: ['stage'], additionalProperties: false },
    annotations: { title: 'Normal round sizes', ...RO } },
  { name: 'find_firms', title: 'Find firms that fit',
    description: 'Up to 10 investors that fit a startup by stage, sector and country, ranked the same way as the Regretamin pitch report, each with the facts behind the fit. Costs 0.5 credit when firms are found.',
    inputSchema: { type: 'object', properties: {
      stage: { type: 'string', enum: STAGES.filter((s) => s !== 'Growth'), description: 'The round the startup is raising.' },
      sector: { type: 'string', enum: SECTORS, description: 'The startup\'s sector.' },
      country: { type: 'string', description: 'Optional two-letter country code of the startup, e.g. "US", "GB", "DE".' } }, required: ['stage', 'sector'], additionalProperties: false },
    annotations: { title: 'Find firms that fit', ...RO } },
  { name: 'my_balance', title: 'My credits',
    description: 'Credits left on the user\'s Regretamin account, and what they can ask. Free.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'My credits', ...RO } },
];

export const PROMPTS = [
  { name: 'check_before_meeting', title: 'Check a VC before my meeting', description: 'Everything Regretamin knows about one firm, with the red flags first.',
    arguments: [{ name: 'firm', description: 'The firm you are meeting', required: true }],
    text: (a) => `I have a meeting with ${a.firm || 'a VC firm'}. Use Regretamin's check_firm to check them: are they still active, do they invest in my stage and sector, how big are their cheques, and what should I watch out for? Lead with anything that should worry me.` },
  { name: 'find_investors', title: 'Find investors for my startup', description: 'Firms that fit your stage, sector and country.',
    arguments: [{ name: 'stage', description: 'Your round, e.g. Seed', required: true }, { name: 'sector', description: 'Your sector, e.g. Fintech', required: true }, { name: 'country', description: 'Two-letter country code', required: false }],
    text: (a) => `Find investors for my ${a.stage || 'Seed'} startup in ${a.sector || 'my sector'}${a.country ? ' in ' + a.country : ''} with Regretamin's find_firms. For each firm, tell me in one line why it fits and anything that makes it a long shot.` },
  { name: 'normal_round', title: 'What is a normal round for me', description: 'Round sizes for your stage and sector.',
    arguments: [{ name: 'stage', description: 'e.g. Seed', required: true }, { name: 'sector', description: 'e.g. AI agents', required: false }],
    text: (a) => `How much do startups usually raise at ${a.stage || 'Seed'}${a.sector ? ' in ' + a.sector : ''}? Use Regretamin's similar_rounds and tell me the typical range and the median.` },
];

const usd = (n) => n == null ? '' : n >= 1e9 ? '$' + (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + n;
const day = (d) => { if (!d) return ''; const t = new Date(d + 'T00:00:00Z'); return isNaN(t) ? String(d) : t.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }); };
const credits = (n) => { const x = Math.round(Number(n || 0) * 4) / 4; return (x % 1 === 0 ? String(x) : x.toFixed(2).replace(/0$/, '')) + (x === 1 ? ' credit' : ' credits'); };
const today = () => new Date().toISOString().slice(0, 10);

// A database call as the signed-in person.
export function db(env, token, fetchImpl = fetch) {
  return async (fn, args = {}) => {
    const r = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(args) });
    if (r.status === 401) { const e = new Error('unauthorized'); e.unauthorized = true; throw e; }
    if (!r.ok) throw new Error(`${fn} ${r.status}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
}

const text = (s, structured) => ({ content: [{ type: 'text', text: s }], ...(structured ? { structuredContent: structured } : {}) });

async function charge(rpc, tool, quarters, summary, client) {
  const c = await rpc('mcp_charge', { p_tool: tool, p_quarters: quarters, p_summary: summary, p_client: client || null });
  if (c && c.status === 'ok') return { ok: true, line: quarters ? `This lookup: ${credits(quarters / 4)}. Left: ${credits(c.left)}.` : `Left: ${credits(c.left)}.` , left: c.left };
  if (c && c.status === 'limit') return { ok: false, out: text(`You've reached the lookup limit (60 an hour, 300 a day). Try again ${c.retry}. Nothing was charged.`) };
  if (c && c.status === 'out') return { ok: false, out: text(`You're out of Regretamin credits. Get more at ${SITE}/plans/ and ask again. Nothing was charged.`) };
  return { ok: false, out: text('Sign in to Regretamin again to keep using it. Nothing was charged.') };
}

function pickFirm(q, hits) {
  const n = q.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  const base = n.replace(/\.[a-z.]+$/, '');
  const exact = hits.filter((h) => [h.slug, h.name, h.short_name].some((x) => x && [n, base].includes(String(x).toLowerCase())));
  if (exact.length === 1) return exact[0];
  if (!exact.length && hits.length === 1) return hits[0];
  return null;
}

export async function callTool(name, args, rpc, client) {
  args = args || {};
  if (name === 'check_firm') {
    const q = String(args.firm || '').trim();
    if (!q) return text('Tell me which firm to check.');
    let hits = await rpc('firm_suggest', { q: q.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').replace(/\.(com|vc|co|io|ai|capital|ventures|fund)$/i, '') }) || [];
    const one = pickFirm(q, hits) || (hits.length ? null : null);
    if (!one) {
      if (!hits.length) return text(`Regretamin has no firm matching "${q}". Check the spelling, or search at ${SITE}/investors/. Nothing was charged.`, { found: false, matches: [] });
      return text(`Several firms match "${q}". Which one?\n` + hits.map((h) => `- ${h.name}${h.hq ? ' (' + h.hq + ')' : ''}: use "${h.slug}"`).join('\n') + '\nNothing was charged.',
        { found: false, matches: hits.map((h) => ({ slug: h.slug, name: h.name, hq: h.hq })) });
    }
    const f = await rpc('mcp_firm', { p_slug: one.slug });
    if (!f) return text(`Regretamin has no details for "${q}" yet. Nothing was charged.`, { found: false });
    const c = await charge(rpc, 'check_firm', 1, f.slug, client);
    if (!c.ok) return c.out;
    const a = f.activity || {}, lines = [`${f.name}${f.hq ? ' (' + f.hq + ')' : ''}${f.founded ? ', founded ' + f.founded : ''}.`];
    if (f.thesis) lines.push(`Says: "${f.thesis}"`);
    lines.push(`Activity: ${a.deals_now || 0} deals in the last 12 months (${a.deals_prev || 0} the 12 months before), led ${a.led_now || 0}.` + (f.last_deal ? ` Last deal: ${day(f.last_deal)}.` : ''));
    if ((a.deals_now || 0) < (a.deals_prev || 0) / 2) lines.push('Watch out: it is doing far fewer deals than a year ago.');
    if (f.stages && f.stages.length) lines.push('Stages: ' + f.stages.join(', ') + '.');
    if (f.sectors && f.sectors.length) lines.push('Sectors: ' + f.sectors.slice(0, 12).join(', ') + (f.sectors.length > 12 ? ', and more' : '') + '.');
    if (f.cheque && f.cheque.length) lines.push('Cheque size: ' + f.cheque.map((x) => x.text || [usd(x.min_usd), usd(x.max_usd)].filter(Boolean).join('–')).filter(Boolean).join('; ') + '.');
    const w = f.invests_where && f.invests_where.places;
    if (w && w.length) lines.push('Where its startups are: ' + w.slice(0, 4).map((p) => `${p.p} (${p.n})`).join(', ') + '.');
    if (f.looks_for && f.looks_for.length) lines.push('What it says it looks for: ' + f.looks_for.map((x) => `${x.summary} (${x.source})`).join('; ') + '.');
    if (f.recent_deals && f.recent_deals.length) lines.push('Recent deals: ' + f.recent_deals.map((d) => `${d.startup} ${d.round || ''} ${day(d.date)}${d.lead === 'yes' ? ' (led)' : ''}`.replace(/\s+/g, ' ').trim()).join('; ') + '.');
    lines.push(`Full page: ${f.page}`, `Data as of ${today()}. ${c.line}`);
    return text(lines.join('\n'), { found: true, firm: f, cost: 0.25, credits_left: c.left });
  }
  if (name === 'who_backs') {
    const names = (Array.isArray(args.companies) ? args.companies : [args.companies]).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 5);
    if (!names.length) return text('Tell me which companies to look up.');
    const res = await rpc('mcp_who_backs', { p_names: names }) || [];
    if (!res.some((r) => r.found)) return text(`Regretamin has no funding data for ${names.join(', ')}. Nothing was charged.`, { companies: res });
    const c = await charge(rpc, 'who_backs', 1, names.join(', '), client);
    if (!c.ok) return c.out;
    const out = res.map((r) => {
      if (!r.found) return `${r.asked}: not in Regretamin's data.`;
      const lr = r.last_round ? ` Latest round: ${r.last_round.round || 'unknown'} ${day(r.last_round.date)}${r.last_round.amount_usd ? ', ' + usd(Number(r.last_round.amount_usd)) : ''}.` : '';
      const inv = (r.investors || []).map((i) => `${i.firm} (${(i.rounds || []).filter(Boolean).join(', ') || 'round unknown'}${i.led ? ', led' : ''}) ${i.page}`);
      return `${r.name}:${lr}\nInvestors: ${inv.length ? '\n- ' + inv.join('\n- ') : 'none recorded.'}`;
    });
    return text(out.join('\n\n') + `\n\nData as of ${today()}. ${c.line}`, { companies: res, cost: 0.25, credits_left: c.left });
  }
  if (name === 'similar_rounds') {
    if (!STAGES.includes(args.stage)) return text('Pick a stage: ' + STAGES.join(', ') + '.');
    if (args.sector && !SECTORS.includes(args.sector)) return text('Pick a sector: ' + SECTORS.join(', ') + '.');
    const r = await rpc('mcp_rounds', { p_stage: args.stage, p_sector: args.sector || null });
    if (!r || r.error || !r.rounds) return text(`Regretamin has no ${args.stage}${args.sector ? ' ' + args.sector : ''} rounds with amounts yet. Nothing was charged.`, { rounds: 0 });
    const c = await charge(rpc, 'similar_rounds', 1, `${args.stage} ${args.sector || ''}`.trim(), client);
    if (!c.ok) return c.out;
    const span = r.months === 24 ? 'last 24 months' : 'last 5 years';
    return text(`${r.stage} rounds${r.sector ? ' in ' + r.sector : ''}, ${span}: ${r.rounds} rounds with a known amount.\nMiddle half: ${usd(r.p25)} to ${usd(r.p75)}. Median: ${usd(r.median)}.\nA single small cheque from one investor is not counted as a round.\nData as of ${today()}. ${c.line}`,
      { ...r, cost: 0.25, credits_left: c.left });
  }
  if (name === 'find_firms') {
    if (!STAGES.includes(args.stage) || args.stage === 'Growth') return text('Pick a stage: ' + STAGES.filter((s) => s !== 'Growth').join(', ') + '.');
    if (!SECTORS.includes(args.sector)) return text('Pick a sector: ' + SECTORS.join(', ') + '.');
    const country = /^[A-Za-z]{2}$/.test(String(args.country || '')) ? String(args.country).toUpperCase() : null;
    const stage = args.stage === 'Series C+' ? 'Series C' : args.stage;
    const r = await rpc('v2_ready_firms_v3', { p_stage: stage, p_sectors: [args.sector], p_country: country });
    const firms = ((r && r.firms) || []).slice(0, 10);
    if (!firms.length) return text(`Regretamin found no firms with recent ${args.stage} deals in ${args.sector}${country ? ' around ' + country : ''}. Try without a country. Nothing was charged.`, { firms: [] });
    const c = await charge(rpc, 'find_firms', 2, `${args.stage} ${args.sector} ${country || ''}`.trim(), client);
    if (!c.ok) return c.out;
    const lines = firms.map((f, i) => {
      const facts = [`${f.n24_fit || 0} ${args.stage} ${args.sector} deals in 2 years`, `${f.n12 || 0} deals in the last 12 months`];
      if (f.last_deal) facts.push('last deal ' + day(f.last_deal));
      if (f.rounds && f.rounds.n) facts.push(`rounds it joined ${usd(f.rounds.lo)}–${usd(f.rounds.hi)}`);
      const warn = f.long_shot ? ' Long shot.' : (f.slowed && f.slowed.length ? ' Has slowed down.' : '');
      return `${i + 1}. ${f.name}${f.city ? ' (' + f.city + (f.country ? ', ' + f.country : '') + ')' : ''}: ${facts.join('; ')}.${warn} ${SITE}/vc/${f.slug}/`;
    });
    const data = firms.map((f) => ({ name: f.name, slug: f.slug, page: `${SITE}/vc/${f.slug}/`, city: f.city, country: f.country, deals_fit_24m: f.n24_fit, deals_12m: f.n12, last_deal: f.last_deal, round_range_usd: f.rounds && f.rounds.n ? [f.rounds.lo, f.rounds.hi] : null, long_shot: !!f.long_shot, apply: f.apply || null, says: f.summary && f.summary.text || null }));
    return text(`Firms that fit a ${args.stage} ${args.sector} startup${country ? ' in ' + country : ''}:\n` + lines.join('\n') + `\nData as of ${today()}. ${c.line}`, { firms: data, cost: 0.5, credits_left: c.left });
  }
  if (name === 'my_balance') {
    const c = await charge(rpc, 'my_balance', 0, null, client);
    if (!c.ok) return c.out;
    return text(`${c.line}\nYou can ask: check a VC firm before a meeting, who backed a company, normal round sizes for your stage and sector, or which firms fit your startup. Lookups cost 0.25 credit (find firms 0.5). More credits: ${SITE}/plans/`, { credits_left: c.left });
  }
  return null;
}

// One JSON-RPC message. Returns the reply object, or null for a notification.
export async function handle(msg, ctx) {
  const id = msg && msg.id, method = msg && msg.method, p = (msg && msg.params) || {};
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof method !== 'string') return err(-32600, 'Invalid request');
  if (id === undefined || id === null) return null;   // notifications (initialized, cancelled...) need no answer
  switch (method) {
    case 'initialize': {
      const v = PROTOCOLS.includes(p.protocolVersion) ? p.protocolVersion : PROTOCOLS[0];
      return ok({ protocolVersion: v, capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: 'regretamin', title: 'Regretamin', version: '1.0.0', websiteUrl: SITE }, instructions: INSTRUCTIONS });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'prompts/list': return ok({ prompts: PROMPTS.map(({ text: _t, ...rest }) => rest) });
    case 'prompts/get': {
      const pr = PROMPTS.find((x) => x.name === p.name);
      if (!pr) return err(-32602, 'Unknown prompt');
      return ok({ description: pr.description, messages: [{ role: 'user', content: { type: 'text', text: pr.text(p.arguments || {}) } }] });
    }
    case 'resources/list': return ok({ resources: [] });
    case 'resources/templates/list': return ok({ resourceTemplates: [] });
    case 'tools/call': {
      if (!TOOLS.some((t) => t.name === p.name)) return err(-32602, 'Unknown tool: ' + p.name);
      try {
        return ok(await callTool(p.name, p.arguments, ctx.rpc, ctx.client));
      } catch (e) {
        if (e && e.unauthorized) throw e;
        return ok({ content: [{ type: 'text', text: 'Regretamin could not answer just now. Try again in a minute. Nothing was charged.' }], isError: true });
      }
    }
    default: return err(-32601, 'Method not found: ' + method);
  }
}
