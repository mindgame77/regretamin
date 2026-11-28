// Stripe webhook -> grant_checks. Secrets: STRIPE_LIVE/TEST_SECRET_KEY, REGRETAMIN_STRIPE_WEBHOOK_SECRET[_LIVE|_TEST], SUPABASE_SERVICE_ROLE_KEY.
// Deploy with --no-verify-jwt. Events: checkout.session.completed, invoice.paid,
// customer.subscription.updated (mirrors cancel_at_period_end + period end), customer.subscription.deleted (plan ends),
// invoice.payment_failed (past_due; free after 24h unpaid) and invoice.paid (clears past_due), see past_due.js.
import Stripe from "npm:stripe@16";
import { stripeKey, webhookSecrets } from "../_shared/stripe_env.ts";
import { handlePastDue } from "./past_due.js";
import { ensurePaidUser, normalizeEmail, paidAdmin, sessionEmail } from "../_shared/paid_user.ts";
const clients = { live: new Stripe(stripeKey(true)), test: new Stripe(stripeKey(false)) };
const verifier = clients.test; // signature checks need no key
const admin = paidAdmin();
// Checks per month. Plans sold now (Pre-seed, Seed, Incubator) are made by create-checkout as kind "custom" (below); the keys here are only the retired Starter/Pro plans, kept so their invoices still grant credits. Code-unlocked plans have kind "custom" with checks in subscription metadata (set by create-checkout).
// Yearly-billed plans are refilled monthly by the DB job refill_yearly_checks(); monthly ones by each paid invoice.
const PLAN: Record<string, number> = { m10: 10, m30: 30, y10: 10, y30: 30 };
// Invite friends (28 Nov 2026): a friend's first real payment unlocks 5 more invites for whoever invited them, once per friend (the database keeps invites.paid_at, so a
// repeated or retried event changes nothing). "Real" = live mode, money actually paid (not a free or 100%-off invoice) and not the owner-only $1 test ("Test $1").
// Like payment recording, this extra never fails the webhook: a database error is logged with the invoice or session id and the event still answers 200,
// so Stripe does not retry for days or switch the endpoint off (which would stop credits for everyone).
async function friendPaid(uid: string, live: boolean, paidCents: number | null | undefined, name: string | null | undefined, ref: string): Promise<void> {
  if (!live || !uid || !(Number(paidCents) > 0) || name === "Test $1") return;
  try {
    const { error } = await admin.rpc("invite_friend_paid", { p_user: uid });
    if (error) console.error("invite_friend_paid failed", ref, error.message);
  } catch (e) {
    console.error("invite_friend_paid threw", ref, String(e));
  }
}
const monthLater = (t: number) => { const d = new Date(t * 1000); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString(); };
// Admin analytics (28 Nov 2026): every real payment is also written to `payments` (amount in cents, livemode, test-sale flag).
// Added after the credits are granted and never changes them; the database ignores a repeat of the same invoice or session.
// Analytics must never fail the webhook: a failure is logged and the event still answers 200, so Stripe does not retry or switch the endpoint off.
async function recordPayment(a: Record<string, unknown>) {
  try {
    const { error } = await admin.rpc("record_payment", a);
    if (error) console.error("record_payment failed", a.p_invoice ?? a.p_session, error.message);
  } catch (e) {
    console.error("record_payment threw", a.p_invoice ?? a.p_session, String(e));
  }
}
Deno.serve(async (req) => {
  let ev: Stripe.Event | null = null;
  const body = await req.text(), sig = req.headers.get("stripe-signature") ?? "";
  for (const secret of webhookSecrets()) {
    try { ev = await verifier.webhooks.constructEventAsync(body, sig, secret); break; } catch { /* try the next endpoint's secret */ }
  }
  if (!ev) return new Response("bad signature", { status: 400 });
  const stripe = ev.livemode ? clients.live : clients.test; // API calls use the key of the event's own mode
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    const s = ev.data.object as Stripe.Checkout.Session;
    const paid = s.payment_status === "paid" || s.payment_status === "no_payment_required";
    if (s.mode === "payment" && s.metadata?.kind === "single") {
      const guest = !s.metadata.user_id;
      // Signed-in grants stay on checkout.session.completed only, keyed by the event id (unchanged).
      // A guest is created from the email Stripe collected, only once the session is paid, keyed by the session id
      // so completed and async_payment_succeeded cannot grant the same purchase twice.
      if ((!guest && ev.type === "checkout.session.completed") || (guest && paid)) {
        let uid = s.metadata.user_id || "";
        if (!uid) {
          const email = sessionEmail(s);
          if (!email) return new Response("no email", { status: 500 });
          uid = await ensurePaidUser(admin, email);
        }
        const { error } = await admin.rpc("grant_checks", { p_user: uid, p_kind: "grant_single", p_amount: 1, p_event: guest ? s.id : ev.id, p_customer: s.customer as string | null });
        if (error) return new Response("db error", { status: 500 });
        if (paid) await recordPayment({ p_user: uid, p_amount: s.amount_total ?? 0, p_currency: s.currency, p_description: s.metadata.name || "Single check",
          p_invoice: null, p_session: s.id, p_receipt: null, p_customer: s.customer as string | null, p_sub: null, p_live: ev.livemode,
          p_test_sale: s.metadata.name === "Test $1" });
        await friendPaid(uid, ev.livemode, s.amount_total, s.metadata?.name, s.id);
      }
    }
    if (s.mode === "subscription" && paid && !s.metadata?.user_id) {
      const email = sessionEmail(s);
      const subId = typeof s.subscription === "string" ? s.subscription : null;
      if (email && subId) {
        const uid = await ensurePaidUser(admin, email);
        const sub = await stripe.subscriptions.retrieve(subId);
        await stripe.subscriptions.update(subId, { metadata: { ...sub.metadata, user_id: uid } });
      }
    }
  }
  if (ev.type === "invoice.payment_failed" || ev.type === "invoice.paid") {
    const bad = await handlePastDue(ev, admin);
    if (bad) return new Response(bad.body, { status: bad.status });
  }
  if (ev.type === "invoice.paid") {
    const inv = ev.data.object as Stripe.Invoice;
    const sub = inv.subscription ? await stripe.subscriptions.retrieve(inv.subscription as string) : null;
    const kind = sub?.metadata?.kind, n = kind === "custom" ? Number(sub?.metadata?.checks) : kind && PLAN[kind];
    let uid = sub?.metadata?.user_id || "";
    if (sub && kind && n && n > 0 && !uid) {
      const email = normalizeEmail(inv.customer_email || sub.metadata?.email || "");
      if (!email) return new Response("no email", { status: 500 });
      uid = await ensurePaidUser(admin, email);
      await stripe.subscriptions.update(sub.id, { metadata: { ...sub.metadata, user_id: uid } });
    }
    if (sub && kind && n && n > 0 && uid) {
      // monthly_checks = checks per month (shown on Account); only yearly plans get next_refill, so only they are refilled hourly by refill_yearly_checks
      const yearly = sub.items.data[0]?.price.recurring?.interval === "year";
      const { error } = await admin.rpc("grant_checks", { p_user: uid, p_kind: "grant_plan", p_amount: n, p_event: ev.id,
        p_plan: kind, p_period_end: new Date(sub.current_period_end * 1000).toISOString(), p_customer: sub.customer as string, p_sub: sub.id,
        p_monthly: n, p_next_refill: yearly ? monthLater(sub.current_period_start) : null, p_plan_name: sub.metadata.name ?? null });
      if (error) return new Response("db error", { status: 500 });
      await recordPayment({ p_user: uid, p_amount: inv.amount_paid, p_currency: inv.currency, p_description: sub.metadata.name || String(kind),
        p_invoice: inv.id, p_session: null, p_receipt: inv.hosted_invoice_url ?? null, p_customer: sub.customer as string, p_sub: sub.id,
        p_live: ev.livemode, p_test_sale: false });
      await friendPaid(uid, ev.livemode, inv.amount_paid, sub.metadata?.name, inv.id);
    }
  }
  if (ev.type === "customer.subscription.updated") {
    const sub = ev.data.object as Stripe.Subscription;
    const { error } = await admin.from("check_balances").update({ cancel_at_period_end: sub.cancel_at_period_end,
      period_end: new Date(sub.current_period_end * 1000).toISOString(), updated_at: new Date().toISOString() }).eq("stripe_subscription_id", sub.id);
    if (error) return new Response("db error", { status: 500 });
  }
  if (ev.type === "customer.subscription.deleted") {
    const sub = ev.data.object as Stripe.Subscription;
    const { error } = await admin.from("check_balances").update({ plan: null, stripe_subscription_id: null, cancel_at_period_end: false,
      monthly_checks: null, next_refill: null, plan_name: null, updated_at: new Date().toISOString() }).eq("stripe_subscription_id", sub.id);
    if (error) return new Response("db error", { status: 500 });
  }
  return new Response("ok");
});
