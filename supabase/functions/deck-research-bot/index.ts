// deck-research-bot: the research bot's door for deck research jobs (the whole site when DECK_ENGINE=bot).
// Auth: header x-ingest-key (the bot's own ingest key, checked by ingest_auth like research-ingest-v2), and the key's bot_id must be
// listed in app_settings deck_bot_ids. verify_jwt = false. Founders never call this; it never returns another founder's data except
// the deck, note and LinkedIn line of the job the bot is doing. How a bot does one deck: RUNBOOK.md (the bot's box).
//   {"action":"next","limit":5}                       open jobs (queued, or taken > 10 min ago without an answer), oldest first,
//                                                       each with the questions (prompts) and a 1-hour signed link to the deck PDF
//   {"action":"claim","job_id":"..."}                   takes one job (10-minute hold, renewed by claiming again); returns it with
//                                                       the questions and the deck link. 409 when it is not open (taken, done, expired)
//   {"action":"submit","job_id":"...","answers":{...}}  the answers (reading, sectors, research, pages_seen, searches); the founder's
//                                                       page then puts the report together from them
//   {"action":"fail","job_id":"...","error":"..."}      gives up on the job (the site makes no research of its own: the founder keeps waiting)
// There is no time limit: a job stays open until the bot submits. The submit also emails the founder that the report is ready (ready_mail.ts).
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkReading } from "./reading_check.ts";
import CHECKLIST_Q from "./checklist_q.json" with { type: "json" };
import { sendReadyMail } from "./ready_mail.ts";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const MAX_BYTES = 1_000_000;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HINT = 'POST {"action":"next","limit":5} | {"action":"claim","job_id":"..."} | {"action":"submit","job_id":"...","answers":{"reading":{...},"sectors":{...},"research":{...},"pages_seen":[{"url","title"}],"searches":N}} | {"action":"fail","job_id":"...","error":"..."}';

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed", hint: HINT }, 405);
  const key = req.headers.get("x-ingest-key") || "";
  if (!key) return json({ error: "unauthorized" }, 401);
  const auth = await db.rpc("ingest_auth", { p_hash: await sha256(key) });
  if (auth.error || !auth.data?.ok) return json({ error: auth.data?.error || "unauthorized" }, auth.data?.error === "rate_limited" ? 429 : 401);
  const who = await db.rpc("deck_bot_of_key", { p_key: auth.data.key_id });   // the key's bot_id, when it is in deck_bot_ids
  const bot = typeof who.data === "string" ? who.data : "";
  if (who.error || !bot) return json({ error: "not_allowed", hint: "this bot is not in app_settings deck_bot_ids" }, 403);

  const raw = await req.text();
  if (raw.length > MAX_BYTES) return json({ error: "too_large", max_bytes: MAX_BYTES }, 413);
  let body: any = null;
  try { body = JSON.parse(raw || "{}"); } catch { return json({ error: "bad_json", hint: HINT }, 400); }
  const action = String(body?.action || "");
  const job = typeof body?.job_id === "string" && UUID.test(body.job_id) ? body.job_id : null;

  if (action === "next") {
    const r = await db.rpc("deck_bot_next", { p_limit: Number(body.limit) || 5 });
    if (r.error) return json({ error: "db", detail: r.error.message }, 500);
    const jobs = await Promise.all((r.data || []).map(async (j: any) => {
      const s = await db.storage.from("decks").createSignedUrl(j.deck_path, 3600);
      return { ...j, deck_url: s.data?.signedUrl || null, deck_url_error: s.error ? s.error.message : undefined };
    }));
    return json({ jobs });
  }
  if (!job) return json({ error: "job_id required", hint: HINT }, 400);
  if (action === "claim") {
    const r = await db.rpc("deck_bot_claim", { p_job: job, p_bot: bot });
    if (r.error) return json({ error: "db", detail: r.error.message }, 500);
    if (!r.data) return json({ claimed: false }, 409);
    const s = await db.storage.from("decks").createSignedUrl(r.data.deck_path, 3600);
    return json({ claimed: true, job: { ...r.data, deck_url: s.data?.signedUrl || null, deck_url_error: s.error ? s.error.message : undefined } });
  }
  if (action === "submit") {
    // The reading is checked at the door (founder, 4 Dec), so the bot can fix it and send it again inside its 15 minutes: every flag and
    // strength must carry the question of its own checklist row, and something must be said about the deck as a whole. Only for a job
    // whose questions ask for "q" (the five-part rules); the same check runs again in the report job (launch/functions/api/_ready/rules.js).
    const asked = await db.from("deck_research_jobs").select("prompts,user_id").eq("id", job).maybeSingle();
    if (String(asked.data?.prompts?.reading_system || "").includes('"flags":[{"n":0,"q":""')) {
      const reasons = checkReading(body.answers?.reading, (n: number) => (CHECKLIST_Q as Record<string, string>)[String(n)] || "");
      if (reasons.length) return json({ status: "rejected", error: "reading_rejected", reasons: reasons.slice(0, 40), hint: "Fix these in answers.reading and submit the same job again." }, 422);
    }
    const r = await db.rpc("deck_bot_submit", { p_job: job, p_bot: bot, p_answers: body.answers ?? null });
    if (r.error) return json({ error: "db", detail: r.error.message }, 500);
    // The founder is emailed that the research is done (once per job); a mail that fails never fails the submit, the answer says what happened.
    const email = r.data?.status === "ok" ? await sendReadyMail(db, Deno.env.get("RESEND_API_KEY"), job, r.data.report_id, asked.data?.user_id ?? null) : undefined;
    return json(email ? { ...r.data, email } : r.data, r.data?.status === "ok" ? 200 : r.data?.status === "not_found" ? 404 : r.data?.status === "bad_request" ? 400 : 409);
  }
  if (action === "fail") {
    const r = await db.rpc("deck_bot_fail", { p_job: job, p_bot: bot, p_error: String(body.error || "failed").slice(0, 1200) });
    if (r.error) return json({ error: "db", detail: r.error.message }, 500);
    return json(r.data, r.data?.status === "ok" ? 200 : 409);
  }
  return json({ error: "unknown action", hint: HINT }, 400);
});
