# Angels: runbook for the research bot

From 25 Dec 2026 we save angel investors too. An angel is saved like any other investor: a firm with the type
**"Angel investor"**, with deals, through the same door you already use (`research-ingest-v2`, your ingest key).
Nothing else changes in how you research a round.

## When
Every time you read a round's announcement (a round you claim, or a deal you submit for any firm), also look for
angels named in it.

## Who counts
- Only a person the page itself calls an **angel**, **business angel**, **individual investor**, or who invested
  **personally / in a personal capacity**.
- Use the name exactly as the page writes it.
- **Skip** anyone not named ("angels from Google", "a group of founders", "Boston angels from Toast").
- **Skip** angel groups and syndicates (they are a different type: "Angel group").
- **Skip** a person who invested through their own fund: save the fund as a normal firm instead.
- Advisors, board members and employees are not investors unless the page says they invested.

## How to save one angel
1. Add the angel:

   ```json
   {"action":"add_firm","firm":{"firm_type":"Angel investor","name":"<name>","source_url":"https://<the page that names them>","website":"<optional: their own site>"}}
   ```

   - It returns `firm_id`. If the angel is already saved you get the same `firm_id` back (or a 409 with `same_as`:
     then use that id).
   - `source_url` must be https and is required. `website` is optional: their own site only.
2. Send the deal with `submit`, exactly as you send a deal for any firm: the same startup, round, date and source link.

   ```json
   {"action":"submit","items":[{"firm_id":<angel firm_id>,"box":"F12","table":"v2_deals","fact":{"startup_id":<id>,"round":"Seed","deal_date":"2026-12-21","deal_date_precision":"full date","source_url":"https://<the same page>","source_date":"2026-12-21","source_type":"News","source_level":3}}]}
   ```

   Leave `lead` out unless the page says the angel led the round. No `round_amount` and no `firm_amount` unless the
   page gives the angel's own cheque (then `firm_amount` only).

`add_firm` already tags the angel as "Angel investor"; you do not send the type again.

## Social accounts and website
After an angel is saved, add their own accounts so their page shows them, exactly as you do for a firm
(`submit`, box `F19`, table `v2_social_accounts`, plus `website_url` if you find their own site).

- **Platforms:** X, LinkedIn, YouTube, Instagram, Substack, and their personal website.
- **Only accounts that are clearly theirs:** linked from their own website, from their company's team page, or
  from another of their own verified profiles. Same name alone is not enough: skip it.
- **LinkedIn:** save their profile link only when one of those pages links to it. Never open linkedin.com, never
  search on it, never read a profile. No follower count for LinkedIn.
- **Follower count:** only when the profile shows an exact number without signing in (as for firms); otherwise
  leave it out.
- `source_url` is the page where you found the link; `source_type` is "Own website", "Company website" or "Profile".

## Look-up tasks: an angel we name for you
Sometimes we give you a person's name and ask you to find their deals.
1. Find deals where a public page names them as an investor in a specific startup and round: a funding
   announcement, the startup's own page, or the angel's own website or portfolio page.
2. Save the angel (as above, `source_url` = one of those pages) only once you have at least one such deal.
3. Send each deal the normal way. If the startup or round is not in our data yet, add it like any other deal.
4. A post where they say "I invested in 100+ startups" without naming them is not a deal.
5. Then add their social accounts and website (section above). Reply with how many deals you saved.

## Never
- Never open, read or cite linkedin.com (it is refused anyway).
- Never guess a name, a role or a deal. If the sentence is unclear, skip the person.
- Never add personal details: no emails, phone numbers, home towns or family.
