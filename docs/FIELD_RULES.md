# Regretamin field rules (one sheet for every bot)

Last checked against the live database and the submit door: 2026-12-02 (quote rule 300 characters / 15 words / 7-word summary, Substack custom domains, and blank `account_url` for nothing_found added the same day).
New on 2026-12-03: a cheque is not a round (see `v2_deals` below). This sheet is the rules for the data. The rules for the founder's report (how every number and block on it is counted) are in the project doc `claude/report-rules.md`.
If this sheet and a chat note from Alex disagree, Alex's note wins. If this sheet and an older doc disagree, this sheet wins. For page display rules, see `docs/PAGE_DATA_GUIDE.md`. For how to claim a firm, get a key, and send a batch, see the researcher guide you were given.

## The 4 golden rules

1. **Read this sheet first,** and the full guide for the area you touch, before you write anything.
2. **Write only through the official door:** `research-ingest-v2` (which runs `v2_research_submit`). Never insert or update production tables with direct SQL. The database now also rejects bad values on its own, but that is a backstop, not permission.
3. **Never invent data.** No made-up names, numbers, dates, links, quotes, or labels. Every fact needs a real page you opened. Never cite a search snippet, Crunchbase, PitchBook, Tracxn, or example.com. If a value is not on an official list below, skip it. Do not create a new name.
4. **Check your work two ways:** (a) count the rows in the database (current, not archived); (b) check what the live site shows (`v2_firm_page` for the firm, or the directory filter). The two must match. If not, stop and fix before moving on.

## Sources on every item

| Field | Rule |
|---|---|
| `source_url` | A real page you opened. `https` page of the fact. |
| `source_level` | 1 = official filing, court, or regulator. 2 = the VC firm's own domain. 3 = outside public source (a portfolio company's own homepage is level 3, `News`). Never send 4. |
| `source_type` | Exactly one of: `SEC filing`, `Court record`, `Regulator`, `Firm website`, `News`, `Podcast/Video`, `Social post`, `Founder review`. "Firm website" means the VC firm's own domain only. |
| `source_date` | `YYYY-MM-DD`, the page's publication date (or the day you read it). Never in the future. Never copy it into `deal_date`, `announced_on`, or `closed_on`. |
| Do not send | `source_date_precision`, `source_date_is_found_date`. |

## Field by field

"DB lock" means the database itself rejects a bad value on a current, non-archived row. "Door" means the submit door rejects it. Both are active.

| Table | Field | Allowed values and limits | Source and notes | Lock |
|---|---|---|---|---|
| `v2_firms` | `legal_name`, `short_name`, `thesis_text` | Text. Never retitle or guess. | `legal_name` and `thesis_text` need a source. A changed value on an existing field is held: do not send it, put it on Alex's list. | DB + door |
| `v2_firms` | `website_url` | A real firm website. Never guess. Never a social, directory, or aggregator page. | Blank is fine. | DB (URL shape and banned sites) |
| `v2_firms` | `founded_year` | 1900–9999. A real founding year. "Since 2011" is not one. | Needs a source. | DB |
| `v2_firms` | `hq_street`, `hq_suite`, `hq_city`, `hq_state`, `hq_postal`, `hq_country` | `hq_country` = 2 capital letters (`US`, `GB`). US firms: `hq_state` = 2 capital letters, `hq_postal` = `12345` or `12345-6789`. Field names are exactly `hq_postal` (not `hq_postal_code`). | From the firm's own site first; else SEC ADV Item 1.F or Form D. Never invent a street. HQ needs country and a source. | DB |
| `v2_firms` | not for bots | `display_name`, `slug`, `firm_status`, founder feedback | Do not send. | Door |
| `v2_firm_industries` | `industry_text` | One of the 45 industries (list at the bottom). Exactly as spelled. One name per item. No `source_word`. | Only what the firm's own site says it invests in. Level 2. | DB trigger + door |
| `v2_firm_stages` | `stage` | One of the official stages (list at the bottom). "Early stage", "Late stage", "Angel", "Pre-Seed" (wrong case) are not valid. A range becomes one item per label. | Only stages the firm states. | DB trigger + door |
| `v2_firm_check_sizes` | `amount_text`, `min_usd`, `max_usd`, `min_amount`, `max_amount`, `currency` | `amount_text` = the exact words from the site. Amounts must be greater than 0. Minimum cannot be above maximum. `currency` = 3 capital letters. If an amount is sent, a currency is required. | Firm site only. | DB |
| `v2_investor_principles` (quotes) | `investor_name`, `investor_title`, `quote`, `summary`, `published_at`, `source_url` | `quote` is required: the exact words, **300 characters or fewer**, complete sentences, no trimming mid-sentence. **15 words or fewer:** leave `summary` empty. **More than 15 words:** `summary` is required, **7 words at most**, built from the quote only, never the same text as the quote. Never drop the quote. Credit the person speaking. `investor_title:"Firm"` only for unsigned copy. | Exact words from a page you opened. | DB (checked on every new or edited current row) + door |
| `v2_firm_contacts` | `contact_email`, `contact_phone`, `apply_link` | One item per firm. Real email shape. Never guess an email. Skip press, privacy, and compliance addresses, and a phone that does not match the HQ. Field names are exactly `contact_email`, `contact_phone`, `apply_link`. | Level 2, the firm's own site. | DB (email and link shape, level 2) |
| `v2_social_accounts` | `platform`, `account_url`, `follower_count`, `date_read`, `nothing_found` | `platform` = `X`, `LinkedIn`, `YouTube`, `Instagram`, or `Substack` (never `Twitter`, never `TikTok`, never Facebook). `account_url` must be an address on that platform (LinkedIn → linkedin.com, X → x.com or twitter.com, YouTube → youtube.com or youtu.be, Instagram → instagram.com). **Substack may be any `https` address**, so a custom domain like `newsletter.firm.com` is fine, but a firm's own homepage is not a Substack. A firm's own website is never a social account. `account_url` and `source_url` are the same final URL. `follower_count`: an exact whole number, or leave it out. Never a rounded "41.9K". **No account on a platform:** send `nothing_found:true` with the `platform` and **no `account_url`** (leave it blank, never the firm's website); `source_url` is the page you searched. A real account always needs both `platform` and `account_url`. | Only accounts the firm links itself. | DB (blank URL allowed only on nothing_found; domain check skipped for nothing_found) + door |
| `v2_startups` | `startup_name`, `website_url`, `st_city`, `st_country`, `st_status`, `st_status_year`, `st_founded_year` | `website_url` is required for a new startup and must be a real site (never a platform domain). `st_country` = 2 capital letters. `st_status` = exactly `Operating`, `Acquired`, `IPO`, or `Shut down` ("Active" = `Operating`). `startup_name` cannot be "TBD" or "Confidential". Rename only when a source states it. | Send every current company on the portfolio page. No founders field exists. | DB + door |
| `v2_startup_sectors` | `sector` (and `source_word`) | One of the 45 industries, at most 2 per startup. `source_word` = the exact phrase you mapped, 200 characters or fewer. Never infer a sector from the company name. | Plain "AI" and "Healthcare" are not valid. | Door + foreign key |
| `v2_deals` | `round`, `deal_date`, `deal_date_precision`, `round_amount`, `firm_amount`, `amount_currency`, `amount_approximate`, `lead` | `round` = one of the official stages (list at the bottom; "Series A" through "Series Z"). `deal_date_precision` = `full date`, `year+month`, or `year`. Dates: month only → `YYYY-MM-01` with `year+month`; year only → `YYYY-01-01` with `year`. No at-least-a-year? Leave it undated. Never invent a 1 January date. Amounts: whole USD numbers greater than 0, with `amount_currency` (3 capital letters) whenever an amount is set. `firm_amount` cannot exceed `round_amount`. **A cheque is not a round (Alex, 2026-12-03):** `round_amount` is the total of the whole round, from a source that states that total. If the source gives only what this firm put in, send it as `firm_amount` and leave `round_amount` out. Never copy a cheque into `round_amount`, add up known cheques, or guess. An accelerator, fellowship or programme cheque (the same $75K or $150K for every company) is not a Seed or Pre-seed round. A firm's investment with no known round total is still a deal (it counts in deal counts and shows on the firm's page); it is never shown as a round size, and no page that shows rounds, round sizes, medians or averages may use it. "Over $X" → send X with `amount_approximate:true`. `lead` = `"yes"` only when the source says led, co-led, or sole investor; otherwise leave it out (never `"no"`). | Real 2021–2026 financing rounds that name this firm. Skip prizes, PIPEs, SAFEs, notes, secondaries, buyouts, token launches, JV formations. A startup only on the portfolio page is sent as an undated deal with no round or amount. Do not hold a deal for fear of a duplicate. | DB + door |
| `v2_people` and `v2_person_firm_roles` | `person_name`, `title`, `kind`, `is_founder`, `joined_year`, `left_year`, `linkedin_url`, `x_url` | `kind` = `partner` or `officer` (never `founder`). Founders: `kind:"partner"`, `is_founder:true`, exact site title. A role is accepted only if `is_founder:true` or the title is a leader title (Founder, CEO, steward, Managing Partner). Years 1900–9999. `person_name`, not `full_name`. Only current investing team (no ops, finance, IR, comms, talent, platform, advisors, EIRs, or people who have left). Never retitle. | Level 1 or 2 (firm site or ADV). | DB + door |
| `v2_funds` | `fund_name`, `sec_file_number`, `amount_raised`, `amount_currency`, `closed_on`, `closed_on_precision`, `fund_status` | `sec_file_number` looks like `021-123456` (drop a `-01` suffix). `amount_raised` greater than 0, currency 3 capital letters. `fund_status` = `closed` or `not closed`. A "not closed" fund has no `closed_on`. A first-sale date is not a close date. Main funds only, 2021–2026, each with a date. Skip SPVs, parallel funds, feeders, co-invest. | SEC Form D first. A fund with no matching Form D goes in `firm_fund_announcements` (needs `name`, `amount_usd`, `display`, `announced_on`; no `amount_approximate`). | DB + door |
| `v2_firm_aum` | `aum_amount`, `aum_currency`, `aum_as_of_year`, `aum_source` | `aum_source` = exactly `Form ADV 5F`, `firm site`, or `news`. Item 5.F(2) of ADV first. Never send `amount_approximate`. "Over $1 billion" → send `1000000000`. | | Door |
| `v2_interviews` | `interview_url`, `interview_format`, `interview_date`, `channel`, `title`, `view_count` | `interview_format` = `podcast`, `video`, or `written`. `channel` = the show or publisher name, never "YouTube". `view_count` is 0 or more. A real interview with a current team member. | | DB + door |
| `v2_legal_items` | all | **Do not send.** A separate legal bot handles legal. | | Door |
| `v2_reviews` | all | **Do not send** founder reviews. | | Door |
| LPs, news, board seats, staff counts, accelerator or program companies | all | **Do not send.** Stored rows stay, nothing new is collected. | | Door |

## Lists

### The 45 industries (firm industries and startup sectors)

Use these exactly. Do not change capitalization.

AI models, AI agents, AI infrastructure, Fintech, Payments, Insurtech, Wealth, Health, Digital health, Medtech, Biotech, Climate & Energy, Consumer, Commerce, Travel, Sports, Media, Gaming, Education, Food, Agriculture, Enterprise software, Developer tools, Cloud & Data, Cybersecurity, HR Tech, Legal Tech, Marketing, Crypto, Hardware, Robotics, Semiconductors, Manufacturing, Materials, Mobility, Logistics, Real estate, Construction, Defense, Space, Deep tech, Govtech, Telecom, Wellness, Other.

Common wrong names and what to use: "AI" or "Artificial intelligence" → `AI models`; "Healthcare" → `Health`; "Life sciences" → `Biotech`; "Energy" or "Climate" → `Climate & Energy`; "SaaS" or "Software" → `Enterprise software`; "Technology" → skip (too vague).

### Official stages (firm stages and deal rounds)

Exact labels, capitalization matters:

`Pre-seed`, `Seed`, `Series A` through `Series Z`, `Growth`, `Bridge`, `Debt`, `Grant`, `IPO`, `Other`.

Map "Seed extension", "Seed+", "Seed II", "Series Seed", and "Late Seed" to `Seed`. Map "Series A2", "A-1", and a Series A extension to `Series A`. "Growth stage" → `Growth`. "Pre-Seed" → `Pre-seed`. Drop "Pre-Series A", combined labels like "Seed & Series A", and bucket words like "Early stage", "Late stage", "Early", "Angel". For deals only, send debt, grant, and IPO rounds with round `Debt`, `Grant`, or `IPO`.
