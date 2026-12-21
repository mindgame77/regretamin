// ai-bot: the research bot's door for the site's AI work (20 Dec 2026, founder: "Move both jobs to Grogbot"): a deck's facts,
// matching those facts with what each firm wants ("You have" on the Investors page), the intro message ("Generate message"), and since
// 21 Dec the "You have" line on a deck report's firm cards (kind "report").
// The site no longer calls a model for these. The bot asks for work, writes each answer by the instructions it is given, and sends
// it back; this door checks the answer with the site's own code (the same files as the site: launch/functions/api/_mi/facts.js and
// _li/message.js) and saves it with the founder's own database functions, run as that founder (ai_bot_call).
// Auth: the same as deck-research-bot and li-check-bot: header x-ingest-key, its bot listed in app_settings deck_bot_ids. verify_jwt = false.
// How a bot does the work: docs/ai-bot/RUNBOOK.md.
//   {"action":"next","limit":3}       up to 5 jobs: [{job, kind (facts | match | message | report), system, ask, answer: "json" | "text"}].
//                                      Taking a job holds it for 5 minutes. {"jobs":[]} when nothing is waiting.
//   {"action":"submit","job":"...","answer":"..."}
//                                      the answer to one job, as text. Checked, then saved: {"saved":true} or {"saved":false,"why":"..."}.
//   {"action":"release","job":"..."}  give a job back without an answer (someone else may take it at once).
// Nothing from a deck or about a person is logged.
import { createClient } from "npm:@supabase/supabase-js@2";
import { factsPrompt, factsAsk, readFacts, compareExact, buildApply, matchPrompt, matchAsk, readMatches, parseModelJson } from "../../../launch/functions/api/_mi/facts.js";
import { messagePrompt, messageAsk, tidyMessage } from "../../../launch/functions/api/_li/message.js";
import { matchPrompt as reportPrompt, matchAsk as reportAsk, applyMatches as reportApply } from "../../../launch/functions/api/_ready/match.js";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
const HINT = 'POST {"action":"next","limit":3} | {"action":"submit","job":"<job>","answer":"<text>"} | {"action":"release","job":"<job>"}';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A job travels to the bot and back as a token: what it is about, never the deck or the person.
type Job = { k: "facts" | "match" | "message" | "report"; u: string; r?: string | null; f?: string; url?: string; ids?: number[] };
const pack = (j: Job) => btoa(JSON.stringify(j));
const unpack = (s: unknown): Job | null => {
  try {
    const j = JSON.parse(atob(String(s || "")));
    if (!j || !["facts", "match", "message", "report"].includes(j.k) || !UUID.test(String(j.u))) return null;
    if (j.r != null && !UUID.test(String(j.r))) return null;
    return j;
  } catch { return null; }
};
const call = async (user: string, fn: string, args: Record<string, unknown>) => {
  const r = await db.rpc("ai_bot_call", { p_user: user, p_fn: fn, p_args: args });
  if (r.error) throw new Error(fn);
  return r.data;
};
// A deck report's "You have" line (kind "report", since 21 Dec): read and saved straight on the report row, as the service.
const reportRow = async (id: string, user: string) => {
  const r = await db.from("ready_reports").select("user_id,status,result").eq("id", id).maybeSingle();
  return r.data && r.data.user_id === user && r.data.status === "done" ? r.data.result : null;
};
const release = async (j: Job) => {
  if (j.k === "report") await db.rpc("ai_report_match_claim", { p_report: j.r, p_take: false });
  else if (j.k === "message") await call(j.u, "li_msg_unclaim", { firm: j.f, url: j.url, report: j.r ?? "" }).catch(() => null);
  else await call(j.u, "mi_release", { report: j.r, kind: j.k }).catch(() => null);
};

// One waiting item made into a job the bot can answer, or null when someone else holds it or it is no longer waiting.
async function take(item: any) {
  const u = String(item.user || "");
  if (!UUID.test(u)) return null;
  if (item.kind === "message") {
    const j: Job = { k: "message", u, r: item.report || null, f: String(item.firm || ""), url: String(item.url || "") };
    if ((await call(u, "li_msg_claim", { firm: j.f, url: j.url, report: j.r ?? "" })) !== true) return null;
    const ctx = await call(u, "li_msg_context", { firm: j.f, url: j.url, report: j.r ?? "" });
    if (!ctx || !Array.isArray(ctx.people) || !ctx.people.length || ctx.message) { await release(j); return null; }
    return { job: pack(j), kind: "message", answer: "text", system: messagePrompt(), ask: messageAsk(ctx) };
  }
  const r = String(item.report || "");
  if (item.kind === "report") {
    if (!UUID.test(r)) return null;
    const took = await db.rpc("ai_report_match_claim", { p_report: r, p_take: true });
    if (took.error || took.data !== true) return null;
    const j: Job = { k: "report", u, r };
    const res = await reportRow(r, u);
    const ask = res ? reportAsk(res.record, res.research && res.research.investors) : "";
    if (!ask) { await release(j); return null; }
    return { job: pack(j), kind: "report", answer: "json", system: reportPrompt(), ask };
  }
  if (!UUID.test(r) || !["facts", "match"].includes(item.kind)) return null;
  if ((await call(u, "mi_claim", { report: r, kind: item.kind })) !== true) return null;
  const j: Job = { k: item.kind, u, r };
  try {
    if (item.kind === "facts") {
      const record = await call(u, "mi_record", { report: r });
      if (typeof record !== "string" || record.length < 200) { await release(j); return null; }
      return { job: pack(j), kind: "facts", answer: "json", system: factsPrompt(), ask: factsAsk(record) };
    }
    const todo = await call(u, "mi_todo", { report: r, limit: 150 });
    if (!todo || !(todo.lines || []).length) { await release(j); return null; }
    j.ids = todo.lines.map((l: any) => Number(l.id));
    return { job: pack(j), kind: "match", answer: "json", system: matchPrompt(), ask: matchAsk(todo.facts, todo.lines) };
  } catch (e) { await release(j); throw e; }
}

// One answer: checked by the site's own rules, then saved as the founder. A bad answer saves nothing and gives the job back.
async function submit(j: Job, answer: string) {
  if (j.k === "message") {
    const body = tidyMessage(answer);
    if (!body) { await release(j); return { saved: false, why: "not_a_message" }; }
    const out = await call(j.u, "li_msg_save", { firm: j.f, url: j.url, report: j.r ?? "", body });
    if (!out || out.status !== "ok") { await release(j); return { saved: false, why: (out && out.status) || "save_failed" }; }
    return { saved: true };
  }
  if (j.k === "report") {
    const got = parseModelJson(answer);
    const res = got ? await reportRow(String(j.r), j.u) : null;
    if (!got || !res) { await release(j); return { saved: false, why: got ? "gone" : "not_json" }; }
    const out = reportApply(res.research && res.research.investors, got, res.record);
    const saved = await db.rpc("ai_report_match_save", { p_report: j.r, p_investors: out.investors, p_matched: out.matched });
    if (saved.error || saved.data !== true) { await release(j); return { saved: false, why: "save_failed" }; }
    return { saved: true, matched: out.matched };
  }
  try {
    const got = parseModelJson(answer);
    if (!got) return { saved: false, why: "not_json" };
    if (j.k === "facts") {
      const st = await call(j.u, "mi_facts_state", { report: j.r });
      const record = await call(j.u, "mi_record", { report: j.r });
      if (!st || typeof record !== "string") return { saved: false, why: "gone" };
      const facts = readFacts(got, record);
      if (!facts.length) return { saved: false, why: "no_facts_in_the_deck_words" };
      const exact = compareExact(facts, st.current || [], st.gone || []);
      const out = await call(j.u, "mi_apply_facts", { report: j.r, facts: buildApply(facts, exact, null) });   // no pairing: changed facts count as new
      return out ? { saved: true, facts: facts.length } : { saved: false, why: "save_failed" };
    }
    const todo = await call(j.u, "mi_todo", { report: j.r, limit: 150 });
    const ids = (todo && todo.lines || []).map((l: any) => Number(l.id));
    if (!ids.length || ids.length !== (j.ids || []).length || ids.some((id: number, i: number) => id !== (j.ids || [])[i])) return { saved: false, why: "stale" };
    const matches = readMatches(got, todo.facts, todo.lines);
    const n = await call(j.u, "mi_apply_matches", { report: j.r, upto: todo.upto, lines: todo.lines.map((l: any) => ({ id: l.id, hash: l.hash })), matches });
    return n == null ? { saved: false, why: "save_failed" } : { saved: true, matched: n };
  } finally { await release(j); }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed", hint: HINT }, 405);
  const key = req.headers.get("x-ingest-key") || "";
  if (!key) return json({ error: "unauthorized" }, 401);
  const auth = await db.rpc("ingest_auth", { p_hash: await sha256(key) });
  if (auth.error || !auth.data?.ok) return json({ error: auth.data?.error || "unauthorized" }, auth.data?.error === "rate_limited" ? 429 : 401);
  const who = await db.rpc("deck_bot_of_key", { p_key: auth.data.key_id });
  if (who.error || typeof who.data !== "string" || !who.data) return json({ error: "not_allowed", hint: "this bot is not in app_settings deck_bot_ids" }, 403);

  let body: any = null;
  try { body = JSON.parse((await req.text()) || "{}"); } catch { return json({ error: "bad_json", hint: HINT }, 400); }
  const action = String(body?.action || "");
  try {
    if (action === "next") {
      const want = Math.max(1, Math.min(Number(body?.limit) || 3, 5));
      // The list looks at most 8 seconds per call ("more": it stopped early); an empty page with "more" is asked again, three times at most.
      const jobs = [];
      for (let round = 0; round < 3 && !jobs.length; round++) {
        const todo = await db.rpc("ai_bot_todo", { p_limit: want * 3 });
        if (todo.error) return json({ error: "db", step: "todo" }, 500);
        for (const item of todo.data?.items || []) {
          if (jobs.length >= want) break;
          const j = await take(item).catch(() => null);
          if (j) jobs.push(j);
        }
        if (!todo.data?.more) break;
      }
      return json({ jobs });
    }
    if (action === "submit" || action === "release") {
      const j = unpack(body?.job);
      if (!j) return json({ error: "bad_job", hint: HINT }, 400);
      if (action === "release") { await release(j); return json({ released: true }); }
      if (typeof body?.answer !== "string" || !body.answer.trim()) return json({ error: "no_answer", hint: HINT }, 400);
      return json(await submit(j, body.answer.slice(0, 200000)));
    }
  } catch (e) { return json({ error: "db", step: String((e as Error).message || "") }, 500); }
  return json({ error: "unknown_action", hint: HINT }, 400);
});
