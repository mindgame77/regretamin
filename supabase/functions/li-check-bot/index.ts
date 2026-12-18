// li-check-bot: the research bot's door for "People you know" web checks (18 Dec 2026). First in the order of who checks:
// this bot, then the second bot (a scheduled Claude session), then the paid model (see li_bot_todo in the database).
// Auth: the same as deck-research-bot: header x-ingest-key (the bot's own ingest key, checked by ingest_auth), and the key's
// bot_id must be listed in app_settings deck_bot_ids. verify_jwt = false. Founders never call this.
// How a bot does the work: docs/people-check-bot/RUNBOOK.md.
//   {"action":"next","limit":10,"user":"<optional: the account it already holds>"}
//                                  the next people to check for one account (or {"items":[]} when nobody is waiting). Taking
//                                  them holds that account for 10 minutes. Each item: slug, person, title, company (what
//                                  their LinkedIn says), kind (founder | works), target (the startup or firm to check them
//                                  against), site (its website), target_id.
//   {"action":"submit","user":"...","answers":[{"slug","kind","target_id","verdict":"yes|no|unknown","url"}]}
//                                  a "yes" needs the web page that shows it (not linkedin.com); without one it is kept as unknown.
// Nothing about a person is logged.
import { createClient } from "npm:@supabase/supabase-js@2";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HINT = 'POST {"action":"next","limit":10} | {"action":"submit","user":"...","answers":[{"slug":"...","kind":"founder|works","target_id":1,"verdict":"yes|no|unknown","url":"https://..."}]}';
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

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

  if (action === "next") {
    const mine = typeof body?.user === "string" && UUID.test(body.user) ? body.user : null;   // carry on with the account it holds
    const r = await db.rpc("li_bot_todo", { p_tier: "grok", p_limit: Number(body.limit) || 10, p_user: mine });
    if (r.error) return json({ error: "db", detail: r.error.message }, 500);
    return json(r.data || { items: [] });
  }
  if (action === "submit") {
    const user = typeof body?.user === "string" && UUID.test(body.user) ? body.user : null;
    if (!user || !Array.isArray(body?.answers) || body.answers.length > 50) return json({ error: "bad_request", hint: HINT }, 400);
    const items = body.answers.map((a: any) => {
      const url = typeof a?.url === "string" && /^https?:\/\//i.test(a.url) && !/(^|\.)linkedin\.com$/.test(host(a.url)) ? a.url.slice(0, 500) : "";
      const verdict = a?.verdict === "yes" ? (url ? "yes" : "unknown") : a?.verdict === "no" ? "no" : "unknown";   // a yes needs its page
      return { slug: String(a?.slug || ""), kind: String(a?.kind || ""), target_id: String(a?.target_id ?? ""), status: verdict, url };
    });
    const r = await db.rpc("li_bot_verdicts", { p_user: user, p_items: items, p_by: "grok" });
    if (r.error) return json({ error: "db", detail: r.error.message }, 500);
    return json({ saved: r.data ?? 0 });
  }
  return json({ error: "unknown_action", hint: HINT }, 400);
});
