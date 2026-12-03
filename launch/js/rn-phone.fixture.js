// An invented report view for the phone report's tests and screenshots: invented company, firms and numbers, in the shape /api/report-view returns.
(function (root) {
  const firm = (name, city, country) => ({ slug: name.toLowerCase().replace(/\W+/g, '-'), name, city, state: null, country, light: 'gold', activity: 'Active', signals: [], deals_now: 3, deals_prev: 2, led_now: 1, lines: [] });
  const it = (what, fix, why, where) => ({ what, fix: fix || null, why: why || null, score: null, where: where || null });
  function view(o) {
    o = o || {};
    const pts = []; for (let i = 0; i < 24; i++) pts.push([`202${4 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-15`, 400000 + ((i * 7919) % 9) * 250000]);
    const exc = [['Earned knowledge', 'Ran a founder community for years', 'Few founders have done this by hand at this scale.', 'Slide 2'], ['Backers', 'Two operators invested as angels', '', 'Slide 9'], ['Top university', 'Founder studied at a top university', 'Listed on slide 3.', 'Slide 3'], ['Built before', 'Founder built and sold a company', 'Exit named on slide 4.', 'Slide 4']].slice(0, o.exc == null ? 4 : o.exc)
      .map(([kind, what, why, where]) => ({ kind, what, why, where, top_university: false }));
    const names = [['Lumen Seed', 'Amsterdam', 'NL'], ['Ostwind Partners', 'Hamburg', 'DE'], ['Northpeak Ventures', 'Berlin', 'DE'], ['Halden Capital', 'Munich', 'DE'], ['Cedar Lane', 'Paris', 'FR']];
    const comps = (o.comps == null ? 5 : o.comps), tr = (o.tried == null ? 3 : o.tried);
    return { v: 1, id: '00000000-0000-4000-8000-000000000001', company: 'Invented Co',
      result: { score: 6.3, phrase: o.nopic ? { text: 'A phrase for this score.', pic: null } : { text: 'A phrase for this score.', pic: '/assets/home/dots.svg' }, topline: 321, fit: 40, red: 3, stage: 'Seed', sector: 'Consumer' },
      exceptional: { found: exc.length, cards: exc, short: exc.length === 0 },
      facts: { stage: 'Seed', country: 'Invented land', sectors: ['Consumer', 'Media'], ask: o.noask ? null : 1500000, ask_in_deck: !o.noask },
      raise: { firms: { rows: names.map((n) => firm(...n)), avatars: ['Fjordline Capital', 'Alder Row', 'Kestrel Fund'], fit: 40 }, investors_path: '/investors/',
        rounds: { n: 24, p25: 500000, p50: 900000, p75: 1500000, p90: 2500000, amounts: [], points: pts, months: 24, ask: o.noask ? null : 1500000, stage: 'Seed', sector: 'consumer' },
        peers: o.nopeers ? null : { rounds: 24, months: 24, known: 20, uni: 40, co: 35, built: 25, unis: ['Invented University'], cos: ['Invented Works'] } },
      deck: { slides: 4, tiles: [
        { key: 'whole', n: null, red: [it('The deck is too long', 'Cut it to ten slides.', 'Investors skim long decks.')], amber: [], good: [it('A clear story', 'The order is easy to follow.')] },
        { key: 's1', n: 1, red: [], amber: [], good: [] },
        { key: 's2', n: 2, red: [], amber: [it('The market size is not sourced', 'Add the source of the number.')], good: [it('Prior exits named', 'Keep this.'), it('Angels disclosed', 'Keep this.', 'Operators among them.'), it('One-line product description is clear', 'Keep it.')] },
        { key: 's3', n: 3, red: [it('Only one founder shown, no plan to cover missing skills', 'Name the first hires, or state the hiring plan and the equity set aside for it.', 'A solo founder needs a visible plan for the build.'), it('No technical person named', 'Add the technical lead with a background and a role.', 'Investors ask first about who builds it.'), it('Member count is given two ways', 'State one verified number and use it on every slide, screenshots included.'), it('The team slide has no roles', 'Add a role next to each name.')], amber: [], good: [it('Two prior companies with exits', 'Keep this.')] },
        { key: 's4', n: 4, red: [it('The ask has no use of funds', 'Add what the money buys, in three lines.')], amber: [], good: [] }] },
      competitors: Array.from({ length: comps }, (_, i) => ({ name: ['Hivecore', 'Getwell', 'Whopper', 'Mightnet', 'Circlet'][i], line: 'A platform for private communities.', site: null, move: null, has: ['$37M Series B, 2023', '900 organizations use it'], news: [{ text: '2024: bought a matching company', src: 'https://news.invented.example/a' }], backers: { ours: false, list: [{ name: 'Quadrille Capital', slug: null }, { name: 'Insight Row', slug: null }] } })),
      tried: Array.from({ length: tr }, (_, i) => ({ name: ['Orbital', 'Lunchtime', 'Shaper'][i], years: '2018 to 2024', status: ['Acquired', 'Changed direction', 'Shut down'][i], happened: 'An invented line about what happened to this company, in one or two sentences.', src: 'https://news.invented.example/b' + i, founders: [] })) };
  }
  const API = { view };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RNPhoneFixture = API;
})(typeof window !== 'undefined' ? window : this);
