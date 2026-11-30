// deck-retention: once a day (pg_cron -> public.deck_retention_tick -> pg_net), removes the original PDF of every report
// finished more than 3 days ago, and of every report that failed or never finished 3 days after it was made (founder, 30 Nov: 3 days, was 30).
// claude/plans/slide-pictures.md, part 2. Starts in list-only mode: it writes what it would remove to deck_retention_log and
// removes nothing until the PM sets app_settings 'deck_retention_mode' to 'delete' (after the founder's yes).
// Files are removed through the Storage API, never by deleting rows in SQL. The report and its slide pictures stay.
// Auth: header x-retention-key must match the Vault secret 'deck_retention_key' (checked in the database).
import { createClient } from "npm:@supabase/supabase-js@2";
import { runRetention } from "../_shared/deck_retention.mjs";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const { data: ok } = await admin.rpc("deck_retention_key_ok", { p_key: req.headers.get("x-retention-key") ?? "" });
  if (ok !== true) return new Response("forbidden", { status: 403 });
  const deps = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      const { data, error } = await admin.rpc(name, args);
      if (error) throw new Error(`${name}: ${error.message}`);
      return data;
    },
    removeFiles: async (paths: string[]) => {
      const { data, error } = await admin.storage.from("decks").remove(paths);
      if (error) throw new Error(error.message);
      return { removed: (data || []).map((o: { name: string }) => o.name) };
    },
  };
  try {
    return json(await runRetention(deps));   // counts only: no file names in the response or the logs
  } catch (e) {
    return json({ error: String((e as Error).message || e).slice(0, 200) }, 500);
  }
});
