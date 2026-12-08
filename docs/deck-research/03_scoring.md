# 03. How the deck is scored

This file is the only home of the scoring rules. Feedback wording is in [04_feedback.md](04_feedback.md). Investor picking is in [05_investor_list.md](05_investor_list.md).

There are two layers, kept apart on purpose:

- **Live: five-part scoring** — what every new report computes. Alex's decisions of 4 Dec 2026, in code and on the live site since that day (the first five-part report was saved at 2:45 PM PT on 4 Dec; every report finished since then uses it). The result page (Alex’s design, approved 10:28–10:29 AM PT) shows five part pills, a short summary, and What’s exceptional about you; the page shows the final score only, with no explanation line under it about a cap or a floor. A few lines inside it are still **approved, not yet in code**; they are marked.
- **Old scoring (reports made before 4 Dec 2026)** — the 17-area scoring. It is still in the code and is what a report made before 4 Dec keeps. Saved reports are never rescored. It is kept at the end of this file for reference.

---

## Live: five-part scoring (since 4 Dec 2026)

The arithmetic is in `launch/functions/api/_ready/score5.js`; the part weights are in `launch/functions/api/_report/view_rules.js`. **Research is part of the score** (Alex, 4 Dec 12:47: a score without research is not a real result): the score is worked out once from the deck, then again when the research is in (the founder lookup and the traction check feed the super-green flags and the floors). The page and the saved report carry the second score. Every rule below is in code unless its line says **approved, not yet in code**.

### Parts scored (each 1 to 10)

**Approved 10:28 AM PT, America/Los_Angeles (this updates the earlier seven-part list); live since 4 Dec.** These five parts, and only these, make the overall score:

- **Team**
- **Idea** — Problem & idea and Market folded in
- **Moat** — Competitive advantage: USP and a real moat (the same two checks as before)
- **Competition** — Competition & risks
- **Traction** — Traction and How you will grow folded in

A merged part is scored 1 to 10 as one part, covering both of the folded-in topics. In code the deck reading gives one number for each of Team, Idea, Competition and Traction, as a whole, one decimal allowed; it is not an average of the separate comments (Alex, 4 Dec 12:47). Moat is not a number from the reading: it is worked out from the two checks below. A part the deck says nothing about has no number and drops out of the average; it is never a zero.

Flags about the deck itself, the raise, or the product can still appear as feedback (see [04_feedback.md](04_feedback.md)). They are not scored as their own parts under these rules. Product evidence may still inform Moat and Traction. The valuation comparison is information only (below).

### Weights

**Live.** The weights stay the same, and a merged part gets the weight of the part it is named after (Idea uses the Problem & idea weight; Traction uses the Traction weight; Market and How you will grow do not add a second weight).

| Part | Pre-seed | Seed |
|---|---|---|
| Team | 2 | 1.5 |
| Traction | 1 | 2 |
| Moat | 1 | 2 |
| Idea | 1 | 1 |
| Competition | 1 | 1 |

Sum of weights: **6** at pre-seed, **7.5** at seed. A deck later than seed is scored with the seed weights. The page's "How we score" card shows the weights used for the deck's stage.

At pre-seed, team matters most (Team ×2; every other part ×1). At seed, investors judge mostly on traction and defensibility, and team still matters: Traction ×2, Moat ×2, Team ×1.5, all other parts ×1.

**Which raise to score (practice, written 9:27 AM PT, America/Los_Angeles).** Score the raise the deck was built for, and flag when the site label (stage, year, or amount) differs.

**Scope (approved 9:39 AM PT, America/Los_Angeles).** The weights, caps, floors, and verdict bands in this file are **pre-seed and seed** rules. Series A and later — including later-stage raises, IR decks, media kits, and other not-a-raise files — still get feedback and a score. Their own later-stage rules are not written yet. **Until they are, such a deck keeps its real stage name ("Series A"), is scored with the seed rules in this file, and is marked *later-stage rules to come*** (approved 7 Dec; in code since 7 Dec, PR 691; the report page shows the note next to the stage since 8 Dec, PR 692). The seed score is a stand-in, not the later-stage rule set. *Why it is better:* our founders are mostly pre-seed and seed, and seed rules misjudge later-stage decks. Testing of these rules focuses on pre-seed and seed decks for now.

### Team part score cap

**Live.** A regular team — one with none of the edges listed below — can score at most **9 out of 10** on Team. Team can reach **10 out of 10** only if at least one of these is true: a founder has a top university, a top company (for example Google), or an exit; the company has huge or strong traction; or a founder has deep niche expertise. A solid regular team still scores high, up to that 9 cap. In code the edge is any founder signal that passed the checks (an exit, a top university, a top company, a known product, a repeat raise or deep niche experience) or strong traction.

Top university, top company, an exit, strong traction, and deep niche expertise remain super-green flags that can cancel reds in the overall score. That does not change.

### Red vs yellow

- **"Not in the deck" is yellow**, unless it is a must-have for that stage. The exact must-have list per stage is not written yet. Until it is, do not treat a missing slide as red except where a rule below says otherwise. **Live:** any flag the reading marks "Not in the deck" is shown as yellow, and the reading is told that a missing thing is a yellow flag. The critical rows (4, 14, 15, 89, 107, 170, 171) still raise a flag's importance number, which orders the flags; they are not the approved must-have list.
- **Too many slides is never red**, at any stage. It is a **yellow with a tip to shorten**. **Live:** a length flag (checklist rows 1 and 2 in [01_deck_reading.md](01_deck_reading.md)) is shown as yellow, never red; the red wording in those two rows is only used by old-scoring reports.
- **Conflicting numbers** (for example $1M revenue but 500 users × $1,000) are **always red**, in any part, at any stage (live: the reading is told so). Super-green flags **can** cancel this red in the score (it then does not count toward the cap), but the red is still shown as something the founder must fix.
- **A comparison grid** that marks the startup better at everything is **yellow, not red**. Live: the reading is told it is a yellow flag, never red, because nothing in it is specific. The suggested note, "nothing is specific; name the one real edge", is **approved, not yet in code**: the reading writes its own wording.
- **Missing team slide at pre-seed.** Score the Team part from research: exits and other founder facts still count, and they can still be super-green flags. Also add a yellow: "show your team in the deck". Live: the Team part is read together with the research, and a missing team slide is a missing thing, so a yellow. The separate yellow wording "show your team in the deck" is **approved, not yet in code**.

### Moat (two checks)

This part (Competitive advantage) is scored on two checks only. How to gather the evidence is in [01_deck_reading.md](01_deck_reading.md) (from the deck) and [02_research.md](02_research.md) (checking a public claim).

1. **USP clear.** Can the deck say, in one sentence, why buyers pick them over the alternatives?
2. **Moat.** What stops others copying? Count only a real moat the deck shows, of these kinds: technology, IP or patents; network effects; own data; switching costs; exclusive contracts or partners; brand or community; regulation or licences.

If both checks are met, the part scores high. If only one is met, the part scores in the middle. If the USP is unclear and there is no moat, that is a **yellow with a suggestion, not a red**, unless it is a must-have. The suggestion tells the founder to write the one-sentence reason buyers pick them, and to name the thing that stops others copying, if they have one.

**Live point numbers (Alex, 4 Dec 12:47):** both checks met scores **9**, one met scores **6**, neither met scores **5**. Neither is a yellow with a tip, so it never gets a red-level score. The part is worked out from what the reading reports (the USP sentence, the moat kinds and their evidence), not from a number the reading gives.

### The formula

**Live.**

1. Base score = sum(part score × weight) / sum(weights).
2. Super-green flags cancel reds **before** the cap is applied, including a conflicting-numbers red.
3. The reds that remain set a cap: 1 red → 7.5, 2 → 6.5, 3 to 4 → 5.5, 5 or more → 4.5 (proposed levels, approved as the working cap).
4. Take the lower of the base score and the cap: min(base, cap).
5. Then apply any score floor (below): final score = **max(floor, min(base, cap))**. If no floor applies, the floor is 0 and this is just min(base, cap).
6. Verdict bands (approved 9:04 AM PT, America/Los_Angeles; this updates the earlier 8.0 bar): **Ready to send** = 7.0 or more, and no reds. **Almost ready** = 5.0 to 6.9, and no reds. **Not ready yet** = below 5.0. A deck with remaining reds is not Ready (the founder still sees "Fix N thing(s) first").

Cancelled reds are still shown as things to fix. They just do not count toward the cap.

The cap is a ceiling only: the score is never above it. The average is not squeezed into a one-point band under it (that squeeze is current-code behaviour only).

### Super-green flags (the list can grow)

Each flag is granted only when the evidence is real (from the deck, the founder lookup, or a sourced research page). A cancelled red is still shown. On the result page, these flags show as badges with no number in What’s exceptional about you (approved 10:28 AM PT; see [04_feedback.md](04_feedback.md)). Do not show a 12/10 or any cancel-count number on the badge.

| Flag | Reds it cancels |
|---|---|
| Founder exit | 2 |
| Strong traction now (sales, users, downloads, a waitlist, or a core-metric volume for that business) | 2 |
| Top university / top company | 1 |
| Repeat founder with a past raise | 1 |
| Deep niche experience | 1 |
| Related angel investors in the round | 1 |
| Booming industry right now | 1 |

**Booming industry right now** is granted only when research finds sourced, recent evidence that this field — not a vague wider trend — is booming (how to judge that is in [02_research.md](02_research.md)). If the evidence is thin, do not grant it.

**Strong traction now** is judged case by case, not by a fixed threshold (how to judge that is in [02_research.md](02_research.md)). Live: the deck reading judges it (level strong or super, with its evidence); the research then checks registered users only. It cancels 2 reds. **Sales, users, downloads, and a waitlist always count as traction.** Any other metric counts only if it is the **core metric of that business** (approved 9:20 AM PT, America/Los_Angeles). Examples: a bank or payments company — transaction volume yes, impressions no; a video-hosting or media company — views and impressions yes, transactions no. *Why it is better:* we measure the number that proves demand for that specific business. This replaces the earlier standing note that audience impressions always count, and it is the test for when views, clicks, in-product events, or volume may count. Transaction volume still counts when it is the core metric (approved 9:00 AM PT; for example Coinbase’s $65k).

### Valuation check: not part of the score

**Approved, not yet in code (not built).** Comparing the asked valuation or raise with similar startups (same stage, sector, region, recent rounds) is **information only**. It may say "more expensive than usual", "in range", or "cheap". It does not change the base score, the cap, or "Ready to send". How to find comparables and how to apply those three labels is in [02_research.md](02_research.md).

### Score floors

**Approved 4 Dec (9:05 AM PT; stacked 9.5 floor added 9:14 AM PT); live since 4 Dec; the 9.5 floor tightened 7 Dec (in code since 7 Dec, PR 691).** A floor lifts the final score after the red cap. Formula: **final = max(floor, min(base, cap))**. The 8.5 and 9.0 floors apply even when red flags remain; the reds are still shown as things to fix. **The 9.5 floor is blocked by any red flag.** If more than one floor applies, use the higher one.

1. **Stacked floor (floor 9.5).** The final score is at least **9.5** only when ALL four of these hold (approved 7 Dec; in code since 7 Dec, PR 691):
   - **Both signals:** strong founders and strong traction together. “Strong founders” uses the written super-impressive-founder list below. “Strong traction” uses the test in this file (sales, users, downloads, a waitlist, or a core-metric volume for that business).
   - **Both parts at 7.5 or more:** the Team part and the Traction part are each read at 7.5 or higher. A part with no number does not pass.
   - **No red flags:** the deck has no red flags at all. A red that a super-green flag cancelled still blocks the 9.5.
   - **Both signals confirmed by research:** a strong-founder signal and the traction are each confirmed by a page the research really returned. The deck's own claim alone is not enough. Today the research confirms traction through registered users a page reports; paying customers and revenue have no research check yet, so a deck whose traction is only those cannot reach 9.5 until that check exists.

   When any of the four is missing, the 9.0 and 8.5 floors below still apply. Before the research is in, no deck gets 9.5. *Alex's reason (7 Dec):* almost every deck was getting 9.5, which is not fair. *Why it is better:* 9.5 now means a deck that is strong on both, clean, and checked, so it stands apart from single-signal decks.
2. **Massive traction (floor 9.0).** At pre-seed or seed, hundreds of thousands of **users** or more (for example 5 million users) means the final score is at least **9.0**. In code the bar starts at **100,000 registered users**, the figure the deck shows or a research page reports (Alex, 4 Dec 12:47). Users win; missing revenue in the file does not block the floor. The 9.0 floor is **users-only** (approved 9:27 AM PT, America/Los_Angeles). **Registered users count toward this floor** (approved 9:48 AM PT, America/Los_Angeles). It does not matter which side of a marketplace they are on (for example 175,000 registered creatives). Anonymous visitors, pageviews, and unlabeled “readers” of a public page do not count unless the deck shows they are registered or signed-up users (accounts or email subscribers). Core-metric volume (views, events, or transactions) counts as strong traction, but it counts toward the 9.5 floor only when a research page confirms the traction (see the stacked floor above), and it does not trigger the 9.0 floor. *Why it is better:* registrations are real users, and a marketplace should not be judged on only one side’s label. How this floor should work at Series A and later is part of the later-stage rules, not yet defined.
3. **A super-impressive signal (floor 8.5).** Any one of these means the final score is at least **8.5**: a super-impressive founder (list below); super-impressive traction; a super-impressive moat; or another equally exceptional signal.

**Who counts as a founder for these signals (approved 6 Dec; narrowed to founders only 7 Dec; in code since 7 Dec, PR 691).** Exit, top university, top company and "built a known product" count only for the people the deck itself calls founders (founder, co-founder, founding CEO and the like). They never count for hired leaders (a CEO, CTO, VP or head of something who joined later and is not called a founder), and never for advisors, board members, angels or other backers, even when the person is famous or the deck names them on another slide. Each signal carries the person's role as the deck writes it; a signal whose role does not say founder is dropped. A signal that belongs to a hired leader or an advisor is not used for the super-green flags or for the floors. *Alex's reason:* advisors must not count as founders. *Why it is better:* an investor reads the people who run the company, and a score that borrows an advisor's exit overstates the team. Example: an advisor's earlier exit no longer lifts a deck to the 8.5 floor.

**Super-impressive founder (written list, approved 9:18 AM PT; top-university list approved 9:54 AM PT; the hired-leadership addition of 9:33 AM PT was withdrawn 7 Dec).** A founder counts if at least one of these is true: an exit; a top university; a top company (for example Google); or a senior role building a known product. **Hired leadership does not count**, for the 8.5 floor or for the 9.5 stacked floor, even when shown on the team slide. *Alex's reason (7 Dec):* only people the deck calls founders get founder facts. The 8.5 floor still applies when the company has no customers; missing customers stays a yellow. *Why the written list is better:* two researchers can’t disagree on who gets the floor.

**Top university (approved 9:54 AM PT, America/Los_Angeles).** A founder’s university counts if it is one of the eight Ivy League schools or is in the **current QS World University Rankings top 25** (so non-US schools count too). As of this decision, that ranking is the QS World University Rankings 2027. A degree from a listed university, including its graduate and professional schools (for example Harvard Business School), counts. Specialist schools that are not themselves on the list (for example London Business School) do not count on their own. When the QS ranking is updated, use the then-current top 25 and keep all eight Ivies.

Ivy League (all eight): Brown University; Columbia University; Cornell University; Dartmouth College; Harvard University; Princeton University; University of Pennsylvania; Yale University. Princeton, Columbia, Brown, and Dartmouth are not in the QS 2027 top 25 and still count because they are Ivy League.

QS World University Rankings 2027, top 25: 1 Massachusetts Institute of Technology (MIT); =2 Imperial College London; =2 Stanford University; 4 University of Oxford; 5 Harvard University; 6 University of Cambridge; 7 California Institute of Technology (Caltech); =8 ETH Zurich; =8 UCL; 10 National University of Singapore (NUS); 11 The University of Hong Kong; 12 Nanyang Technological University, Singapore (NTU Singapore); 13 Peking University; 14 Tsinghua University; 15 University of Pennsylvania; =16 Cornell University; =16 Yale University; 18 The Chinese University of Hong Kong (CUHK); 19 The University of New South Wales (UNSW Sydney); =20 Johns Hopkins University; =20 University of California, Berkeley (UCB); =22 EPFL (École polytechnique fédérale de Lausanne); =22 The University of Melbourne; 24 University of Chicago; 25 Technical University of Munich (TUM).


*Why the 8.5 and 9.0 floors are better:* one exceptional signal is what investors actually act on, so it should not be dragged down by deck gaps. The 9.5 stacked floor sits above them so a deck that has both a strong team and strong traction outranks a deck that has only one of those signals.

### Verdict bands

**Approved 9:04 AM PT, America/Los_Angeles; live since 4 Dec.** This updates the earlier rule that Ready needed 8.0 and no reds. Old-scoring reports keep the 8.0 bar.

- **Ready to send:** score of **7.0 or more**, and no reds.
- **Almost ready:** score of **5.0 to 6.9**, and no reds.
- **Not ready yet:** score **below 5.0**.

A deck with remaining reds is not Ready. The founder still sees "Fix N thing(s) first." Cancelled reds are still shown as things to fix. *Why it is better:* 7 is already a sendable deck, and founders get honest middle and low labels.

The next-step wording that uses this bar is in [04_feedback.md](04_feedback.md). A deck under 7 is not told to "go now".

### To do: later-stage rules, not yet defined

**Approved as scope, 9:39 AM PT, America/Los_Angeles. The rules themselves are not written yet.**

Series A and later — including later-stage raises, IR decks, media kits, and other not-a-raise files — still get feedback and a score. Until the later-stage rules are written, they keep their real stage name, are scored with the seed rules in this file as a stand-in, and are marked *later-stage rules to come* (in code since 7 Dec, PR 691). The seed score is not the later-stage rule set. Prior test notes may be kept for reference. *Why this scope is better:* our founders are mostly pre-seed and seed, and seed rules misjudge later-stage decks.

### Proposed, not decided

These came up in the 4 Dec 2026 Pitch Deck Hunt test. They are **not approved**. Do not treat them as rules.

- **Claims and deals.** Letters of intent (LOIs) count as positive evidence. Ambitious future plans and projections are normal in a pitch deck (no flag). A deal stated as already done, with no proof, is a yellow "show proof". It is red only if research shows the claim is false or contradicted.

---

## Old scoring (reports made before 4 Dec 2026)

This is how a report made before 4 Dec 2026 was scored, and it is still in the code (`rules.js`, used only when a report is not on the five-part rules; no new report is). Nothing below applies to a report made since 4 Dec. The model only raises flags and strengths. Everything below is plain arithmetic, so the same answers always give the same score.

### Areas and weights

Each checklist area has a weight from 1 to 10, for pre-seed then for seed. Team counts most at pre-seed; traction counts as much at seed.

| Area | Pre-seed | Seed |
|---|---|---|
| Founders and team | 10 | 8 |
| Problem | 8 | 7 |
| Market | 8 | 8 |
| Solution and product | 7 | 7 |
| Traction | 6 | 10 |
| Deck itself | 7 | 7 |
| The round | 8 | 8 |
| Competition | 7 | 7 |
| Go-to-market | 5 | 7 |
| Business model | 4 | 7 |
| Why now | 6 | 6 |
| Technology | 5 | 5 |
| Company basics | 5 | 6 |
| Cap table and investors | 5 | 6 |
| Location and US presence | 5 | 5 |
| Risks and honesty | 6 | 6 |
| Virality and audience | 4 | 4 |

"Investor fit" is not scored from the deck.

### Point scores

Importance of one raised flag, 1 to 10: red is 7 to 10, yellow is 3 to 6. The area weight is the base; "Is there one clear ask?" (row 4) adds 2; these critical rows add 1: 14 (claims you cannot back up), 15 (customer logos used honestly), 89 (how big is the market), 107 (who are your competitors), 170 (how much are you raising), 171 (what the money buys).

The score shown beside each point, 1 to 10, is the importance turned round: a red flag scores 1 to 4, an improvement (yellow) 4 to 7, a strength 8 or 9 (9 if the area weight is 8 or more, otherwise 8), the one exceptional thing 10, and each special thing 12 (the two overall scores still stop at 10). At most 10 red flags, 10 yellows, and 10 strengths are kept.

### The overall deck score today

The average is the weight of every judged point (flags, strengths, the exceptional thing, special things) by its area at this stage. No points about the founders means no founders score.

Red flags then put a ceiling on the deck score, so strengths cannot cancel deal-breakers:

| Red flags at least | Highest deck score |
|---|---|
| 7 | 3 |
| 5 | 4 |
| 3 | 5 |
| 1 | 7 |
| none | no ceiling |

With no red flags, the score is that average, to one decimal. With red flags, the score is forced into a one-point band under the ceiling: `(ceiling - 1) + average / 10`. With any red flag it stays at 7.0 or less.

**Ready to send** needs a deck score of 8 or more, and no red flags. The verdict line is: "Fix N thing(s) first." if there are red flags; "Almost ready." if there are no red flags but the score is under 8; otherwise "Ready to send."

The next-step line (the wording is in [04_feedback.md](04_feedback.md)) uses this ready bar, the stage reading in [01_deck_reading.md](01_deck_reading.md), and the ask check in [04_feedback.md](04_feedback.md). A deck under 8 is not told to "go now".
