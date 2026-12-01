/* Invented demo data for the My investors preview (open /investors/?mi-demo=1). Preview builds only; every name here is made up. */
window.MI_DEMO = {
 "tabs": [
  {
   "report": "demo-report-a",
   "name": "Demo Startup A",
   "at": "2026-11-29T10:00:00Z"
  },
  {
   "report": "demo-report-b",
   "name": "Demo Startup B",
   "at": "2026-11-20T10:00:00Z"
  }
 ],
 "lists": {
  "demo-report-a": {
   "v": 1,
   "firms": [
    {
     "slug": "demo-gold",
     "name": "Demo Gold Capital",
     "city": "Austin",
     "state": "TX",
     "country": "US",
     "light": "gold",
     "stage2": 9,
     "stage5": 21,
     "sector5": 14,
     "geo5": 18,
     "says_url": null,
     "activity": "Active",
     "signals": [
      "fund",
      "top",
      "lead"
     ]
    },
    {
     "slug": "demo-gold-2",
     "name": "Sample Gold Partners",
     "city": "Boston",
     "state": "MA",
     "country": "US",
     "light": "gold",
     "stage2": 6,
     "stage5": 17,
     "sector5": 9,
     "geo5": 12,
     "says_url": null,
     "activity": "Active",
     "signals": []
    },
    {
     "slug": "demo-green",
     "name": "Example Green Ventures",
     "city": "Denver",
     "state": "CO",
     "country": "US",
     "light": "green",
     "stage2": 8,
     "stage5": 19,
     "sector5": 11,
     "geo5": 16,
     "says_url": null,
     "activity": "Active",
     "signals": [
      "up",
      "spec"
     ]
    },
    {
     "slug": "demo-green-2",
     "name": "Placeholder Green Fund",
     "city": "Seattle",
     "state": "WA",
     "country": "US",
     "light": "green",
     "stage2": 4,
     "stage5": 12,
     "sector5": 6,
     "geo5": 9,
     "says_url": null,
     "activity": "Active",
     "signals": []
    },
    {
     "slug": "demo-blue",
     "name": "Invented Blue Labs",
     "city": "Chicago",
     "state": "IL",
     "country": "US",
     "light": "blue",
     "stage2": 3,
     "stage5": 8,
     "sector5": 5,
     "geo5": 6,
     "says_url": null,
     "activity": "Low activity",
     "signals": []
    },
    {
     "slug": "demo-blue-2",
     "name": "Fictional Blue Capital",
     "city": "Miami",
     "state": "FL",
     "country": "US",
     "light": "blue",
     "stage2": 0,
     "stage5": 6,
     "sector5": 3,
     "geo5": 4,
     "says_url": null,
     "activity": "Active",
     "signals": []
    },
    {
     "slug": "demo-q",
     "name": "Sample Question Partners",
     "city": "Portland",
     "state": "OR",
     "country": "US",
     "light": "q",
     "stage2": 0,
     "stage5": 0,
     "sector5": 0,
     "geo5": 0,
     "says_url": "https://example.test/what-we-invest-in",
     "activity": "Low activity",
     "signals": []
    },
    {
     "slug": "demo-q-2",
     "name": "Made-up Mark Ventures",
     "city": "Reno",
     "state": "NV",
     "country": "US",
     "light": "q",
     "stage2": 0,
     "stage5": 0,
     "sector5": 0,
     "geo5": 0,
     "says_url": "https://example.test/focus",
     "activity": "Active",
     "signals": []
    },
    {
     "slug": "demo-red",
     "name": "Invented Red Capital",
     "city": "Austin",
     "state": "TX",
     "country": "US",
     "light": "red",
     "stage2": 7,
     "stage5": 15,
     "sector5": 10,
     "geo5": 13,
     "says_url": null,
     "activity": "Active",
     "signals": []
    }
   ]
  },
  "demo-report-b": {
   "v": 1,
   "firms": [
    {
     "slug": "demo-eu-1",
     "name": "Example Nord Ventures",
     "city": "Berlin",
     "state": null,
     "country": "DE",
     "light": "gold",
     "stage2": 7,
     "stage5": 16,
     "sector5": 10,
     "geo5": 22,
     "says_url": null,
     "activity": "Active",
     "signals": []
    },
    {
     "slug": "demo-eu-2",
     "name": "Sample Rhein Capital",
     "city": "Paris",
     "state": null,
     "country": "FR",
     "light": "green",
     "stage2": 5,
     "stage5": 11,
     "sector5": 7,
     "geo5": 14,
     "says_url": null,
     "activity": "Active",
     "signals": []
    },
    {
     "slug": "demo-eu-3",
     "name": "Invented Isle Partners",
     "city": "London",
     "state": null,
     "country": "GB",
     "light": "blue",
     "stage2": 2,
     "stage5": 7,
     "sector5": 4,
     "geo5": 9,
     "says_url": null,
     "activity": "Low activity",
     "signals": []
    }
   ]
  }
 },
 "wants": {
  "demo-report-a": {
   "demo-gold": [
    {
     "id": 1,
     "quote": "We look for teams who have already sold to a customer and watched it renew",
     "summary": "Wants teams with a paying, renewing customer",
     "who": "Pat Example",
     "year": 2025,
     "src": "https://example.test/pod-1",
     "type": "Podcast",
     "have": [
      "40 customers, 9 renewed"
     ]
    },
    {
     "id": 2,
     "quote": "Founders who built the thing themselves",
     "summary": "Wants technical founders",
     "who": "Pat Example",
     "year": 2024,
     "src": "https://example.test/news-2",
     "type": "News",
     "have": [
      "First version written by the founders"
     ]
    },
    {
     "id": 3,
     "quote": "Early revenue, even small",
     "summary": "Wants early revenue",
     "who": "Pat Example",
     "year": null,
     "src": "https://example.test/site-3",
     "type": "Firm website",
     "have": [
      "12K a month in revenue"
     ]
    },
    {
     "id": 4,
     "quote": "We do not back hardware",
     "summary": "Does not back hardware",
     "who": "Pat Example",
     "year": 2023,
     "src": "https://example.test/site-4",
     "type": "Firm website",
     "have": null
    }
   ],
   "demo-gold-2": [
    {
     "id": 5,
     "quote": "Revenue before the seed round",
     "summary": "Wants revenue before seed",
     "who": "Sam Sample",
     "year": 2025,
     "src": "https://example.test/n-5",
     "type": "News",
     "have": [
      "12K a month in revenue"
     ]
    }
   ],
   "demo-green": [
    {
     "id": 6,
     "quote": null,
     "summary": "Likes founders with deep domain experience",
     "who": "Sam Sample",
     "year": 2024,
     "src": "https://example.test/n-6",
     "type": "News",
     "have": [
      "Nine years in the field"
     ]
    }
   ],
   "demo-green-2": [
    {
     "id": 7,
     "quote": "Ready to lead a first cheque",
     "summary": "Ready to lead first cheques",
     "who": "Alex Demo",
     "year": 2025,
     "src": "https://example.test/n-7",
     "type": "News",
     "have": null
    }
   ],
   "demo-blue": [
    {
     "id": 8,
     "quote": null,
     "summary": "Backs climate and energy teams",
     "who": "Alex Demo",
     "year": null,
     "src": "https://example.test/n-8",
     "type": "Firm website",
     "have": null
    }
   ],
   "demo-q": [],
   "demo-red": [
    {
     "id": 9,
     "quote": "We invest in the future of work",
     "summary": "Invests in the future of work",
     "who": "Pat Example",
     "year": 2024,
     "src": "https://example.test/n-9",
     "type": "News",
     "have": null
    }
   ]
  },
  "demo-report-b": {
   "demo-eu-1": [
    {
     "id": 10,
     "quote": "Two founders, one technical",
     "summary": "Wants a technical co-founder",
     "who": "Eu Example",
     "year": 2025,
     "src": "https://example.test/e-1",
     "type": "Podcast",
     "have": [
      "Two founders, one technical"
     ]
    }
   ]
  }
 }
};

// Step 4 demo: saved and crossed firms, one saved firm that is not on the list (numbers, no light), and a search over every firm. All invented.
window.MI_DEMO.saves = {
  "demo-report-a": {
    "saves": [
      { "slug": "demo-blue-2", "state": "saved" },
      { "slug": "demo-off-saved", "state": "saved" },
      { "slug": "demo-green-2", "state": "crossed" },
      { "slug": "demo-q-2", "state": "crossed" }
    ],
    "extra": [
      { "slug": "demo-off-saved", "name": "Quiet Harbor Fund", "city": "Reno", "state": "NV", "country": "US", "light": null, "stage2": 0, "stage5": 2, "sector5": 3, "geo5": 2, "says_url": null, "activity": "Low activity", "signals": [] }
    ]
  },
  "demo-report-b": { "saves": [], "extra": [] }
};
(function () {
  const off = [
    { slug: 'demo-off-saved', name: 'Quiet Harbor Fund', city: 'Reno', state: 'NV', country: 'US', light: null, stage2: 0, stage5: 2, sector5: 3, geo5: 2, says_url: null, activity: 'Low activity', signals: [] },
    { slug: 'demo-off-1', name: 'Harbor Light Capital', city: 'Boston', state: 'MA', country: 'US', light: null, stage2: 1, stage5: 4, sector5: 0, geo5: 3, says_url: null, activity: 'Active', signals: ['lead'] },
    { slug: 'demo-off-2', name: 'Faraway Harbor Partners', city: 'Paris', state: null, country: 'FR', light: null, stage2: 2, stage5: 5, sector5: 1, geo5: 0, says_url: null, activity: 'Active', signals: [] }
  ];
  const all = off.concat(window.MI_DEMO.lists['demo-report-a'].firms);
  const fold = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  window.MI_DEMO.find = (t) => all.filter((f) => fold(f.name).indexOf(fold(t)) !== -1).slice(0, 12);
})();

// Step 5 demo: the three signal numbers the engine now sends (invented), so the hover text shows the firm's own numbers. A firm with no numbers shows the plain text.
(function () {
  let i = 0;
  Object.keys(window.MI_DEMO.lists).forEach((r) => (window.MI_DEMO.lists[r].firms || []).forEach((f) => {
    if (!(f.signals || []).length) return;
    i++;
    if (i % 3 === 0) return;                       // every third one has no numbers (no row in the signals table)
    f.deals_now = 10 + i * 4; f.deals_prev = 2 + i; f.led_now = 3 + i * 2;
  }));
})();

// Step 5 demo: logos, the filter columns (invented) and a stand-in for mi_filter, so the six filters and the logos can be tried in the preview.
(function () {
  const D = window.MI_DEMO, REG = ['north_america', 'europe', 'asia'], MAP = ['US West', 'US East', 'Europe'], IND = [['Fintech', 'AI'], ['Health'], ['Fintech'], ['AI', 'Consumer']], STG = [['Seed', 'Series A'], ['Pre-seed', 'Seed'], ['Series B']];
  D.logos = ['demo-gold', 'demo-green', 'demo-blue'];              // these three get a logo image (the files do not exist in the preview: the initials show instead)
  const all = [];
  Object.keys(D.lists).forEach((r) => (D.lists[r].firms || []).forEach((f) => all.push(f)));
  Object.keys(D.saves).forEach((r) => (D.saves[r].extra || []).forEach((f) => all.push(f)));
  const by = {};
  all.forEach((f, i) => { f._reg = REG[i % 3]; f._map = MAP[i % 3]; f._ind = IND[i % 4]; f._stg = STG[i % 3]; by[f.slug] = f; });
  D.filter = (report, slugs, a) => slugs.filter((sl) => {
    const f = by[sl]; if (!f) return false;
    const low = (xs) => xs.map((x) => String(x).toLowerCase());
    const rank = ({ 'Active': 3, 'Low activity': 2, 'Not active': 1 })[f.activity] || 0;
    const sig = f.signals || [], dn = f.deals_now == null ? 0 : f.deals_now, dy = a.p_deals_year;
    return (!a.p_region.length || a.p_region.indexOf(f._reg) !== -1) && (!a.p_map_region.length || a.p_map_region.indexOf(f._map) !== -1)
      && (!a.p_industry.length || low(f._ind).some((x) => low(a.p_industry).indexOf(x) !== -1)) && (!a.p_stage.length || low(f._stg).some((x) => low(a.p_stage).indexOf(x) !== -1))
      && (!a.p_status.length || a.p_status.indexOf(String(rank)) !== -1) && a.p_signals.every((s) => sig.indexOf(s) !== -1)
      && (!dy || (dy === 'lt5' ? dn < 5 : dn >= Number(dy)));
  });
})();
