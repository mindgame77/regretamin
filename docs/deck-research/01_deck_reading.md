# 01. How the pitch deck is read and checked

This step reads the deck and the founder's note, and writes a structured record. It does not compute the overall score (that is [03_scoring.md](03_scoring.md)) and it does not search the web (that is [02_research.md](02_research.md)).

Today the research bot reads the deck. The site queues the job and sends the bot the reading prompt (`systemPrompt` in `rules.js`) and the sector prompt; the bot answers with the deck reading and the sector call as JSON (see "Who does the work" in [README.md](README.md)). The site makes no deck reading of its own any more. A failed or unreadable reading is tried once more. Credit problems are not retried.

The user message is the founder's note and LinkedIn line (or "The founder sent the deck only."), then: "Review this deck. Answer with the JSON object only." The PDF is attached. The exact JSON shape is in [06_output_format.md](06_output_format.md), section A.

Be careful and literal. Report only what the deck and the note actually show.

## 1. Work out the company

Read every slide. Write:

- The company name, a one-line description, and **story**: the deck's story in one or two plain sentences (what they claim, for whom, why now).
- **blurb**: our own one-sentence description, at most 30 words, clearer than the deck, in plain words, no hype, nothing the deck does not support.
- **stage**: Pre-seed, Seed, or the real name of a later round. **The stage comes from the round the deck asks for** (the round it names and the size of the ask), never from the company's age, how long it has existed or how much it raised before (approved 6 Dec; in code since 7 Dec, PR 691). **A round bigger than Seed keeps its real name** ("Series A", "Series B" and so on; never "Seed") and the report is marked *later-stage rules to come* (approved 7 Dec; in code since 7 Dec, PR 691). Such a deck is scored with the seed rules for now; see [03_scoring.md](03_scoring.md). A "pre-Series A" round is read as Seed. If the deck does not name a round, judge from the size of the ask and write "unknown" only if you truly cannot tell (unknown is scored as Seed). *Alex's reason:* a stage must follow the round, not the age. *Why it is better:* the comparison with other rounds and the firms picked match what the founder is actually raising.
- **sector**: one name from the broad list in section A of [06_output_format.md](06_output_format.md). **sectors**: 1 to 5 names from the narrow list used in the sector call below, most important first. Use "Other" only when none fits.
- **ask_usd**: the ask in US dollars, or null.
- **based_in** and **country**: country is the two-letter code (US, GB, UA), taken from "based_in" or from anything in the deck or the note that shows it (an address, the team's city, a phone code). Never guess it from a founder's name.
- **slides**: how many slides.
- **traction**, only what the deck shows, otherwise null: monthly revenue in US dollars (`mrr_usd`), paying customers, users, whether the product is live, how many people work on it full time.

## 2. List the main factual claims and how well each is proven

For each claim: **proven** (a document, a named customer, a public source shown), **shown** (a screenshot, chart or link), **claimed** (the deck says so, nothing more), or **assumed** (a forecast or a guess). Tie each to a slide.

Proof has a shelf life: a customer, a number, an award or a press mention more than four years old does not prove the point today (checklist row 217). Technology is the exception: a patent, published research or a working system keeps its weight. Row 217 judges only proof the deck actually shows: when there is no proof at all, it says nothing (other rows cover missing traction). Proof must come from a source an investor would trust: a named customer, a signed contract, a bank or payment record, an audited number, a respected publication. A number with no source, an unknown blog, "sources say" or the company's own claim alone does not count. Flag proof that is too old or too weak as `fix_by: "proof"` (the founder has to earn better proof; wording cannot fix it).

## 3. Go through the checklist

The full checklist is at the end of this file (217 numbered rows). Raise a flag **only** where the deck gives real evidence that the RED or YELLOW description applies. Skip rows the deck gives no basis to judge, rows for the other stage, and rows where the deck is fine. Most rows will be skipped.

Never raise more than 10 red and 10 yellow flags: keep the ones an investor would notice first.

Do not raise "Investor fit" rows from the deck. Those are answered from our own data later, not by this reading.

For every flag write, about this deck, in plain words:

- **what**: what is wrong, in 12 words or fewer.
- **where**: "Slide N"; or "Whole deck" when it is about the deck as a whole (its story, the order of the slides, its length, how it reads or looks, what repeats or contradicts itself across slides); or "Not in the deck".
- **why**: one sentence on why an investor cares.
- **fix_by**: "words" when rewriting or rearranging the deck fixes it; "proof" when no wording can fix it and the founder first needs something real (paying customers, a signed pilot, a co-founder, a working product, a registered company). Be honest: do not call it "words" when the deck would only be hiding the gap.
- **fix**: one concrete instruction the founder can act on today.
- **n**: the checklist number. **level**: red or yellow.

- **q**: the checklist row's question, copied exactly from the checklist (the third column). Every flag and every strength names its row twice, by number and by question; a comment whose question is not the question of its number is thrown away, and the report is marked incomplete (live since 4 Dec).

Every report must say something about the deck as a whole: at least one flag or one strength must carry `where: "Whole deck"`. When the deck is fine as a whole, give that as a strength; never invent a problem.

How "Not in the deck", conflicting numbers, and deck length are scored is in [03_scoring.md](03_scoring.md). Record them honestly here; do not change the level to fit a score. **Live since 4 Dec:** too many slides is a yellow with a tip to shorten, never a red; checklist rows 1–2 below still print a red wording for length, which only old-scoring reports use. A flag the reading marks "Not in the deck" is also shown as yellow. At pre-seed, a missing team slide is a yellow "show your team in the deck"; the Team score still uses research. (The separate yellow wording "show your team in the deck" is approved, not yet in code: today a missing team slide is a missing thing, so a yellow.)

## 4. List what is good, and what is exceptional

Up to 10 checklist rows where the deck clearly does well, with the evidence on a slide. Be as strict as with the flags. If the deck has fewer real strengths, list fewer; never pad.

Find at most one truly exceptional strength (the kind an investor repeats to a partner, for example a founder who built and sold a company in this field). If there is none, use null. Ordinary good things are not exceptional, and the exceptional one is not repeated among the strengths. Give it a **kind**: the exact name from the Special list below when one fits, otherwise "".

Look for what is special in this field: at most three things from the Special list, and only where the deck or the note shows what the "counts" column asks for. This is rare; most decks have none or one, and an empty list is the normal answer. Never list what the "does not count" column describes. Never guess a founder's age, and never treat age, sex, origin or nationality as special or as a flag. The thing chosen as the exceptional strength is not repeated here.

For every special thing write **kind** (the exact name from the list), **what** (14 words or fewer), **where** and **why** (one sentence on why it is rare in this field). For every strength write **what** (12 words or fewer), **where** and **why**.

### Signals the reading reports (live since 4 Dec 2026)

The five-part scoring in [03_scoring.md](03_scoring.md) needs facts an investor weighs first. The reading reports them as `signals`, each only with evidence from the deck or the founder's note in the deck's own words; they are checked against fixed lists afterwards. Never guess; leave out anything the deck does not show.

- **founder**: one entry for each thing that is true of a founder: kind (`exit`, `top_university`, `top_company`, `known_product`, `repeat_raise`, `niche`), evidence, where, and the person's **role** exactly as the deck writes it. Only people the deck calls founders count; never a hired leader, never an advisor, board member, angel or other backer. A signal whose role does not say founder, or whose evidence mentions an advisor, is dropped. A top university counts only if it is on the list in [03_scoring.md](03_scoring.md).
- **traction**: `level` (`none`, `strong` or `super`), evidence, and `registered_users` when the deck states it.
- **moat**: `usp`, `kinds`, `evidence`, `super` (see section 5).
- **angels**: named angel investors already in this round who are known in this field.
- **later_stage**: true for a Series A or later raise, or a deck that is not a raise (an investor update, a media kit).
- **parts**: the four part scores the reading gives, `team`, `idea`, `competition`, `traction`, each 1 to 10 as a whole.
- **biggest_fix**: the single biggest thing to fix, one plain sentence of at most 60 characters.

The research can add to these, never remove (see [02_research.md](02_research.md)).

## 5. Competitive advantage: what to look for in the deck

**Live since 4 Dec 2026** (reported in `signals.moat`: `usp`, `kinds`, `evidence`, `super`). This is evidence only. How it is scored is in [03_scoring.md](03_scoring.md).

From the deck (and the note), record two things. Do not invent either.

1. **USP (unique selling point).** Can the deck say, in one sentence, why buyers pick them over the alternatives? Copy or tightly paraphrase that sentence, and note the slide. If no such sentence is possible from what the deck shows, say so plainly.
2. **Moat.** What, if anything, stops others copying? Only count a moat the deck actually shows, of one of these kinds: technology, IP or patents; network effects; data only this product produces or an exclusive data source; switching costs; exclusive contracts or partners; brand or community of the buyers; regulation or licences. "Hard work", "great team", "we move fast", or a common tool used well is not a moat.

If the deck names competitors, list them (`competitors_named`) and, in the same order, each one's website domain when the deck shows it or you are sure of it, otherwise null. Never guess a domain. Keep up to 20 names; the picker later checks the first 10.

## 6. Write the full record of the deck

Write **record**: a complete written record, so later steps can work without seeing the deck again. Plain structured text with these headings, each on its own line in capitals, and short lines under them:

- SLIDES (every slide in order: "Slide N:" and what it says, every claim and every number exactly as written)
- PRODUCT (what it is and who it is for)
- CUSTOMERS AND PARTNERS (every one named)
- TRACTION (every figure, with its slide)
- TEAM (each person and their background as written)
- MARKET (as the deck describes it, with its numbers)
- COMPETITORS (each one named and what the deck says about it)
- THE ASK (amount, terms, use of funds)
- UNUSUAL (anything else that stands out)

Describe charts and pictures in words. Write only what the deck shows; do not judge, shorten, or leave anything out to save space. (Adding "and any valuation the deck states" to THE ASK is approved, not yet in code: the valuation comparison in [02_research.md](02_research.md), section 7, is not built.)

## 7. The sector call

A separate reading, with the same PDF and note, asks: "Which narrow sectors is this startup in?" It may pick only from the fixed list of 45 narrow sectors (the names in `launch/functions/api/_ready/sectors.js`, which must match `v2_startup_sectors.industry_name`).

Rules for that call: pick the 1 to 5 sectors that truly apply, the most central first. Fewer is better than padding; most startups have 1 to 3. For each, write one line saying why, tied to something the deck shows. The founder's note comes first. If no sector fits well, return the closest one and set `closest` to true. Never invent a sector name.

Unknown names are dropped, duplicates removed, at most 5 kept, in order. "Other" is kept only when it is the only valid pick. If nothing valid is left, the sectors from the main reading are used.

## 8. Stage as investors will read it (current code, after the reading)

Fixed rules compare the claimed stage with the traction written above. Unknown facts (null) never trigger a rule, except as "not shown" where a rule says so.

- No product, no users, no revenue, and no one working on it full time: investors will read it as **Idea**. A VC is not the next step yet. Firms, if picked, are matched as Pre-seed.
- The deck claims Seed, but shows no revenue, no paying customers, and no users: investors will read it as **Pre-seed**.
- The deck claims Pre-seed, but monthly revenue is at least $40,000 or paying customers are at least 50: investors will read it as **Seed**.

Otherwise the claimed stage stands. The investor list is picked for the stage investors will read, not necessarily the stage the deck prints. For these three checks a round later than Seed is read as Seed; the report still shows the round's real name (see section 1).

## Special list

What can make a startup special in its field. These only ever add: a deck with none of them loses nothing. Proof must match "What counts". Copied from the "Secret sauce" tab of "Regretamin: what investors check" on 26 Nov 2026. The Advisor row was added on 6 Dec 2026 (PR 685): an advisor may appear on the report, labeled as an advisor, and never counts as a founder.

| Name | Question | What counts | What does not count | About the founders? |
|---|---|---|---|---|
| The secret | What is the super secret behind this startup's success? | One thing you can say in a sentence that explains why you win | "Hard work", "great team", "passion" | no |
| Unfair insight | What do you know that others do not, or do not believe? | A specific finding from your own work that rivals have not acted on | A trend everyone reads about | yes |
| Earned knowledge | What did you learn the hard way that a newcomer would need years to learn? | Years inside the industry, a failed first attempt, hundreds of customer calls | Reading reports | yes |
| Exclusive data | What data do you have that nobody else can get? | A signed exclusive source, or data that only your product produces | Public data anyone can download | no |
| Exclusive access | What door is open to you and closed to others? | A signed supply deal, licence, partnership or channel | A meeting that went well | no |
| Distribution | How do you reach buyers cheaper than anyone else? | A channel you own or control, with numbers | "We will do content" | no |
| Audience | Who is already listening to you? | A newsletter, community or following made of your buyers | A large following of the wrong people | yes |
| Founder reputation | Do buyers or engineers already know the founders? | Known name in the field: talks, papers, open-source work, past company | A big title at a big company, unknown outside it | yes |
| Storytelling | Can a founder hold a room? | Video, talks or podcasts where the story lands | A polished deck with nobody who can present it | yes |
| Speed | Why are you faster than everyone else? | A record of shipping weekly; live while rivals announce | "We move fast" | no |
| Technology | What can you build that others cannot? | A working result that others have tried and failed to match | A common tool, used well | no |
| Timing | What did you see first? | You started before the change everyone now sees, and can show the date | Starting the month it made the news | no |
| Virality | Why does it spread without you pushing? | Each use shows the product to someone new, and you measured it | A share button | no |
| Network effect | Why is it better with every user? | A number that improves as users join | "We are a platform" | no |
| Community | Who would be upset if you shut down? | Users who answer each other and bring friends | A quiet chat group | no |
| Customer love | Do customers sell it for you? | Unprompted referrals, public praise, customers who invest | Polite testimonials you asked for | no |
| Cost edge | Why can you do it for less? | A real structural reason: team location, own supply, own technology | Paying yourselves nothing | no |
| Rule or licence | Is there a rule that helps you and blocks others? | A licence, approval or certification you hold and others must wait for | An application that is filed | no |
| Lock-in | Why is it hard to leave you? | Customers' data, workflow or integrations sit inside the product | An annual contract | no |
| Talent magnet | Who joins you that would not join others? | Named people who left strong jobs to join | A long list of advisers | yes |
| Backers | Who already believes in you? | A respected founder or operator in your field who put in their own money | A famous name on an adviser slide | no |
| University | Did a founder study or do research somewhere that keeps producing funded founders in this field? | A degree or research at a university known for this field, named on the team slide | A short course, an online certificate, or a famous name with an unrelated degree | yes |
| Past employer | Did a founder work somewhere that taught exactly this? | Years in a senior or technical role at a company known in this field | An internship, or a famous logo with an unrelated job | yes |
| Earlier company | Has a founder built a company before, and what happened to it? | A named company with its outcome: sold, raised money, or still running with customers | A project that never had users | yes |
| Advisor | Is a well-known advisor involved? | A named advisor, clearly labeled as an advisor (for example "Advisor: Michael Seibel, YC") | An advisor's own exit, school or job treated as a founder's achievement | no |

## Checklist

Copied from the sheet "Regretamin: what investors check (pre-seed and seed)" (rows 2 to 217) on 26 Nov 2026. The founder never sees this list; the report shows only the flags it raises. "Investor fit" rows are not judged from the deck.

| # | Area | Question | Stage | Red | Yellow | How to fix |
|---|---|---|---|---|---|---|
| 1 | Deck itself | How long is the deck? | Pre-seed | More than 12 slides | 11 or 12 slides | One idea per slide. Move the rest to an appendix link. |
| 2 | Deck itself | How long is the deck? | Seed | More than 20 slides | 16 to 20 slides | Move detail to an appendix or a data room. |
| 3 | Deck itself | Can I tell what you do from the first slide? | Both | No one-line description | A line, but made of buzzwords | Write "We do X for Y" on the cover. |
| 4 | Deck itself | Is there one clear ask? | Both | No amount and no round named | An amount with no use for it | Add one ask slide at the end. |
| 5 | Deck itself | Does the story run in order? | Both | Slides jump around; the solution comes before any problem | Everything is there, in an odd order | Reorder. Nothing new needs writing. |
| 6 | Deck itself | Can I read each slide in ten seconds? | Both | Walls of text, tiny fonts | A few heavy slides | Cut each slide to a headline and one proof. |
| 7 | Deck itself | Do the numbers have a date and a source? | Both | Numbers with no date and no source | Some are sourced | Add "as of" and the source under each number. |
| 8 | Deck itself | Do the numbers agree across slides? | Both | Different figures for the same thing | Small rounding gaps | Pick one figure and use it throughout. |
| 9 | Deck itself | Is the deck current? | Both | Dated last year, or shows an old round | A few stale slides | Update the date, the numbers and the ask. |
| 10 | Deck itself | Does the design get in the way? | Both | Unreadable or broken layout | Plain | Use a simple template. Design is not judged, readability is. |
| 11 | Deck itself | Are there careless mistakes? | Both | Many typos, or another firm's name left in | One or two typos | Proofread once, out loud. |
| 12 | Deck itself | Can I reach you and open your links? | Both | No email, or dead links | Email only | Add contact details and test every link. |
| 13 | Deck itself | Is the file easy to open? | Both | Huge file, or a login is needed to view it | Large PDF | Export a small PDF. |
| 14 | Deck itself | Are there claims you cannot back up? | Both | "No competitors", "guaranteed", made-up numbers | Bold claims with thin proof | Delete the claim or add the proof. |
| 15 | Deck itself | Are customer logos used honestly? | Both | Logos of companies that only took a call | Pilots shown as customers | Label every logo. |
| 16 | Company basics | Is the company incorporated? | Both | No entity and no plan for one | Not formed yet, with a date and a plan | Say what entity, where, and when. |
| 17 | Company basics | Who owns the code and the IP? | Both | Built at a former employer or by contractors with nothing signed | Assignments in progress | Get assignments signed before the round. |
| 18 | Company basics | Do founders have vesting? | Both | No vesting at all | Vesting on unusual terms | Agree standard vesting now; investors will ask for it anyway. |
| 19 | Company basics | How is equity split between founders? | Both | One founder holds almost everything, or someone who left holds a big share | Uneven split with a reason | Explain the split in one line, or fix it. |
| 20 | Company basics | Any conflict with a past employer? | Both | Non-compete in force, or still employed by a rival | Left recently, cleanly | Get a written release or legal advice. |
| 21 | Company basics | Any legal disputes? | Both | Open lawsuit or co-founder dispute, not mentioned | Past issue, settled and disclosed | Disclose it yourself before they find it. |
| 22 | Company basics | Does the business need a licence? | Both | Needs a licence and has no plan to get one | Licence in progress | Show the path, the cost and the date. |
| 23 | Company basics | Is everyone full-time? | Both | Founders part-time with no date to switch | One full-time, the others by a set date | Give the date each founder goes full-time. |
| 24 | Company basics | Does the CEO run anything else? | Both | CEO runs another company | Advisory roles only | Say what you stopped doing to do this. |
| 25 | Company basics | How is customer data handled? | Both | Sensitive data with no policy at all | Basic policy in place | Write the basics down; name the standard you are working toward. |
| 26 | Company basics | Is the name yours to use? | Both | Name clashes with a known brand | Awkward domain | Check the trademark now; renaming later costs more. |
| 27 | Location and US presence | Is the company registered in the US? (when raising from US investors) | Both | No US entity and no plan | Entity elsewhere, move to the US planned and costed | State the plan and the timing of the move. |
| 28 | Location and US presence | Do the founders live in the US? (when raising from US investors) | Both | No founder in the US and no plan | One founder in the US, or moving by a set date | Say who is where and the move date. Or build the list from firms that back founders based where you are. |
| 29 | Location and US presence | If you moved to the US: how long have you lived here? | Both | Just arrived, no network, status unclear | One to two years, status sorted | Lead with the network you do have: customers, advisors, backers. |
| 30 | Location and US presence | Is there a co-founder in the US? | Both | No one on the ground | US advisor or first US hire | Name the person who is in the market and what they do there. |
| 31 | Location and US presence | Can the founders legally work for the company? | Both | A founder cannot work for the company where it operates | Visa in process | Give the visa type and the timeline. |
| 32 | Location and US presence | Where are the customers and where is the team? | Both | Selling to a market with no one in its time zone | Regular travel to the market | Put one seller in the market, even part-time. |
| 33 | Location and US presence | Is the team's location clear? | Both | Location hidden or vague | Spread out, explained | State it plainly. A cheaper team is a strength if you say so. |
| 34 | Location and US presence | Is any part tied to a sanctioned country? | Both | Entity, team or money linked to one, not addressed | Past links, restructured and documented | Restructure with a lawyer and document it before you pitch. |
| 35 | Location and US presence | Are you pitching firms that back founders like you? | Both | Only firms that have never invested outside their home market | A mixed list | Use our list of firms that funded founders from your country and background. |
| 36 | Founders and team | Why are you the people to build this? | Both | No link between the founders and the problem | Related experience | Tell the one story that links you to the problem. |
| 37 | Founders and team | Is there one founder or several? | Both | Solo, with a missing skill and no plan to cover it | Solo, with strong early hires | Name the missing skill and who will cover it. |
| 38 | Founders and team | Who is responsible for the technical part? | Both | Technical product, no technical founder, build outsourced | Technical lead is an early employee with equity | Give the builder real equity and a title. Show what they shipped. |
| 39 | Founders and team | Who sells? | Both | No one on the team has ever sold anything | A founder is learning and has closed the first deals | Close three deals yourself before you pitch. |
| 40 | Founders and team | How long have you worked together? | Both | Met last month | Did one project together | Show something you finished together. |
| 41 | Founders and team | What have you shipped before? | Both | No one on the team has shipped anything | Side projects | Link to the thing you built. |
| 42 | Founders and team | What is missing in the team? | Both | Gaps not mentioned | Gaps named | Name the gap before they do. |
| 43 | Founders and team | Do you know this industry from inside? | Both | Outsiders with no access to customers | Learning fast, with advisors from the field | Add an insider as advisor or first hire. |
| 44 | Founders and team | What did you ship in the last 90 days? | Both | Nothing changed since the last deck | Slow but steady | Add a short "last 90 days" list. |
| 45 | Founders and team | Are the advisors real? | Both | Famous names with no real involvement | Relevant advisors, light involvement | Keep only advisors who would take an investor's call. |
| 46 | Founders and team | Who are the first hires? | Seed | No idea who to hire | Roles defined | List the first three roles and why. |
| 47 | Founders and team | Who decides? | Both | Co-CEOs, or unclear who has the final word | CEO named, roles overlap | Pick one CEO. |
| 48 | Founders and team | Is there a past failure you left out? | Both | A closed company or dispute that a search finds and the deck hides | Mentioned briefly | Say it yourself in one line. |
| 49 | Founders and team | Who will vouch for you? | Both | No one | A few references | Line up three references before you send. |
| 50 | Founders and team | Do your public profiles match the deck? | Both | Titles and dates do not match | Small gaps | Fix the profiles before you send. |
| 51 | Founders and team | What does the team slide show? | Both | Stock bios, or twelve faces including interns | Long bios | Cut to founders and one proof line each. |
| 52 | Founders and team | How do you handle a hard question? | Both | Defensive, or avoids it | Answers some | Write your five hardest questions and answer them in the text. |
| 53 | Founders and team | Why this, for you, now? | Both | "It is a big opportunity" | A personal reason, loosely linked | One honest sentence beats a mission statement. |
| 54 | Founders and team | Could you recruit great people? | Seed | No one has joined, even unpaid | A few early helpers | Name who joined and what they left. |
| 55 | Problem | Who exactly has this problem? | Both | "Everyone" | A broad group | Describe one real person who has it. |
| 56 | Problem | How much does it hurt? | Both | Nice to have | Painful for some | Show what they spend today to get around it. |
| 57 | Problem | How do they solve it today? | Both | "Nothing exists" | Spreadsheets or manual work, named | Name the workaround and its price. |
| 58 | Problem | How many people did you talk to? | Pre-seed | None | Fewer than 20 | Do 20 conversations before you pitch. |
| 59 | Problem | How many people did you talk to? | Seed | A handful | Dozens | Summarise what you heard in three lines. |
| 60 | Problem | What is the evidence? | Both | Your opinion | A survey | Run one test where people must act, not answer. |
| 61 | Problem | How often does it happen? | Both | Once in a few years | Monthly | Find the group for whom it is frequent. |
| 62 | Problem | Who pays and who uses? | Both | Not known | Known, different people, no plan | Name both and how you reach each. |
| 63 | Problem | Is the problem growing? | Both | Shrinking | Flat | Give the reason and one number. |
| 64 | Problem | Do strangers have it, or only you? | Both | Only the founder has it | A few friends too | Quote a stranger. |
| 65 | Solution and product | What is it, in one sentence? | Both | Cannot be said in one sentence | A long sentence | Use the sentence your best customer uses. |
| 66 | Solution and product | Does it exist? | Pre-seed | Nothing built and no one who can build it | Prototype or clickable demo | Build the smallest version that one user can use. |
| 67 | Solution and product | Does it exist? | Seed | No live product | Live, with few users | Show usage, not features. |
| 68 | Solution and product | Can I see it? | Both | No demo and no screenshots | Screenshots | Record a two-minute screen video. |
| 69 | Solution and product | How much better is it? | Both | Slightly better | Two or three times better at one thing | Pick the one thing and prove it with a number. |
| 70 | Solution and product | Why can the big player not add this as a feature? | Both | They can, next quarter | It would take them a year | Explain what they would have to give up. |
| 71 | Solution and product | Is the scope tight? | Both | It does ten things | It does three | Cut to the one thing people use. |
| 72 | Solution and product | What is next? | Both | No roadmap, or a five-year fantasy | A list of features | Tie each milestone to money and a date. |
| 73 | Solution and product | Does the product do the work, or do the founders? | Seed | All done by hand behind the scenes | Partly automated | Say what is manual today and when it stops. |
| 74 | Solution and product | What do users say and do? | Both | No feedback | Kind words | Show one usage number and one quote. |
| 75 | Solution and product | How fast does a new user get value? | Both | Weeks | Days | Cut steps until the first win is fast. |
| 76 | Solution and product | Does everything sit on someone else's platform? | Both | One platform can switch the business off | Dependent, with a fallback | Name the fallback. |
| 77 | Solution and product | If it is built on an AI model: what is yours? | Both | A thin layer over someone else's model and nothing more | A workflow plus some data of your own | Say what stays yours when the model gets better. |
| 78 | Solution and product | Does the site and sign-up work? | Both | Dead link | Landing page only | Fix the link before you send the deck. |
| 79 | Technology | What is hard about it? | Both | Nothing; a weekend copy | Some real engineering | Explain the hard part in two lines. |
| 80 | Technology | Who built it? | Both | An agency | A mix | Bring the build in-house, or give the builder equity. |
| 81 | Technology | Are the patent claims real? | Both | "Patented" with nothing filed | Provisional filed | Say exactly what is filed and where. |
| 82 | Technology | Do you have data others do not? | Both | No | Some | Explain how each customer adds to it. |
| 83 | Technology | How do you get access to what you depend on? | Both | No access; a partnership you hope for | Letter of intent or pilot access | Get it in writing, even for a pilot. |
| 84 | Technology | Is security in order? | Seed | Nothing, while holding sensitive data | Basics in place | List what is in place and what is next. |
| 85 | Technology | What happens to cost as you grow? | Both | Cost per user grows faster than revenue | Known, with a plan | Show cost per customer now and at ten times the size. |
| 86 | Technology | What could fail technically? | Both | "No risks" | Risks named | Name the biggest one and the test. |
| 87 | Technology | What do model and compute costs come to? | Both | Unknown | Estimated | Measure one month and state it. |
| 88 | Technology | Is any code under a licence that blocks selling? | Seed | Yes, and not dealt with | Under review | Replace it or get the right licence. |
| 89 | Market | How big is the market? | Both | No number, or "1% of a huge market" | A top-down number from a report | Count the buyers you can reach and multiply by your price. |
| 90 | Market | Do the market layers make sense? | Both | Total market is a whole industry | Narrowed to your segment | Show how each number is built. |
| 91 | Market | Is it big enough for a fund? | Both | Too small to matter even if you win it all | Big only if a second product works | Show the next market and why you get there. |
| 92 | Market | Is the market growing? | Both | Shrinking | Flat | Add growth rate and source. |
| 93 | Market | Where do you start? | Both | No starting niche | A broad start | Pick the smallest group that badly needs it. |
| 94 | Market | Where do you go after that? | Seed | Nowhere | A vague idea | Name the next two groups. |
| 95 | Market | Is there a budget for this? | Both | No one has a budget for it | Money borrowed from another budget | Say whose budget and what it pays for today. |
| 96 | Market | Which country first? | Both | "Global" from day one | Two countries | Pick one and explain. |
| 97 | Market | Are the sources recent? | Both | No source | One old report | Replace anything older than two years. |
| 98 | Market | Does the market slide match the product? | Both | Market slide is about a different industry | Loosely linked | Size the market for what you sell today. |
| 99 | Market | Has anyone made money here? | Both | No one, and no explanation | A few | Name two and what they were worth. |
| 100 | Why now | Why now? | Both | No answer; it could have been built ten years ago | A general trend ("AI is big") | Name the change and its date. |
| 101 | Why now | Why are you faster than the trend? | Both | Following a trend everyone sees, at the same time as everyone | Months ahead | Show the date you started and what you have that latecomers do not. |
| 102 | Why now | Is it too early? | Both | Needs a habit that does not exist yet | Early users exist | Show the buyers who asked. |
| 103 | Why now | Is it too late? | Both | Leaders already hold the market | Crowded, but shifting | Explain what the leaders cannot follow. |
| 104 | Why now | Does it work without the hype? | Both | Only while the hype lasts | Partly | Show the customer who would buy it in a quiet year. |
| 105 | Why now | Could a new rule stop it? | Both | A coming law could end it, not mentioned | Risk named | Name the rule and your plan. |
| 106 | Why now | What if a tech giant ships this? | Both | No answer | Some answer | Prepare the two-line answer. |
| 107 | Competition | Who are your competitors? | Both | "We have no competitors" | Two or three named, obvious ones missing | List everything the buyer would compare you to, spreadsheets included. |
| 108 | Competition | What do you have that they do not? | Both | Nothing specific; "better design" | One feature | Ask a customer why they chose you and use their words. |
| 109 | Competition | What do they have that you do not? | Both | Not mentioned | Mentioned | Say where you lose today. |
| 110 | Competition | What have competitors done so far? | Both | Unaware of a funded rival | Knows the names, not the numbers | We add who funded them, how much and when. |
| 111 | Competition | Who invested in your competitors? | Both | Pitching a firm that already backed your rival | Not known | We mark the firms that hold a rival. |
| 112 | Competition | Is the comparison slide honest? | Both | A grid where you tick every box | A chart with you in the top right corner | Compare on three things buyers named. |
| 113 | Competition | Why did earlier attempts fail? | Both | Unaware that others tried and died | Aware | Name one that failed and why you will not. |
| 114 | Competition | Why would a customer switch? | Both | No reason to leave the current tool | Some reason | Show one customer who switched and why. |
| 115 | Competition | How does your price compare? | Both | Not known | Known | Put their prices next to yours. |
| 116 | Competition | What protects you over time? | Seed | Nothing | An early edge | Say what gets stronger with each customer. |
| 117 | Competition | Have you won deals against them? | Seed | Never met them in a deal | Lost and learned | Describe one deal you won and one you lost. |
| 118 | Competition | Is the field too crowded? | Both | Many funded copies and nothing different | Crowded, with an angle | We show how many funded companies are in your space. |
| 119 | Traction | What proof do you have? | Pre-seed | Nothing: no users, no waitlist, no conversations | Waitlist, pilots, letters of intent | Get one proof where someone gave time or money. |
| 120 | Traction | Is there revenue? | Seed | No revenue and no usage | Early revenue, uneven | Show monthly revenue for every month, good and bad. |
| 121 | Traction | How fast are you growing? | Seed | Flat or falling, hidden | Uneven | Show the real monthly chart and explain the dips. |
| 122 | Traction | Do users stay? | Seed | No retention data, or most leave in a month | Early groups look fine | Show one cohort chart. |
| 123 | Traction | How active are users? | Both | Sign-ups counted as users | Monthly actives | Count only people who used it this week. |
| 124 | Traction | Are the charts honest? | Both | A cumulative chart hiding a flat line; no axis | Mixed | Replace cumulative charts with monthly ones. |
| 125 | Traction | Which numbers do you lead with? | Both | Downloads, page views, impressions | Sign-ups | Lead with the number closest to money. |
| 126 | Traction | Has anyone paid? | Both | All free; never asked anyone to pay | A few paid | Ask your five best users to pay this week. |
| 127 | Traction | Are the pilots real? | Both | Free pilots with no end date | Paid pilots | Add an end date and a price to every pilot. |
| 128 | Traction | Are the letters of intent real? | Pre-seed | "Interest", nothing signed | Signed, not binding | Get a signature and a number. |
| 129 | Traction | Does one customer carry the revenue? | Seed | One customer is most of the revenue | Top three are half | Say it and show the pipeline that fixes it. |
| 130 | Traction | What is in the pipeline? | Seed | Nothing | A list of names | Show the pipeline by stage. |
| 131 | Traction | Why do customers leave? | Seed | Not known | Guessed | Call five who left. |
| 132 | Traction | How long does a sale take? | Seed | Not known | Estimated | Measure the last five deals. |
| 133 | Traction | Are the customers strangers? | Both | All friends or a former employer | A mix | Win one customer who has never met you. |
| 134 | Traction | How good is the waitlist? | Pre-seed | Bought, or built with a giveaway | Organic, not qualified | Convert ten of them and report the rate. |
| 135 | Traction | Did you do what you said last time? | Seed | Missed every goal from the last round | Hit some | Show the old goals next to the results. |
| 136 | Traction | Who will speak for the product? | Both | No one, or unnamed quotes | Named quotes | Ask two customers if they will take a call. |
| 137 | Traction | What kind of revenue is it? | Seed | One-off service work called recurring | A mix, labelled | Split product and service revenue on the slide. |
| 138 | Go-to-market | How do you get customers? | Both | "Marketing", or "it will go viral" | A list of channels, untested | Test one channel properly before listing five. |
| 139 | Go-to-market | Who are the first 100 customers? | Both | No idea | A plan | Write the list of names. |
| 140 | Go-to-market | What does a customer cost to win? | Seed | Not known | Estimated | Measure it on one channel for one month. |
| 141 | Go-to-market | How soon does a customer pay back that cost? | Seed | Never | More than 18 months | Raise the price or drop the channel. |
| 142 | Go-to-market | Does the way you sell fit the price? | Both | A sales team for a ten-dollar product | A mismatch being fixed | Match the price to the selling effort. |
| 143 | Go-to-market | Do the founders sell? | Both | Founders avoid selling | Learning | Founders close the first ten. |
| 144 | Go-to-market | Does the plan hang on a partnership? | Both | Yes, and it is not signed | In talks | Show a plan that works without it. |
| 145 | Go-to-market | Can the sale be repeated? | Seed | Every deal is different | A pattern is appearing | Write down the steps of the last three deals. |
| 146 | Go-to-market | Is the price tested? | Both | No price | A price nobody has tested | Quote a higher price to the next three buyers. |
| 147 | Go-to-market | Do customers spend more over time? | Seed | No | Some | Show one account that grew. |
| 148 | Go-to-market | Is marketing spend tracked? | Seed | Large spend, no tracking | Tracked | Track one channel end to end. |
| 149 | Go-to-market | Is there a launch plan? | Pre-seed | None | A date | Set the date and the first 50 people to tell. |
| 150 | Go-to-market | Where does growth come from? | Seed | All from paid ads at a loss | A mix | Show the split by source. |
| 151 | Virality and audience | What is your virality? | Both | "It will go viral" with no mechanism | Sharing is possible but not built in | Build one reason to share into the product itself. |
| 152 | Virality and audience | How many new users does each user bring? | Seed | Not known | Some word of mouth | Ask every new user how they found you. |
| 153 | Virality and audience | Do you have access to an audience? | Both | No audience, no channel, no list | A small list or community | Start the list now; report its size and growth. |
| 154 | Virality and audience | Do the founders have a public presence? | Both | Nothing public to check | Present, quiet | Post about the problem, not the product, once a week. |
| 155 | Virality and audience | Can the founder tell the story out loud? | Both | Cannot explain it in a minute without slides | Fine with slides | Add a 60-second video link. |
| 156 | Virality and audience | Is there a community? | Seed | None | A small one | Give users one place to talk. |
| 157 | Virality and audience | Is the press real? | Both | Paid placements shown as press | A few mentions | Remove anything paid for. |
| 158 | Virality and audience | Is the network effect real? | Both | Claimed, not real | Real in one small place | Show one number that improves as users join. |
| 159 | Business model | How do you make money? | Both | No model | Several ideas | Pick one and say why. |
| 160 | Business model | How was the price set? | Both | Picked at random | Copied from rivals | Show what the buyer saves or earns. |
| 161 | Business model | What is the margin? | Seed | Negative or not known | Low, with a plan | Show margin now and after scale. |
| 162 | Business model | Do you make money on one customer? | Seed | Lose money on every sale with no way out | Negative now, path shown | Show the numbers for one customer. |
| 163 | Business model | Is customer lifetime value real? | Seed | Invented from two months of data | An estimate, labelled as one | Label estimates as estimates. |
| 164 | Business model | Does revenue repeat? | Both | One-off | Repeat purchases | Find the part that repeats. |
| 165 | Business model | When does cash come in? | Seed | You pay suppliers months before customers pay you | Manageable | Ask for annual payment upfront. |
| 166 | Business model | How much is service work? | Seed | Mostly consulting | Some | Show the share falling over time. |
| 167 | Business model | Marketplace: are both sides there? | Both | One side is missing | Uneven | Win one small niche on both sides first. |
| 168 | Business model | Hardware: can it be made? | Both | No manufacturing plan | Prototype | Get one supplier quote in writing. |
| 169 | Business model | Is there a financial model? | Seed | None | Simple | One sheet, 18 to 24 months, assumptions listed. |
| 170 | The round | How much are you raising? | Both | No number, or a wide range | A number with no logic | Work back from what you must prove next. |
| 171 | The round | What does the money buy? | Both | "Growth"; a pie chart | Categories | Replace the pie chart with three milestones. |
| 172 | The round | How long does it last? | Both | Under 12 months | 12 to 18 months | Raise more or spend less. |
| 173 | The round | What gets you to the next round? | Both | Not thought about | Vague | State the numbers you will show at the next raise. |
| 174 | The round | Is the valuation in range? | Both | Far above what the stage and traction support | High, open to talk | Leave it off the deck if unsure. |
| 175 | The round | Are the terms standard? | Both | Unusual structure or custom terms | Slightly unusual | Use the standard documents. |
| 176 | The round | Does the size fit the stage? | Both | A Series A sum called pre-seed | A bit high | Rename the round or resize it. |
| 177 | The round | How much is committed? | Both | Nothing, after many months of raising | Soft interest | Close one small cheque first. |
| 178 | The round | Is there a timeline? | Both | "Always open" | No date | Set a date and say it. |
| 179 | The round | What do you spend each month now? | Both | High spend, no revenue | Moderate | Cut before you raise, not after. |
| 180 | The round | How much cash is left? | Both | Under three months | Three to six months | Start earlier next time; say the real number. |
| 181 | The round | What did the last money achieve? | Seed | Raised before, little to show | Some progress | Show last raise, what it bought, what it proved. |
| 182 | The round | Are the projections believable? | Both | Zero to a hundred million in three years | Optimistic, with assumptions | Forecast only what you can explain. |
| 183 | The round | Does the ask fit this firm's cheque? | Both | Asking a small fund for a large cheque, or the reverse | At the edge of their range | We show each firm's usual cheque and stage. |
| 184 | The round | Do you promise an exit? | Both | Promises a buyer or a return multiple | A generic exits slide | Delete the slide. |
| 185 | Cap table and investors | Do you already have investors? | Both | Hidden or unclear | Angels, friends and family | List them plainly, with amounts. |
| 186 | Cap table and investors | Will current investors put in more? | Seed | No, with no reason given | Some will | Ask them first and say what they answered. |
| 187 | Cap table and investors | How much do the founders own? | Both | Founders already hold a minority | Heavily diluted for the stage | Say it openly; some firms will ask to fix it as part of the round. |
| 188 | Cap table and investors | Is there dead equity? | Both | A departed founder, adviser, accelerator or university holds a big share | A small share, being cleaned up | Buy it back or agree a cut before the round. |
| 189 | Cap table and investors | Is the cap table tidy? | Both | Dozens of small cheques and notes on different terms | Several notes | Roll small holders into one vehicle. |
| 190 | Cap table and investors | Is there an option pool? | Seed | None | Small | Agree the pool before the term sheet. |
| 191 | Cap table and investors | Did earlier investors get unusual rights? | Both | Veto, board control or extra payout rights given to an early investor | Side letters | Renegotiate before new investors find it. |
| 192 | Cap table and investors | Any debt? | Both | Loans from founders, unpaid taxes | Small, disclosed | Disclose and show the plan to clear it. |
| 193 | Cap table and investors | Do you know your dilution from notes already signed? | Both | Not known | Known roughly | Model it; investors will. |
| 194 | Cap table and investors | Could a university or employer claim a share? | Both | Possibly, and not dealt with | Being settled | Get the release in writing. |
| 195 | Cap table and investors | Do grants or programmes come with strings? | Both | A grant stops the company from moving or selling | Known, limited | Read the terms and state them. |
| 196 | Cap table and investors | Is this round below the last one? | Seed | Lower valuation, not explained | Flat, explained | Explain it before they ask. |
| 197 | Risks and honesty | What are the main risks? | Both | "No risks" | Named | Name three and what you do about each. |
| 198 | Risks and honesty | Will a search show something the deck hides? | Both | Lawsuit, collapsed company or bad press, left out | Mentioned briefly | Search your own name and answer what comes up. |
| 199 | Risks and honesty | Can the numbers be checked? | Both | No dashboard, nothing to show | Screenshots | Have the proof ready before the call. |
| 200 | Risks and honesty | Are the labels exact? | Both | "Signed" means "in talks" | Optimistic labels | Use the words a lawyer would. |
| 201 | Risks and honesty | Do you ask for an NDA before sending the deck? | Both | Yes | Deck marked confidential | Drop it. Investors do not sign them. |
| 202 | Risks and honesty | Do you know what you do not know? | Both | An answer for everything | Some unknowns admitted | List two open questions and the tests. |
| 203 | Risks and honesty | Does it all depend on one person who is not a founder? | Both | Yes, and they are not tied in | They have vesting | Tie them in with equity and vesting. |
| 204 | Risks and honesty | Does the business rely on a grey area? | Both | Depends on breaking a platform's terms or an unclear law | Grey, with a legal opinion | Get the opinion in writing. |
| 205 | Risks and honesty | How are you approaching investors? | Both | The same email to 500 firms | Partly targeted | We build the short list with the reason per firm. |
| 206 | Investor fit | Does this firm invest at your stage? | Both | Never | Sometimes | Skip it; we show firms that do. |
| 207 | Investor fit | Does it invest in your sector? | Both | Never | Sometimes | Skip it; we show firms that do. |
| 208 | Investor fit | Has it backed founders based where you are? | Both | Never | Once or twice | Start with firms that already have. |
| 209 | Investor fit | Is the firm investing right now? | Both | No new deals in a year | Slow | Start with firms that have fresh money. |
| 210 | Investor fit | Does it lead rounds? | Both | You need a lead and it never leads | Sometimes | Find the lead first, then the followers. |
| 211 | Investor fit | Has it backed a competitor? | Both | Yes, a direct one | Something nearby | Do not send your deck to a firm that holds your rival. |
| 212 | Investor fit | Do top firms follow this firm's deals? | Both |  |  | Worth approaching first. |
| 213 | Investor fit | Do you have a way in? | Both | Cold email only | A weak tie | We show which founders the firm backed. |
| 214 | Investor fit | Who should you approach first? | Both | Random order | Biggest names first | We put the list in order. |
| 215 | The round | Is your ask in line with what startups like yours raised? | Both | Far above the usual range for your stage, sector and country, with nothing extra to show | At the top of the range | Lower the ask, or show the proof that earns the top of the range. |
| 216 | The round | What did the founders who raised this much have that you do not? | Both | Asking for a top-of-range round with none of what those founders had (university, past employer, earlier startup) and no proof in its place | One of those things, or early proof | Ask for the smaller round, or lead with what replaces the background: revenue, users, your secret sauce. |
| 217 | Traction | Is the proof you show recent and from a source investors trust? | Both | The main proof is more than four years old, or comes from a source an investor would not trust | Some of the proof is more than four years old, or its source is weak | Replace it with proof from the last three years from a source investors trust: a named customer, a signed contract, a bank or payment record, an audited number, a respected publication. Technology is the exception to the age rule: a patent, research or a working system keeps its weight. |

