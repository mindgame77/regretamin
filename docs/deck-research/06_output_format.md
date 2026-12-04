# 06. Exact output format

This file is the shape of each answer. The rules for what may go in each field are in the other files; they are not repeated here.

The report is made from these answers. In API mode each comes from a model call. Everything after them (scores, verdict, firm list, charge, save) is fixed code.

## A. Deck reading

```json
{
  "company": {
    "name": "",
    "one_line": "",
    "story": "",
    "blurb": "",
    "stage": "Pre-seed|Seed|unknown",
    "sector": "one of: Enterprise software, Fintech, Consumer, Biotech, Climate & Energy, Health, Commerce, AI agents, Food, Digital health, Cybersecurity, Crypto, AI models, Media, Medtech, Hardware, Education, Cloud & Data, AI infrastructure, Marketing, Manufacturing, Mobility, Logistics, Other",
    "sectors": [""],
    "ask_usd": 0,
    "based_in": "",
    "country": "",
    "slides": 0,
    "traction": {
      "mrr_usd": null,
      "paying_customers": null,
      "users": null,
      "product_live": null,
      "full_time_team": null
    }
  },
  "facts": [{"claim": "", "proof": "proven|shown|claimed|assumed", "where": "Slide N"}],
  "flags": [{"n": 0, "level": "red|yellow", "what": "", "where": "", "why": "", "fix": "", "fix_by": "words|proof"}],
  "strengths": [{"n": 0, "what": "", "where": "Slide N", "why": ""}],
  "special": [{"kind": "", "what": "", "where": "Slide N", "why": ""}],
  "lead_with": {"text": "", "where": "Slide N", "kind": ""},
  "competitors_named": [""],
  "competitor_sites": [""],
  "record": ""
}
```

`competitor_sites` is in the same order as `competitors_named`: each competitor's website domain when the deck shows it or you are sure of it, otherwise null; never guess. `n` is the checklist number. Use null for `ask_usd`, `based_in`, `country`, or `lead_with` when not known. `country` is the two-letter code. A flag whose `n` is for the other stage, or is an "Investor fit" row, is dropped.

Approved, not yet in code: the reading should also make it possible to judge the two Competitive advantage checks (a one-sentence USP, and any moat of the allowed kinds). Until the code is changed, record those clearly in `record` (and in flags or strengths when a checklist row already covers them). Do not add new top-level keys in a live API answer until the code accepts them.

## B. Sectors

```json
{"sectors": [{"name": "", "why": ""}], "closest": false}
```

Names must be from the 45 narrow sectors list exactly. Unknown names are dropped. At most 5. Optional: when this answer is missing, the reading's `company.sectors` are used.

## C. Web research

```json
{
  "competitors": [{
    "name": "",
    "website": "",
    "direct": 2,
    "what": "",
    "raised": "",
    "backers": [""],
    "strengths": [{"what": "", "source": ""}],
    "news": [{"what": "", "source": ""}],
    "your_move": "",
    "source": ""
  }],
  "tried_before": [{
    "name": "",
    "years": "",
    "outcome": "Shut down|Acquired|Changed direction",
    "what_happened": "",
    "founders": [""],
    "backers": [""],
    "source": ""
  }],
  "founders_before": [{
    "founder": "",
    "company": "",
    "outcome": "Acquired|Went public|Raised money|Still running|Shut down",
    "what": "",
    "amount": "",
    "source": ""
  }]
}
```

Every `source` must be a page the search really returned, or the row is dropped.

Approved, not yet in code, extra fields that research should also be ready to return (not in the live API shape today):

```json
{
  "industry_booming": {
    "yes": false,
    "what": "",
    "sources": [""]
  },
  "valuation_check": {
    "compared": "valuation|raise",
    "asked": "",
    "label": "more expensive than usual|in range|cheap",
    "range_lo": "",
    "range_hi": "",
    "rounds": 0,
    "firms": 0,
    "window": "",
    "sources": [""]
  }
}
```

If there is not enough data for the valuation check, omit `valuation_check` (or set no label). If the industry is not clearly booming, set `yes` to false or omit the object. These fields are not saved by current code.

## D. "You have" match (API mode)

```json
{"matches": [{"id": "...", "have": "...", "quote": "..."}]}
```

`id` is `{firm slug}:{want id}`. The quote must appear in the deck record.

## Result page (approved, not yet in code)

Alex’s result-page design includes these outputs. Exact placement on the page is his; this file only names what is shown.

- **Five part pills:** Team, Idea, Moat, Competition, Traction. These are the five scored parts in [03_scoring.md](03_scoring.md).
- **The final score**, with no explanation line under it about a cap or a floor (approved 10:29 AM PT). Caps and floors still work as in [03_scoring.md](03_scoring.md); the page just shows the final score.
- **A short summary paragraph** (not line by line) that must fit the summary area, at most **160 characters** including spaces and punctuation. The wording, the order of points, and what to do if it does not fit are in [04_feedback.md](04_feedback.md).
- **What's exceptional about you.** Super-green flags show as badges with no number (no 12/10). Details are in [04_feedback.md](04_feedback.md).

## What is saved (current code)

`ready_reports.result` when status is `done` has these top-level keys: `v`, `job`, `good`, `lead`, `next`, `read`, `reds`, `then`, `facts`, `firms`, `wider`, `checks`, `picker`, `record`, `scores`, `company`, `recheck`, `special`, `verdict`, `yellows`, `research`, `sectors_read`, `competitor_sites`, `competitors_named`.

`research` keys include: `v`, `at`, `now`, `skip`, `todo`, `match`, `model`, `stage`, `tried`, `limits`, `rounds`, `sector`, `searches`, `investors`, `tokens_in`, `tokens_out`, `competitors`, `founders_before`, `competitors_more`, `tokens_cache_read`, `tokens_cache_write`.

`job` keys include: `v`, `kind` (`full`), `lines`, `price` (25 credits), `stage` (`done`), `counts`, `phrase`, `finished_at`.

The row also stores `model`, `tokens_in`, `tokens_out`, and `finished_at`.
