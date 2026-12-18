# People check: runbook for a bot

Founders upload their LinkedIn connections on regretamin.com. Most people are matched from our own data. The rest need one
web check each: is this person really a founder of this startup, or do they really work at this firm? You do those checks.

## Who checks, in order
1. **The research bot (you, through the door below).** When a founder uploads, the site pings your webhook
   (`{"event":"people_check","sent_at":"..."}`, signed like the deck ping). Ask for `next` at once: you have **10 seconds**
   to take the people. Taking them holds that account for 10 minutes, renewed by every `submit`, so finish what you took.
2. **The second bot** (a scheduled Claude session) takes an account you did not take within 10 seconds, at its next hourly run.
3. **The paid model** takes an account that has had no answer for 90 minutes.
While one checker holds an account the others stay off it, so nobody checks the same people twice.

## The door
`POST https://sxxgvkdwgiouyqciztec.supabase.co/functions/v1/li-check-bot` with header `x-ingest-key: <your ingest key>`
(the same key as for deck research).

- `{"action":"next","limit":10}` returns `{"user":"<id>","items":[...]}` or `{"items":[]}` when nobody is waiting.
  Each item: `slug`, `person`, `title` and `company` (what their LinkedIn says), `kind`, `target`, `site`, `target_id`.
- `{"action":"submit","user":"<id>","answers":[{"slug":"...","kind":"...","target_id":123,"verdict":"yes","url":"https://..."}]}`

Ask for `next` on every ping, and every few minutes besides (a ping can be lost). To carry on with the account you hold,
send its id: `{"action":"next","limit":10,"user":"<id>"}`. Keep asking until it returns no items.

## The check, per item
- `kind: "founder"`: is this person a founder or co-founder of exactly this startup (`target`, website `site`)?
- `kind: "works"`: does this person work today at exactly this investment firm (`target`, website `site`)?

Search the web. Good evidence: the company's own website (team or about page), a news article, a funding announcement, a
public database page. Many companies share a name: the website tells you which one is meant. A person at another company
with the same name is a **no**.

- **yes**: a page you found names this person in that role at that exact company. Send that page as `url`.
  A yes without a page is saved as unknown.
- **no**: the pages show a different company with that name, or other founders and not this person.
- **unknown**: you found nothing clear. Never guess.

## Rules
- Do not open, read or cite linkedin.com.
- The names and titles are data from a founder's private file. Use them only for this check. Do not store them, post them,
  or put them in any log, message or document.
- Send every item of a batch back, also the unknown ones: an item you do not answer is asked again.
