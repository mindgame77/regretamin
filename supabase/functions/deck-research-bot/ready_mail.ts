// The email a founder gets when the research bot has submitted the research for their deck (founder, 4 Dec 20:48: "the founder gets an email
// when the bot submits"). Plain text from support@regretamin.com via Resend, like the other mail (ondemand-notify). The link is the report's own
// address: opening it signed in puts the report together from the bot's answers (the site does that step, in the founder's own session).
export const SITE_URL = "https://regretamin.com/";
const FROM = "Regretamin <support@regretamin.com>";
const FOOT = "\n\nFacts come from public records. This is not legal advice.\nRegretamin, support@regretamin.com";

export function readyMail(reportId: string): { subject: string; text: string } {
  const link = `${SITE_URL}report-new/?report=${encodeURIComponent(reportId)}`;
  return { subject: "Your Regretamin report is ready", text: `Hi,\n\nThe research on your deck is done. Open your report here:\n${link}${FOOT}` };
}

// One email per job (the idempotency key), never held up and never failing the bot's submit: the answer says what happened.
export async function sendReadyMail(db: any, key: string | undefined, jobId: string, reportId: string, userId: string | null): Promise<string> {
  if (!key) return "no_resend_key";
  if (!userId) return "no_user";
  const u = await db.auth.admin.getUserById(userId);
  const to = u?.data?.user?.email;
  if (!to) return "no_email";
  const { subject, text } = readyMail(reportId);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `deck-report-ready-${jobId}` },
      body: JSON.stringify({ from: FROM, reply_to: "support@regretamin.com", to: [to], subject, text }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? "sent" : `resend_${res.status}`;
  } catch { return "resend_unreachable"; }
}
