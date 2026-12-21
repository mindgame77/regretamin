// report-finish: puts a deck report together on the server once the research bot has answered (21 Dec 2026, founder: "We should just
// post it, and then when he opens, he sees it"). Until now the founder's open page did this last step ("one more press"); a founder
// who closed the tab got a report stuck on "Reading your deck" until they came back.
// Called every minute by pg_cron (report_finish_tick) when a report waits: bot = "answered", the bot finished over 45 seconds ago
// (the founder's open page gets the first chance), status still "working". One report per call. It signs in as that founder for this
// one request only (an admin sign-in link, never emailed, then signed out at once) and presses /api/report exactly like the page:
// the same code, the same charge (the founder asked for this report), the same claim, so a run never happens twice.
// verify_jwt = false and no input: the only thing anyone can make it do is finish a report that is ready to be finished.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!, SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SITE = "https://regretamin.com";
const db = createClient(URL_, SR, { auth: { persistSession: false, autoRefreshToken: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

async function finish(id: string, user: string) {
  const u = await db.auth.admin.getUserById(user);
  const email = u.data?.user?.email;
  if (!email) return { id, error: "no_email" };
  const link = await db.auth.admin.generateLink({ type: "magiclink", email });
  const hashed = link.data?.properties?.hashed_token;
  if (!hashed) return { id, error: "no_link" };
  const as = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const v = await as.auth.verifyOtp({ token_hash: hashed, type: "magiclink" });
  const tok = v.data?.session?.access_token;
  if (!tok) return { id, error: "no_session" };
  try {
    const r = await fetch(`${SITE}/api/report`, { method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
      body: JSON.stringify({ id }), signal: AbortSignal.timeout(300000) });
    let out: any = null;
    try { out = JSON.parse((await r.text()).trim()); } catch { out = null; }
    const error = out && out.error ? String(out.error) : undefined;
    if (error === "out_of_credits") await db.rpc("report_finish_skip", { p_report: id });   // tried once: left for 24 hours; the founder's page shows "add credits"
    return { id, status: r.status, done: !!(out && out.report), running: !!(out && out.running), error };
  } finally { await as.auth.signOut({ scope: "local" }).catch(() => null); }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const todo = await db.rpc("report_finish_todo");
  if (todo.error) return json({ error: "db" }, 500);
  const row = (todo.data || [])[0];
  if (!row) return json({ finished: [] });
  return json({ finished: [await finish(String(row.id), String(row.user_id))] });
});
