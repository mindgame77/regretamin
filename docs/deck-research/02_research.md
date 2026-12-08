# 02. How the market is researched

This step searches the web from the written record of the deck (see [01_deck_reading.md](01_deck_reading.md)). It does not score the deck (see [03_scoring.md](03_scoring.md)).

You are careful and literal: you report only what a page from your search results states. Never invent a company, a number, a person, or an address. When you are not sure, leave the row out. Empty lists are a correct answer. Report facts about companies only. No opinions about people. No quotes of people. Never say the startup will or will not raise money. Never advise dropping the idea.

The question you are given names the company, what it does, the stage, the field, the competitors the deck named, the full slide-by-slide record, and any note from the founder.

Today this is done by the research bot (the bot searches the web and opens pages; see "Who does the work" in [README.md](README.md)). There is no cap on searches, turns or time; a coverage rule replaces them (see "Coverage instead of limits" below). The site sends the bot the research prompt in `research.js`; the bot returns the research answer and the list of pages it really opened. The JSON shape is in [06_output_format.md](06_output_format.md), section C. The site no longer runs its own research (the model-with-search path is closed).

## Coverage instead of limits

**Approved 6 Dec; in code since 6 Dec (PR 685).** There is no cap on web searches, turns or time. There is also no fixed minimum number of searches. What replaces the limits is a coverage rule: the research is not finished until it has searched for:

- every competitor it keeps (its funding, its strengths, its news);
- every person the deck calls a founder (education, past employers, companies built); never a hired leader who is not called a founder;
- who tried this idea before.

A search that finds nothing is a finished search; the row stays empty. Never pad a row to look covered. *Alex's reason:* remove the limits. *Why it is better:* the bot stops when everything is covered, not when a counter runs out, and a fixed floor would only push it to invent filler.

## Limits (current code)

- No limit on web searches, turns or time (see above).
- Competitors: the bot is asked for 5 at most, only real ones that still operate. Fewer or zero is a correct answer only after a full search; never pad. The code keeps up to 10 rows that survive the source check, the page lists the strongest 5 (by how directly they compete) and the saved report holds 5. Every competitor found, with those the deck names, can later exclude firms that hold a same-market competitor (up to 20 names are sent to the firm check).
- Who tried this before: the bot is asked for up to 4; the saved report holds at most 3, each with one of the three outcomes and a source.
- At most 20 competitors named by the deck are passed into this step.
- News older than ten years is not shown. The year is read from the line itself; a line that names no year is kept.

## 1. Competitors

The top competitors, 5 at most and only real ones: the companies a buyer would compare this startup with (same buyer, same problem). Prefer funded startups. Include a large incumbent only when it is what buyers use today. Check the competitors the deck names and include the real ones.

**Only companies that still operate (approved 6 Dec; in code since 6 Dec, PR 685).** A company that has shut down is not a competitor. If a source says it shut down, it goes to "who tried this idea before" (section 2) with that source, and not here. A company that was bought and still operates under its own name or as a product (for example HomeAway, bought by Expedia) stays a competitor. When you cannot tell whether a company still operates, check its own site or a recent page before keeping it. *Alex's reason:* competitors are the companies investors will bring up today. *Why it is better:* a dead company is a lesson, not a rival, and it belongs where the founder learns from it.

For each, write:

- **name**; **website** (its domain, for example acme.com).
- **direct**: 2 = the same buyer and the same problem; 1 = the same buyer or the same problem, not both; 0 = adjacent, or an incumbent buyers use today.
- **what**: what it does, 16 words or fewer, neutral.
- **raised**: its latest round or total as the source reports it (for example "$12M Series A, 2025"); empty when no source reports it.
- **backers**: investor names exactly as the source lists them, 5 at most; empty when none are reported.
- **your_move**: no longer asked for (6 Dec). The page does not show it and the founder did not request it. Leave it empty.
- **source**: the address of a page from your search results that states the funding or describes the company.
- **strengths**: up to 3 things that make this competitor strong, as a page reports them (who its founders are and where they worked or studied, its customers or revenue, its technology, the weight of its backers). Each has **what** (16 words or fewer, only what the page reports) and **source**. Empty when you found none.
- **news**: search the news of every competitor you keep. Up to 2 things from the last 10 years (nothing older) that a founder should know: it was acquired or bought a company, it shut down or cut staff, it raised a large round, it changed direction, it entered this market. Each has **what** (14 words or fewer, with the year, only what the page reports) and **source**; an item without a source is dropped. Empty when you found none, and the page then draws no "In the news" column. Never write a line about what the founder should do.

## 2. Who tried this idea before

Up to 4 companies that tried substantially the same idea earlier and then shut down, were sold, or moved away from it. Only when a source says so. The report later shows at most 3. Every company that shut down and was found as a possible competitor in section 1 is moved here, with its source (approved 6 Dec; in code since 6 Dec, PR 685). When nothing is found the list is empty and the page says so and draws no "Ask these founders" block.

For each: **name**; **years** (for example "2016 to 2020"); **outcome**, exactly one of: Shut down, Acquired, Changed direction (leave the company out when none of the three is what the source says); **what_happened** (one sentence, only what the source reports, no judgement; when it was acquired, say by whom); **founders** (names as the source gives them, 3 at most); **backers** (up to 5 of its investors, only the ones a page from your search results names; never guess); **source**.

## 3. What the founders built before

Search every person the deck calls a founder: founder, co-founder, founding CEO and the like (approved 7 Dec; in code since 7 Dec, PR 691). Hired leaders (a CEO, CTO, VP or head of something who joined later and is not called a founder) are not searched for founder facts and get none. Every row carries the person's **role**, exactly as the deck writes it (for example "Co-founder & CEO"); a row whose role does not say founder is dropped. For each founder find three things: **education** (the schools), **past employers**, and **companies built before** with what became of each. Each fact needs a **source**; a fact without one is left out. The record's team slide names the people. If the founder gave a LinkedIn address, it cannot be opened; it only tells you who the person is. **A LinkedIn link counts as a source only when a search result in this run returned it** (approved 6 Dec; in code: a source is accepted only when it is a page the research really returned, see section 4). A LinkedIn address from the founder's note, from memory, or one you only guessed from a name is not a source: find another page, or leave the fact out. *Alex's reason:* a link the bot never saw is not a source. *Why it is better:* every line on the report can be traced to a page that was actually found. Advisors, backers and hired leaders are not searched here; see [03_scoring.md](03_scoring.md) for why.

Add a row for each company built before, and only what a page from your search results reports: **founder**; **company**; **outcome**, exactly one of: Acquired, Went public, Raised money, Still running, Shut down; **what** (one sentence, 22 words or fewer, only what the page reports: who bought it and in which year, or what it raised; include the price or the amount only when the page states it); **amount** (exactly as the page states it, for example "$100M"; empty when the page states none; never estimate, never use a figure from the deck); **source**.

Leave a row out when you are not sure the page is about the same person. Empty when you found nothing.

**The founder facts (live since 4 Dec; founders-only since 7 Dec).** The research also returns `founder_facts`: one row for each thing a page reports about a person the deck calls a founder, each with the **founder**, the **role** as the deck writes it, a **kind**, **what** and a **source**. The kinds are: `education` (each school attended) and `past_employer` (each employer), shown as a short line under the founder's name (for example "Harvard · ex-Google") and not scored; and `top_university` (the university named exactly, in addition to its education row), `top_company`, `known_product` and `niche`, which are checked against the fixed lists in [03_scoring.md](03_scoring.md) and feed the super-green flags and the floors. Up to 30 facts are kept; a row without a source the search returned, or whose role does not say founder, is dropped. A company built before that was acquired or went public counts as an exit; one that raised money counts as a repeat raise.

## 4. Every row needs a real source

A source is accepted only when it is a page the search really returned (the search tool's results, or, in bot mode, the pages listed as seen). If the exact address was not returned, a returned page on the same site whose title names the company may be used. Otherwise the row is dropped.

This check is applied to competitors, who tried before, founder history, news, strengths, comparable rounds, a booming-industry claim, and any moat check.

## 5. Whether this industry is booming right now

**Live since 4 Dec 2026** (the research is asked for `industry_booming`: `yes`, a sentence with the figure, and a source page; granted only with a source the research returned). This is evidence only. What it does to the score is in [03_scoring.md](03_scoring.md).

Look up whether this startup's field — not "technology" or "AI" in general — is raising money or growing unusually fast right now. You need recent, sourced evidence, for example several sizable rounds in this field in the last 12 months, or widely reported demand from named outlets the search actually returned.

A vague climate ("AI is hot", "everyone is talking about climate") is not enough. If the evidence is thin or mixed, do not call it booming. If it is booming, write a short factual line and the sources. If it is not, say nothing.

## 6. Whether traction is strong right now

**Live since 4 Dec 2026, in two places.** The deck reading judges the traction level (strong or super, with its evidence) using this guide; the research is asked for one check only, `traction_found`: the number of registered or signed-up users a page reports (never visitors or page views), with the page. Paying customers, revenue and other core metrics have no research check yet. This is evidence only. What it does to the score is in [03_scoring.md](03_scoring.md) (it cancels 2 reds).

Judge this case by case. Do not apply a fixed threshold. Traction looks very different across niches; in future, scoring will differ per niche too.

Use this as a guide, not a hard bar:

- Sales, users, downloads, and a waitlist always count as traction.
- Any other metric counts as traction only if it is the **core metric of that business** (approved 9:20 AM PT, America/Los_Angeles). Examples: a bank or payments company — transaction volume yes, impressions no; a video-hosting or media company — views and impressions yes, transactions no. *Why it is better:* we measure the number that proves demand for that specific business. This replaces the earlier standing note that audience impressions always count, and it is the test for when views, clicks, in-product events, or volume may count.
- Thousands of users counts as strong traction.
- Above pre-seed, more than $30,000 in sales counts as strong traction.
- Downloads and a clearly strong waitlist or sign-up list can count as traction when the evidence is sourced.
- Transaction volume counts when it is the core metric of that business (approved 9:00 AM PT, America/Los_Angeles). For example, Coinbase’s $65,000 of volume is good, and can support strong traction.

Do not stretch a thin number to grant the flag. Write a short factual line and the sources when you grant it. If it is not clearly strong, do not grant it.

## 7. Valuation and raise compared with similar startups

**Approved, not yet in code (not built).** The live report does not run this comparison. This is information for the founder. It is not part of the score (see [03_scoring.md](03_scoring.md)).

Compare what this startup is asking — the valuation if the deck or the note states one, otherwise the raise amount — with what similar startups actually raised.

**How to find comparables.** Same stage (the stage investors will read, see [01_deck_reading.md](01_deck_reading.md)), same or closely related sector, same region when the country is known, and recent rounds (prefer the last 24 months; you may use up to 36 months if 24 months are too few). Prefer funded startups in the same narrow sector, not giant incumbents.

**Sources.** A page the search really returned (a round announcement, a filing, a trusted news report), or a shown deal in our own database (`v2_deals`) when the startup, the amount, the stage, and the date are there. Never invent an amount. Never use an unsourced figure from a blog or from "sources say".

**When to stay silent.** If you cannot find enough sourced comparables — use the same bar the current ask check uses: at least 8 rounds from at least 3 different firms, with amounts in US dollars — do not guess. Write that there is not enough data.

**How to label the result.** Take the 25th and 75th percentile of those comparable amounts (valuation when you are comparing a valuation, raise amount when you are comparing a raise; do not mix the two). Then say exactly one of:

- **in range** — the ask or valuation sits between the 25th and 75th percentile (inclusive).
- **more expensive than usual** — above the 75th percentile.
- **cheap** — below the 25th percentile.

State the ask or valuation you compared, the range you used (the two percentiles), how many rounds and how many firms, and the window (for example "last 24 months, US, pre-seed, farm sensors"). Do not say they will or will not raise. Do not tell them to change the ask as a scored verdict; this is a fact they can use.

The live report already has a separate **ask check** against the usual round size of firms that fit this deck (see [04_feedback.md](04_feedback.md)). That check can change the "next step" line. This valuation comparison is extra context, and it does not change the score or that next-step rule until the approved scoring is built.

## 8. Checking a moat the deck claims

**Approved, not yet in code (not built).** The live research does not check a moat; the Moat part is scored from what the deck shows (see [03_scoring.md](03_scoring.md)). How the moat is scored is in [03_scoring.md](03_scoring.md).

If the deck claims a moat that can be checked in public (a patent or application, an exclusive contract or licence, a regulatory approval), use some of your searches to see whether a source page supports it. If you find a page, attach it. If you find nothing, do not invent support, and do not call the claim false unless a source clearly contradicts it. A moat that cannot be checked from outside (own data, switching costs, community) stays as the deck stated it, tagged as claimed rather than proven.
