# 06. Exact output format

This file is the shape of each answer. The rules for what may go in each field are in the other files; they are not repeated here.

The report is made from these answers. The research bot gives the deck reading, the sector call and the web research (see "Who does the work" in [README.md](README.md)); only the "You have" match (section D) is a small model call from the site. Everything after the answers (scores, verdict, firm list, charge, save) is fixed code.

## A. Deck reading

```json
{
  "company": {
    "name": "",
    "one_line": "",
    "story": "",
    "blurb": "",
    "stage": "Pre-seed|Seed|Series A|Series B|...|unknown",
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
  "flags": [{"n": 0, "q": "", "level": "red|yellow", "what": "", "where": "", "why": "", "fix": "", "fix_by": "words|proof"}],
  "strengths": [{"n": 0, "q": "", "what": "", "where": "Slide N", "why": ""}],
  "special": [{"kind": "", "what": "", "where": "Slide N", "why": ""}],
  "lead_with": {"text": "", "where": "Slide N", "kind": ""},
  "signals": {
    "founder": [{"kind": "", "evidence": "", "where": "Slide N", "role": ""}],
    "traction": {"level": "none|strong|super", "evidence": "", "registered_users": null},
    "moat": {"usp": "", "kinds": [""], "evidence": "", "super": false},
    "angels": "",
    "later_stage": false,
    "parts": {"team": null, "idea": null, "competition": null, "traction": null},
    "biggest_fix": ""
  },
  "competitors_named": [""],
  "competitor_sites": [""],
  "record": ""
}
```

`competitor_sites` is in the same order as `competitors_named`: each competitor's website domain when the deck shows it or you are sure of it, otherwise null; never guess. `n` is the checklist number and `q` is that row's question, copied exactly (a comment whose `q` is not the question of its `n` is thrown away). Use null for `ask_usd`, `based_in`, `country`, or `lead_with` when not known. `country` is the two-letter code. A flag whose `n` is for the other stage, or is an "Investor fit" row, is dropped.

`signals` is live since 4 Dec 2026: the facts an investor weighs first, each with its evidence, which the five-part scoring in [03_scoring.md](03_scoring.md) uses (the rules for each field are in [01_deck_reading.md](01_deck_reading.md), "Signals the reading reports" and section 5). `parts` holds the four part scores the reading gives; Moat is worked out from the USP and moat checks. A reading asked without the five-part rules has no `signals` and no `q`. Do not add other new top-level keys until the code accepts them.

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
    "role": "",
    "company": "",
    "outcome": "Acquired|Went public|Raised money|Still running|Shut down",
    "what": "",
    "amount": "",
    "source": ""
  }],
  "founder_facts": [{
    "founder": "",
    "role": "",
    "kind": "education|past_employer|top_university|top_company|known_product|niche",
    "what": "",
    "source": ""
  }],
  "traction_found": {"registered_users": null, "what": "", "source": ""},
  "industry_booming": {"yes": false, "what": "", "source": ""}
}
```

`your_move` is no longer asked for (6 Dec). `role` is the person's title exactly as the deck writes it; a founders_before or founder_facts row whose role does not say founder is dropped (7 Dec). `traction_found` is `null` when no page reports registered users; `industry_booming.yes` is true only with a sourced sentence. `founder_facts`, `traction_found` and `industry_booming` are asked only under the five-part scoring (live since 4 Dec). Every `source` must be a page the search really returned, or the row is dropped.

Approved, not yet in code (not built), an extra field that research should also be ready to return (not in the live shape today):

```json
{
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

If there is not enough data for the valuation check, omit `valuation_check` (or set no label). This field is not asked for or saved by current code.

## D. "You have" match (a small model call from the site)

```json
{"matches": [{"id": "...", "have": "...", "quote": "..."}]}
```

`id` is `{firm slug}:{want id}`. The quote must appear in the deck record.

## Result page (live since 4 Dec 2026)

Alex’s result-page design includes these outputs. Exact placement on the page is his; this file only names what is shown.

- **Five part pills:** Team, Idea, Moat, Competition, Traction. These are the five scored parts in [03_scoring.md](03_scoring.md).
- **The final score**, with no explanation line under it about a cap or a floor (approved 10:29 AM PT). Caps and floors still work as in [03_scoring.md](03_scoring.md); the page just shows the final score.
- **A short summary paragraph** (not line by line) that must fit the summary area, at most **160 characters** including spaces and punctuation. The wording, the order of points, and what to do if it does not fit are in [04_feedback.md](04_feedback.md).
- **What's exceptional about you.** Super-green flags show as badges with no number (no 12/10). Details are in [04_feedback.md](04_feedback.md).
- **The stage**, with the note *later-stage rules to come* beside it for a Series A or later deck (since 8 Dec, PR 692).

## What is saved (current code)

`ready_reports.result` when status is `done` has these top-level keys: `v`, `job`, `good`, `lead`, `next`, `read`, `reds`, `then`, `facts`, `firms`, `wider`, `checks`, `picker`, `record`, `scores`, `signals`, `summary_parts`, `company`, `recheck`, `special`, `verdict`, `yellows`, `research`, `sectors_read`, `competitor_sites`, `competitors_named`. When the reading left things undone, `incomplete` (and `wrong_row`, a count) is also saved. These keys were read from a finished report on 8 Dec 2026.

`research` keys include: `v`, `at`, `now`, `skip`, `todo`, `match`, `model`, `stage`, `tried`, `limits`, `rounds`, `sector`, `searches`, `investors`, `tokens_in`, `tokens_out`, `competitors`, `founders_before`, `founder_facts`, `traction_found`, `industry_booming`, `competitors_more`, `tokens_cache_read`, `tokens_cache_write` (and `finished_later` when a report is finished from its draft).

`scores` keys (five-part scoring, `rules` is 5): `rules`, `deck`, `dp`, `areas`, `weights`, `base`, `cap`, `floor`, `reds`, `reds_cancelled`, `reds_left`, `greens`, `ready`, `bar`, `later_stage`, `read`, `researched`, `founders`. `signals` keys: `founder`, `traction`, `moat`, `angels`, `booming`, `later_stage`, `biggest_fix`. `summary_parts` keys: `case`, `niche`, `fix`. A later-stage report also has `company.stage_note` (*later-stage rules to come*). A report made before 4 Dec has `scores` with only `deck`, `founders` and `dp`, and none of `signals` or `summary_parts`.

`job` keys include: `v`, `kind` (`full`), `lines`, `price` (25 credits), `stage` (`done`), `counts`, `phrase`, `finished_at`.

The row also stores `model`, `tokens_in`, `tokens_out`, and `finished_at`.
