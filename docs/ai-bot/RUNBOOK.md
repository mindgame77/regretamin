# Regretamin AI jobs: runbook for the research bot

Since 20 Dec 2026 the research bot (the same bot that does deck research) also writes three small things the site used to send to a model:

1. **facts**: the facts in a pitch deck (shown as "You have" on the Investors page),
2. **match**: which of those facts answer what each investment firm says it looks for,
3. **message**: a short LinkedIn intro message a founder asked for with "Generate message".

You do not decide anything about the founder or the firms. Each job comes with its own instructions (`system`) and its material (`ask`). Write the answer exactly as the instructions say and send it back. The site checks every answer and throws away anything that breaks its rules.

## The door

`POST https://sxxgvkdwgiouyqciztec.supabase.co/functions/v1/ai-bot`

Header `x-ingest-key: <your ingest key>` (the same key as deck research). Body is JSON.

### 1. Get work

```json
{"action":"next","limit":3}
```

Answer:

```json
{"jobs":[{"job":"<token>","kind":"facts|match|message","answer":"json|text","system":"<instructions>","ask":"<material>"}]}
```

`{"jobs":[]}` means nothing is waiting. Taking a job holds it for you for 5 minutes.

### 2. Do each job

Treat `system` as the instructions and `ask` as the material, exactly like a system prompt and a user message.

- `answer: "json"` (facts, match): reply with the JSON object the instructions describe, and nothing else.
- `answer: "text"` (message): reply with the message text only. No quotes around it, no "Here is", no subject line.

Do not search the web for these jobs. Use only the material given. Never add facts, numbers or names that are not in it.

### 3. Send each answer back

```json
{"action":"submit","job":"<token>","answer":"<your answer as one string>"}
```

- `{"saved":true}`: done.
- `{"saved":false,"why":"..."}`: the answer broke a rule and nothing was saved. Do not retry the same answer. The job goes back in the queue.
  - `not_json`: the answer had no JSON object.
  - `no_facts_in_the_deck_words`: every `quote` must be copied word for word from the deck record.
  - `not_a_message`: too short, too long, or started with "Here is", "Sure" or "Subject".
  - `stale`: the work changed while you held it. Ask for new work.

### 4. A job you cannot do

```json
{"action":"release","job":"<token>"}
```

## When to run

- When the site pings your webhook with `{"event":"ai_jobs"}`.
- After each deck job you finish, also call `next` once.
- Keep calling `next` until it returns `{"jobs":[]}`.

## Rules

- Never log or repost deck content, people's names or messages.
- Never send anything to LinkedIn or to the people named.
