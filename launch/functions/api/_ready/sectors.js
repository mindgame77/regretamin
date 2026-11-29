// The 45 narrow sectors (v2_startup_sectors.industry_name) with one line each on what belongs there. Written on 28 Nov 2026 from
// the words our sources used for the startups we hold in each sector (v2_startup_sectors.source_word). Edit the lines here; the
// names must stay exactly as in the database. The sector-reading call (sectorPrompt below) gets this whole list.
export const SECTOR_LINES = [
  ['Agriculture', 'Farming and agtech: crops, livestock, aquaculture, farm equipment and software for growers.'],
  ['AI agents', 'Software agents that carry out tasks end to end on their own (agentic AI, vertical AI assistants that act, not just answer).'],
  ['AI infrastructure', 'What AI runs on: compute, MLOps, model serving, training data pipelines, tooling for teams that build AI.'],
  ['AI models', 'Companies that build or fine-tune the models themselves: foundation models, generative AI, applied machine learning.'],
  ['Biotech', 'Drugs and life science: therapeutics, drug discovery, biopharma, computational biology and chemistry.'],
  ['Climate & Energy', 'Energy transition and climate: solar, storage, grid, clean tech, carbon, sustainability.'],
  ['Cloud & Data', 'Data infrastructure, analytics, databases and cloud platforms for companies.'],
  ['Commerce', 'Selling things online or in stores: e-commerce, marketplaces (including B2B), retail tech.'],
  ['Construction', 'Building and civil works: construction tech, contractors, architecture and engineering, renovation.'],
  ['Consumer', 'Products and apps for individuals: consumer tech, social, fashion, beauty, consumer goods and services.'],
  ['Crypto', 'Blockchain and web3: DeFi, stablecoins, Bitcoin, NFTs, crypto infrastructure.'],
  ['Cybersecurity', 'Security, identity, fraud prevention, privacy and data protection.'],
  ['Deep tech', 'Hard science and frontier technology: quantum, novel computing, new physics or chemistry turned into products.'],
  ['Defense', 'Defence and national security: military, dual-use and aerospace for defence.'],
  ['Developer tools', 'Tools for software engineers: dev tools, DevOps, APIs, code, developer infrastructure.'],
  ['Digital health', 'Health delivered through software: telehealth, healthcare IT, mental health apps, AI for care.'],
  ['Education', 'Learning and teaching: edtech, schools, higher education, training, e-learning.'],
  ['Enterprise software', 'Software sold to businesses: B2B SaaS, productivity, business applications.'],
  ['Fintech', 'Financial services and technology: lending, banking, trading, financial software.'],
  ['Food', 'Food and drink: food tech, food and beverage brands, restaurants, alternative proteins.'],
  ['Gaming', 'Games and esports: mobile, video and social games, gaming content, VR and AR games.'],
  ['Govtech', 'Software and services for governments and public bodies: permits, public safety, smart city.'],
  ['Hardware', 'Physical devices and electronics: IoT, sensors, wearables, industrial hardware.'],
  ['Health', 'Healthcare broadly: healthcare services, providers, life science and health businesses not mainly software or devices.'],
  ['HR Tech', 'Work and people: hiring, recruitment, payroll, workforce management, employee benefits, future of work.'],
  ['Insurtech', 'Insurance and risk: insurers, insurance technology, claims, health, life, pet and cyber insurance.'],
  ['Legal Tech', 'Law and compliance: legal software, contracts, patents, regulatory and compliance tools.'],
  ['Logistics', 'Moving goods: supply chain, freight, delivery, warehousing, maritime.'],
  ['Manufacturing', 'Making physical things: advanced manufacturing, industrial technology, factories.'],
  ['Marketing', 'Marketing and sales: adtech, martech, advertising, influencer marketing, go-to-market tools.'],
  ['Materials', 'New and better materials: advanced materials, materials science, circular and bio-based materials, chemistry.'],
  ['Media', 'Media and entertainment: content, video, music, publishing, social media.'],
  ['Medtech', 'Medical devices and diagnostics: medical technology, devices, diagnostic tests.'],
  ['Mobility', 'Moving people: automotive, electric vehicles, autonomous driving, transport, parking.'],
  ['Other', 'Only when nothing else fits: services and businesses outside every sector above.'],
  ['Payments', 'Moving money: payment processing, digital and cross-border payments, B2B payments, payment infrastructure.'],
  ['Real estate', 'Property: proptech, housing, rentals, property management, commercial real estate.'],
  ['Robotics', 'Robots and physical AI: industrial robots, drones, autonomous machines.'],
  ['Semiconductors', 'Chips: semiconductors, silicon, fabless chip design, integrated circuits.'],
  ['Space', 'Space and satellites: launch, satellites, satellite data, aerospace for space.'],
  ['Sports', 'Sport: sports tech, athletes, fitness performance, sports betting, clubs and leagues.'],
  ['Telecom', 'Connectivity: telecom, wireless, 5G, internet access, communications infrastructure.'],
  ['Travel', 'Travel and hospitality: travel tech, hotels, tourism, booking.'],
  ['Wealth', 'Investing and wealth: wealth and asset management, retirement, savings, tools for investors and advisers.'],
  ['Wellness', 'Wellbeing outside medical care: fitness, sleep, skincare, mental wellbeing, health and wellness products.'],
];
export const NARROW_NAMES = SECTOR_LINES.map((r) => r[0]);

// What the sector-reading call is told. It does one thing: pick the narrow sectors.
export function sectorPrompt() {
  return `You read an early-stage startup's pitch deck (a PDF) and decide which narrow sectors it belongs to. That is your only task.

Pick from this fixed list only, using the exact names:
${SECTOR_LINES.map(([n, d]) => `- ${n}: ${d}`).join('\n')}

Rules:
1. Pick the 1 to 5 sectors that truly apply, the most central first. Fewer is better than padding: most startups have 1 to 3.
2. For each, write one line saying why, tied to something the deck shows (a slide, the product, the customers, the business model). Name the slide when you can.
3. The founder's note comes first: if it says what the company is or which sector it is in, follow it.
4. If no sector fits well, return the closest one and set "closest" to true.
5. Never invent a sector name.

Answer with ONE JSON object and nothing else:
{"sectors":[{"name":"","why":""}],"closest":false}`;
}

// The model's answer, checked against the fixed list: unknown names are dropped, duplicates removed, at most 5 kept, in order.
// Returns null when nothing valid is left (the report then falls back to the sectors from the main reading).
export function checkSectors(answer) {
  const by = new Map(NARROW_NAMES.map((n) => [n.toLowerCase(), n]));
  const list = answer && Array.isArray(answer.sectors) ? answer.sectors : [];
  const out = [], dropped = [];
  for (const x of list) {
    const raw = typeof x === 'string' ? x : x && x.name;
    const name = by.get(String(raw || '').trim().toLowerCase());
    if (!name) { if (raw) dropped.push(String(raw).slice(0, 60)); continue; }
    if (out.some((o) => o.name === name)) continue;
    out.push({ name, why: String((x && x.why) || '').replace(/\s+/g, ' ').trim().slice(0, 200) });
  }
  const sectors = out.filter((o) => o.name !== 'Other' || out.length === 1);
  if (!sectors.length) return null;
  return { sectors: sectors.slice(0, 5), closest: !!(answer && answer.closest), dropped, cut: Math.max(0, sectors.length - 5) };
}
