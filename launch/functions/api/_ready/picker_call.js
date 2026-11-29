// One call to the new picker (v2_ready_firms_v3), shared by the report and the research.
// Quality before speed (founder, 28 Nov): each try may take up to 60 seconds, and a try that times out is made again, up to two
// more times, before anyone falls back to the old picks. What happened is returned so the report can record it.
export const PICK_WAIT_MS = 60000;   // one try
export const PICK_RETRIES = 2;       // extra tries after a timeout (3 tries at most)

// A time-out: our own 60-second wait, or the database cancelling the statement (the signed-in role's limit, 20 s on live).
const isTimeout = (status, text) => status === 'timeout' || /statement timeout|canceling statement|57014/i.test(String(text || ''));

export async function callPicker(SB, headers, args, opts = {}) {
  const wait = opts.wait || PICK_WAIT_MS, retries = opts.retries == null ? PICK_RETRIES : opts.retries;
  const misses = [];
  for (let tryNo = 1; tryNo <= retries + 1; tryNo++) {
    let status = 0, text = '';
    try {
      const fr = await fetch(`${SB}/rest/v1/rpc/v2_ready_firms_v3`, { method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(wait) });
      if (fr.ok) {
        const answer = await fr.json();
        if (answer && Array.isArray(answer.firms)) return { answer, tries: tryNo, misses };
        status = 'empty'; text = 'gave no firms list';
      } else { status = fr.status; text = (await fr.text().catch(() => '')).slice(0, 200); }
    } catch (e) { status = e && e.name === 'TimeoutError' ? 'timeout' : 'unreachable'; text = status === 'timeout' ? `took over ${Math.round(wait / 1000)} s` : 'unreachable'; }
    misses.push(`try ${tryNo}: ${status === 'timeout' ? text : `${status}: ${text}`}`);
    if (!isTimeout(status, text)) break;   // only a time-out is tried again; any other error goes straight to the fallback
  }
  return { answer: null, tries: misses.length, misses, reason: `v2_ready_firms_v3 ${misses.join('; ')}` };
}
