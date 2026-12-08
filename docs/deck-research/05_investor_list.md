# 05. How the investor list is built

No AI at pick time. The database function `v2_ready_firms_v3` applies hard filters and gives every candidate its points. Fixed rules then rotate close scores, place firms in slots, and write the reasons (the wording of those reasons is in [04_feedback.md](04_feedback.md)).

The list is built twice: once after the deck is read, and again after research, using the competitors that were found. The first two firms already shown stay; the rest may change.

## What the picker is asked (current code)

The stage investors will read (see [01_deck_reading.md](01_deck_reading.md)), up to 5 narrow sectors, the country if known, up to 10 competitor names and websites, the ask in US dollars, and the report id (so this report is not counted against itself in the 30-day rotation).

The call may take up to 60 seconds and is tried up to three times if it times out. Any other error falls through at once to the older pickers `v2_ready_firms_geo`, then `v2_ready_firms`.

## Hard filters (current code)

A firm is a candidate only if all of these are true:

- It is a listed firm with at least one shown deal at the exact stage being raised, and at least one shown deal in the last 12 months.
- It has at least one deal in the deck's narrow sectors, or (as a wider match) in the broader sector those narrow sectors sit in.
- It is not holding a competitor in the same market. A competitor is matched by website first, then by cleaned name. If the competitor's country is in the founder's region (or the country is unknown, or the name is ambiguous), the firm that backed it is left out. A competitor clearly in another region is recorded as "elsewhere" and can add points instead.

## Points (current code)

From a 2-year window of shown deals, with light smoothing so 1 of 3 deals is not treated as a firm pattern:

| Signal | Points |
|---|---|
| Share of deals in the deck's narrow sectors | up to 40 (a wider, broader-sector match gets half of that share) |
| Extra narrow sectors that also match | 5 each, at most 10 more |
| Share of deals at the exact stage | up to 40 |
| Startups backed in the founder's country (more if the firm is based there) | up to 20, scaled by how many such startups we hold; never less than 7 if the firm is only in the same region |
| Backed a named competitor that is clearly in another region ("a model in a market next door") | 8 |
| The ask sits inside this firm's usual cheque range (25th to 75th, needs 5 amounts) | 8; or 4 if it is within half to twice that range |
| Firm signals: investing faster this year; often leads; new fund in 12 months; focused on this sector (narrow match only); top firms follow it | 3 each (the last of those is 2) |
| Slowed in this sector | minus 6 |

A firm whose smoothed share of 2-year deals at the exact stage is under 15% is a **long shot**: never best or strong; at most 3 of them, in a last group of their own.

The picker keeps up to 30 narrow matches, 15 wider matches, and 3 long shots, ordered by score, then by deals in the last 12 months.

## Slots, rotation, and what the founder sees (current code)

Every report shows at least 5 firms when that many exist after the wider match, and at most 8.

- Ready: 1 best match, 3 strong targets, then up to 4 more ("also a fit"). Ready means a deck score of 7.0 or more and no red flags left (five-part scoring, live since 4 Dec 2026). For a report made before that, ready means a deck score of 8 or more.
- Not ready: 5 firms "to aim at once this is fixed". From a score of 7 the firms still come in the groups, with "What to say". (Old scoring: "Ready to pitch" and the pitch button stay at 8.)

Scores within 10% of each other may swap so that a firm already used as a top pick on the last report, or used in the top slots of more than 3% of decks in 30 days (once there are more than 100 decks in 30 days), goes after the others. Then the firm shown less often in 30 days goes first. A firm clearly ahead of the next keeps its place. A firm never suggested before gets a small boost (3 points) so it gets seen.

Firms that know the field but have stopped in it ("feedback") are at most 2, and never in the best or strong slots. The "feedback" and "long shot" groups are not sent to the page. They are still stored and logged.

The one-report job (25 credits, charged once at the end, only when the work is done) delivers the full list in the same report. The old two-step flow showed only the first 2 firms before the research was paid for and counted the rest as "N more firms that fit"; a report made that way keeps it.

A deck that is ready, scores 9 or more, and shows real traction (revenue, paying customers, or at least 1,000 users) or a well-known employer or university in the special list, can also get a short "outstanding" link into the investors directory, with up to 5 of the latest fitting deals.

If the founder later tells us their country (the deck did not say), the firms are picked again for that country. Nothing else in the report changes.

## The second pick, after research (current code)

The competitors found in [02_research.md](02_research.md) are sent back to the picker (up to 20 names and sites). The first 2 firms already shown stay. The rest are arranged again with the same slot rules. Firms that hold one of those competitors in the same market are marked or left out, as in the hard filters above.

## Proposed, not decided

These are ideas only. They are not approved and not in the live picker. Each is offered because the site's aim is to help founders avoid bad investors and spend outreach on firms that actually write first cheques in their field.

1. **Use our own bad-investor data.** Exclude, or move to the back with a warning, firms that have an active lawsuit (`v2_legal_items`) or a red-tone review (`v2_reviews`). Why it would be better: today the picker can put a firm with red reviews or an open case in a top slot, which works against the site's promise. Downside: dismissed or old cases (for example a dismissed 2021 case) need a clear rule so firms are not punished unfairly.
2. **Require a real recent fit for the firms shown.** On top of today's "at least one deal in 12 months", require at least one deal in the last 2 years that is both the exact stage and the deck's sectors (`n24_fit` at least 1), or at least one deal in the last 90 days. Why it would be better: it stops quiet firms and zero-fit firms taking a founder's limited outreach. Downside: niche sectors may show fewer than 5 firms.
3. **Unknown country: ask the founder instead of matching worldwide.** Why it would be better: when the deck does not say where the company is based, geography is ignored and firms from anywhere can appear. Downside: one more question in the upload flow, which founders would see.
