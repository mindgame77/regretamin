# Deck research: one set of instructions for every researcher

These files are the shared rulebook for how a Regretamin pitch-deck report is made. The API path and any research bot should follow the same rules, so a founder gets the same quality of feedback whoever does the work.

**Scope (approved 9:39 AM PT, America/Los_Angeles, not yet in code).** The scoring rules in this folder are **pre-seed and seed** rules. Series A and later — including later-stage raises, IR decks, media kits, and other not-a-raise files — still get feedback and a score, but with their own later-stage rules. Those rules are not written yet (see [03_scoring.md](03_scoring.md): *To do: later-stage rules, not yet defined*). *Why it is better:* our founders are mostly pre-seed and seed, and seed rules misjudge later-stage decks. Testing of these rules focuses on pre-seed and seed decks for now (the raise the deck was built for, not the site label).

This folder describes:

- **Current code** (what the live report does today, as of 4 Dec 2026, main @ 5e8d5b79).
- **Approved, not yet in code** (Alex's decisions of 4 Dec 2026). These are the target rules. They do not change the live report until he says to build them.
- **To do: later-stage rules, not yet defined** (Series A and later still get feedback and a score; the rules for those decks will be written later).
- **Proposed, not decided** (ideas only, in [05_investor_list.md](05_investor_list.md)).

Each rule lives in exactly one file. Other files may point to it; they do not repeat it.

Status of this work: **docs only.** Nothing in this folder has been built, and nothing on the live site has changed.

## Golden rules

These apply to every step, every researcher, and every fact shown to a founder.

1. **Never invent facts.** Report only what the deck, the founder's note, or a source page you actually opened states. If you are not sure, leave the item out. An empty list is a correct answer. Never guess a country, a number, a person, a source, a competitor, or a moat the deck does not show.
2. **Every fact needs a source.** A looked-up fact (a competitor, a past company, a comparable round, a booming industry, a checked moat) is shown only with the address of a page the search really returned. A row without that source is thrown away. Facts taken from the deck are tied to a slide ("Slide N"), "Whole deck", or "Not in the deck".
3. **Never say the company will or will not raise money.** Never tell the founder to drop the idea. Do not flatter. Do not invent a problem to fill a slot.

The founder's note comes first: when it corrects how a deck could be read (the sector, the stage, the country, the ask, what the company does), follow the note. LinkedIn addresses cannot be opened; they are only a name hint.

## The flow, in order

1. **Upload.** After sign-in, the founder's PDF is stored in the private `decks` bucket. A `ready_reports` row is made (`deck_path`, `deck_name`, `linkedin`, `note`). This step is site code, not a researcher instruction.
2. **Read the deck** — [01_deck_reading.md](01_deck_reading.md). Read every slide. Record the company, claims and proof, flags, strengths, what is special, a one-sentence USP and any moat the deck shows, and a complete written record of the deck. A separate pass picks 1 to 5 narrow sectors.
3. **Research the market** — [02_research.md](02_research.md). From the written record (and the web), find real competitors, companies that tried the idea before, the founders' earlier companies, whether this industry is booming right now, and how the asked valuation or raise compares with similar recent rounds. Every looked-up row needs a source page the search really returned.
4. **Score the deck** — [03_scoring.md](03_scoring.md). Fixed arithmetic turns the judged points into part scores and one overall score. A valuation comparison is information only: it is not part of the score. Super-green flags can cancel reds before the cap is applied.
5. **Write feedback the founder can act on** — [04_feedback.md](04_feedback.md). The wording of flags, suggestions, the next step, the score phrase, and the lines on each firm card.
6. **Build the investor list** — [05_investor_list.md](05_investor_list.md). No AI at pick time. The database scores firms; fixed rules place them in slots. Firms are picked again after research, using the competitors that were found.
7. **Save the report** in the shape in [06_output_format.md](06_output_format.md). The founder's page then shows `/report-new/` (phone: `/report-phone/`).

Changes to these rules are recorded in [CHANGELOG.md](CHANGELOG.md).

## Where the live code lives today

The prompts and arithmetic are still in the code, not loaded from these files. The main files:

- Deck reading prompt and scoring arithmetic: `launch/functions/api/_ready/rules.js` (`systemPrompt`, `assemble`, weights and scores).
- The 217-row checklist and the special list: `launch/functions/api/_ready/checklist.js`, `special.js`.
- Sector call: `launch/functions/api/_ready/sectors.js`.
- Web research prompt and source checks: `launch/functions/api/_ready/research.js`, plus notes in `launch/functions/api/_report/job.js`.
- Firm picker: database function `v2_ready_firms_v3`; slots and rotation in `launch/functions/api/_ready/pick.js`.
- The one-report job: `launch/functions/api/report.js`.

A later, safe way to make these files the single source, without changing behaviour: generate them from the code in CI (so they cannot drift), then, when Alex wants to edit rules in plain files, generate the code from the files at build time and fail a test if the two differ.
