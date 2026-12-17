import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { TIERS, type Tier, schedule } from "../_shared/evidenceReport.ts";
import { reviewBillingRisk } from "../_shared/paymentReviewBillingEvents.ts";

/**
 * noshashi-stripe-webhook — Stripe is the source of truth for billing;
 * this mirrors it into entitlements.
 *
 * JWT verification is off because Stripe cannot present one. Authenticity
 * is established instead by verifying the `Stripe-Signature` HMAC against
 * the endpoint's signing secret, in constant time, with a timestamp window
 * that makes a captured request useless five minutes later.
 */

const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const TOLERANCE_SECONDS = 300;

/**
 * Which features each tier turns on. Read by the console's gating.
 *
 * THIS TABLE MUST MATCH `grants` IN src/lib/billing/catalog.ts. It is
 * the same fact written twice, because the console cannot import from
 * an Edge Function and the Edge Function cannot import from src. What
 * is written here is what a paying account actually receives; what is
 * written there is what the pricing page promises and what the UI
 * unlocks. When they disagree, the customer is billed for one and
 * given the other.
 *
 * This is not hypothetical. `desk` is sold "5,000 API verifications
 * included" at a published 50 req/sec, and this function writes
 * `verification_quota: 5000` for it below — but `compliance_api` was
 * missing from this list, so every one of those 5,000 calls answered
 * 403. The quota and the key have to be granted by the same tier, or
 * one of them is a line on a pricing page that nothing honours.
 *
 * src/lib/billing/__tests__/entitlement-parity.test.ts reads both files
 * and fails when they drift. Change one, change the other, and redeploy
 * this function — a catalog edit alone changes what is advertised and
 * nothing about what is granted.
 */
const TIER_FEATURES: Record<string, string[]> = {
  operator: ["console", "gate", "agent", "export"],
  desk: [
    "console", "gate", "agent", "export",
    "portfolios", "alerts", "receipt_anchoring", "priority_support",
    "authority_certificate", "compliance_api", "incident_response",
    "asset_recovery",
  ],
  institution: [
    "console", "gate", "agent", "export",
    "portfolios", "alerts", "receipt_anchoring", "priority_support",
    "authority_certificate", "compliance_api",
    "webhooks", "regulator_seats", "white_label", "sla",
    "sso", "audit_log", "bulk_monitoring", "custom_alert_logic",
    "incident_response", "asset_recovery", "proof_of_reserves", "threat_registry", "issuance_surveillance",
  ],
  // Contact-sales tiers. Sales creates the subscription with
  // metadata[tier] set, and this table is what that customer receives.
  // Without these two entries a $10,000/month Enterprise contract fell
  // through to TIER_FEATURES.operator — the free tier.
  enterprise: [
    "console", "gate", "agent", "export",
    "portfolios", "alerts", "receipt_anchoring", "priority_support",
    "authority_certificate", "compliance_api",
    "webhooks", "regulator_seats", "white_label", "sla",
    "sso", "audit_log", "bulk_monitoring", "custom_alert_logic",
    "asset_passports", "dedicated_environment", "deposit_screening",
    "embedded_delivery", "incident_response", "forensic_trace",
    "asset_recovery", "proof_of_reserves", "threat_registry", "issuance_surveillance", "customer_protection",
    "withdrawal_screening", "market_surveillance",
  ],
  strategic: [
    "console", "gate", "agent", "export",
    "portfolios", "alerts", "receipt_anchoring", "priority_support",
    "authority_certificate", "compliance_api",
    "webhooks", "regulator_seats", "white_label", "sla",
    "sso", "audit_log", "bulk_monitoring", "custom_alert_logic",
    "asset_passports", "dedicated_environment", "deposit_screening",
    "embedded_delivery", "event_feeds", "custom_schemas",
    "incident_response", "forensic_trace", "security_guardian",
    "asset_recovery", "proof_of_reserves", "threat_registry", "issuance_surveillance", "customer_protection",
    "withdrawal_screening", "market_surveillance", "protection_monitoring", "phishing_feed",
  ],
};

/** Included API verifications per period. Contract tiers start at Institutional's. */
const TIER_QUOTA: Record<string, number> = {
  operator: 0,
  desk: 5_000,
  institution: 100_000,
  enterprise: 100_000,
  strategic: 100_000,
};

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Stripe moved `current_period_end` off the subscription and onto the
 * subscription item in API version 2026-06-24.dahlia. Reading only the
 * old location silently yields null on current accounts — and a null
 * valid_until is an entitlement that never lapses, so a cancelled plan
 * would keep its paid features indefinitely. Prefer the item, fall back
 * to the legacy field for older API versions, and last of all accept
 * cancel_at, which is set when a cancellation is already scheduled.
 */
function resolvePeriodEnd(subscription: Record<string, unknown>): string | null {
  const items = (subscription.items as { data?: Record<string, unknown>[] } | undefined)?.data;
  const candidates = [
    ...(items ?? []).map((item) => item?.current_period_end),
    subscription.current_period_end,
    subscription.cancel_at,
  ];

  for (const candidate of candidates) {
    const seconds = Number(candidate);
    if (Number.isFinite(seconds) && seconds > 0) {
      return new Date(seconds * 1000).toISOString();
    }
  }
  return null;
}

async function verifySignature(payload: string, header: string): Promise<boolean> {
  const parts = Object.fromEntries(
    header.split(",").map((piece) => {
      const [key, ...rest] = piece.trim().split("=");
      return [key, rest.join("=")];
    }),
  );

  const timestamp = Number(parts.t);
  const signature = String(parts.v1 ?? "");
  if (!timestamp || !signature) return false;

  // Reject replays of an old, legitimately-signed request.
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > TOLERANCE_SECONDS) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${payload}`),
  );
  const expected = Array.from(new Uint8Array(mac))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return timingSafeEqual(expected, signature);
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!WEBHOOK_SECRET) return new Response("Webhook secret not configured", { status: 503 });

  const signature = request.headers.get("Stripe-Signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  const raw = await request.text();
  if (!(await verifySignature(raw, signature))) {
    return new Response("Invalid signature", { status: 400 });
  }

  const event = JSON.parse(raw);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const db = admin.schema("noshashi");

  /**
   * Find, or create, the account a payment belongs to.
   *
   * The marketing site's own checkout cannot know an account id: the
   * visitor is not signed in, there is no Supabase session on a static
   * page, and requiring one before a card would lose the sale. It used
   * to send no metadata at all, so every branch below fell through to
   * `if (!accountId) break;` and a completed $749 payment provisioned
   * absolutely nothing. Email is the only identifier such a purchase
   * carries, so it is the one used, and a buyer with no account yet is
   * invited into one rather than left holding a receipt for a product
   * they cannot open.
   */
  const resolveAccountByEmail = async (email: string | null | undefined): Promise<string | null> => {
    const address = String(email ?? "").trim().toLowerCase();
    if (!address) return null;

    // GoTrue has no server-side email filter on listUsers, so page.
    // A few hundred accounts is a couple of round trips; this runs once
    // per purchase, not per request.
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) {
        console.error("listUsers failed while resolving a purchase", error);
        return null;
      }
      const match = data.users.find((user) => (user.email ?? "").toLowerCase() === address);
      if (match) return match.id;
      if (data.users.length < 200) break;
    }

    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(address);
    if (inviteError || !invited?.user) {
      // The payment is real and we could not attach it to anybody. This
      // has to be loud: it is the one failure here that costs a customer
      // money and gives them nothing.
      console.error("PAID BUT UNPROVISIONED — no account for", address, inviteError);
      return null;
    }
    return invited.user.id;
  };

  /**
   * Write the account id back onto the Stripe subscription, so the
   * renewal, upgrade and cancellation events that follow resolve the
   * normal way instead of repeating the lookup above.
   */
  const stampSubscription = async (subscriptionId: string, accountId: string, tier: string) => {
    if (!STRIPE_SECRET_KEY || !subscriptionId) return;
    try {
      await fetch(`https://api.stripe.com/v1/subscriptions/${subscriptionId}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          "metadata[account_id]": accountId,
          "metadata[tier]": tier,
        }),
      });
    } catch (error) {
      console.error("could not stamp account_id onto subscription", subscriptionId, error);
    }
  };

  const applyEntitlement = async (
    accountId: string,
    tier: string,
    seats: number,
    validUntil: string | null,
  ) => {
    await db.from("entitlements").upsert(
      {
        account_id: accountId,
        tier,
        seats,
        features: TIER_FEATURES[tier] ?? TIER_FEATURES.operator,
        verification_quota: TIER_QUOTA[tier] ?? 0,
        valid_until: validUntil,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "account_id" },
    );
  };

  /**
   * A paid Ledger Evidence Report: the order, the deliveries its tier buys,
   * and a kick so the first report goes out now rather than on the hour.
   * Idempotent on the session id, since Stripe retries webhooks.
   */
  // deno-lint-ignore no-explicit-any
  const recordEvidenceOrder = async (session: any) => {
    const meta = session.metadata ?? {};
    const tier = String(meta.tier ?? "standard") as Tier;
    const email = String(session.customer_details?.email ?? "").trim();
    if (!(tier in TIERS) || session.payment_status !== "paid" || !email) {
      console.error("EVIDENCE REPORT NOT RECORDED", { session: session.id, tier, payment_status: session.payment_status, hasEmail: Boolean(email) });
      return;
    }
    if (Number(session.amount_total) < TIERS[tier].cents) {
      console.error("EVIDENCE REPORT UNDERPAID", { session: session.id, tier, amount_total: session.amount_total });
      return;
    }
    const split = (v: unknown) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const periodEnd = /^\d{4}-\d{2}-\d{2}$/.test(String(meta.period_end ?? "")) ? String(meta.period_end) : null;
    const created = new Date(Number(session.created) * 1000 || Date.now());
    const reference = `NER-${created.toISOString().slice(0, 10).replaceAll("-", "")}-${String(session.id).slice(-6).toUpperCase()}`;
    const { data: order, error } = await db
      .from("evidence_report_orders")
      .upsert(
        {
          reference,
          stripe_session_id: session.id,
          tier,
          email,
          organization: String(meta.organization ?? "").trim() || null,
          issuers: split(meta.issuers),
          wallets: split(meta.wallets),
          books: split(meta.books),
          period_end: periodEnd,
          amount_cents: Number(session.amount_total),
          currency: String(session.currency ?? "usd"),
        },
        { onConflict: "stripe_session_id", ignoreDuplicates: true },
      )
      .select("id")
      .maybeSingle();
    if (error) throw error;
    // A retried event finds the order already there; its schedule is
    // written again below and the duplicates are ignored, so a retry
    // after a half-finished first attempt still completes it.
    const orderId =
      order?.id ??
      (await db.from("evidence_report_orders").select("id").eq("stripe_session_id", session.id).maybeSingle()).data?.id;
    if (!orderId) throw new Error(`evidence report order for ${session.id} was not written`);
    const rows = schedule(tier, created, periodEnd).map((d, i) => ({ order_id: orderId, seq: i + 1, period_end: d.period_end, due_on: d.due_on }));
    const { error: scheduleError } = await db
      .from("evidence_report_deliveries")
      .upsert(rows, { onConflict: "order_id,seq", ignoreDuplicates: true });
    if (scheduleError) throw scheduleError;
    await db.rpc("evidence_reports_kick");
  };

  /**
   * One month of a Verified Issuer subscription: each paid invoice is one
   * order of the "verified" tier, built and emailed like any other report.
   * Idempotent on the invoice id, which takes the place of a session id.
   */
  // deno-lint-ignore no-explicit-any
  const recordVerifiedInvoice = async (invoice: any, subscription: any) => {
    const meta = subscription?.metadata ?? {};
    const email = String(invoice.customer_email ?? "").trim();
    if (!email || Number(invoice.amount_paid) < TIERS.verified.cents) {
      console.error("VERIFIED ISSUER INVOICE NOT RECORDED", { invoice: invoice.id, amount_paid: invoice.amount_paid, hasEmail: Boolean(email) });
      return;
    }
    const split = (v: unknown) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const created = new Date(Number(invoice.created) * 1000 || Date.now());
    const reference = `NVI-${created.toISOString().slice(0, 10).replaceAll("-", "")}-${String(invoice.id).slice(-6).toUpperCase()}`;
    const { error } = await db
      .from("evidence_report_orders")
      .upsert(
        {
          reference,
          stripe_session_id: invoice.id,
          tier: "verified",
          email,
          organization: String(meta.organization ?? "").trim() || null,
          issuers: split(meta.issuers).slice(0, 1),
          wallets: split(meta.wallets).slice(0, TIERS.verified.limits.wallets),
          books: split(meta.books).slice(0, TIERS.verified.limits.books),
          period_end: null,
          amount_cents: Number(invoice.amount_paid),
          currency: String(invoice.currency ?? "usd"),
        },
        { onConflict: "stripe_session_id", ignoreDuplicates: true },
      );
    if (error) throw error;
    const orderId = (await db.from("evidence_report_orders").select("id").eq("stripe_session_id", invoice.id).maybeSingle()).data?.id;
    if (!orderId) throw new Error(`verified issuer order for ${invoice.id} was not written`);
    const rows = schedule("verified", created, null).map((d, i) => ({ order_id: orderId, seq: i + 1, period_end: d.period_end, due_on: d.due_on }));
    const { error: scheduleError } = await db.from("evidence_report_deliveries").upsert(rows, { onConflict: "order_id,seq", ignoreDuplicates: true });
    if (scheduleError) throw scheduleError;
    await db.rpc("evidence_reports_kick");
  };

  /**
   * Issuer Watch: a paid subscription to the issuer alerts, delivered by
   * email. The checkout carries the issuer on the subscription's metadata;
   * the buyer's email comes from the completed session. Only an active (or
   * trialing) subscription keeps the alert switched on.
   */
  const WATCH_MONTHLY_CENTS = 1_900;
  const ISSUER_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
  // deno-lint-ignore no-explicit-any
  const recordWatch = async (session: any) => {
    const meta = session.metadata ?? {};
    const issuer = String(meta.issuer ?? "");
    const email = String(session.customer_details?.email ?? "").trim().toLowerCase();
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    if (!ISSUER_RE.test(issuer) || !email || !subscriptionId || Number(session.amount_total ?? WATCH_MONTHLY_CENTS) < WATCH_MONTHLY_CENTS) {
      console.error("ISSUER WATCH NOT RECORDED", { session: session.id, issuerOk: ISSUER_RE.test(issuer), hasEmail: Boolean(email) });
      return;
    }
    const { error } = await db.from("issuer_alert_subscriptions").upsert(
      { issuer, channel: "email", target: email, active: true, failures: 0, stripe_subscription_id: subscriptionId, label: String(meta.label ?? "").slice(0, 60) || null },
      { onConflict: "issuer,channel,target" },
    );
    if (error) throw error;
  };

  try {
    if (await reviewBillingRisk(db, event, async (chargeId) => {
      if (!/^ch_[A-Za-z0-9]+$/.test(chargeId) || !STRIPE_SECRET_KEY) throw new Error('Cannot reconcile billing risk event.');
      const response=await fetch(`https://api.stripe.com/v1/charges/${encodeURIComponent(chargeId)}`, {
        headers:{Authorization:`Bearer ${STRIPE_SECRET_KEY}`},signal:AbortSignal.timeout(10000),
      });
      if(!response.ok)throw new Error('Could not reconcile Stripe charge.');
      return await response.json();
    })) return new Response('ok',{status:200});
    switch (event.type) {
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        if (session.metadata?.product === "evidence_report") await recordEvidenceOrder(session);
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object;
        if (session.metadata?.product === "evidence_report") {
          console.warn("EVIDENCE REPORT PAYMENT FAILED", { session: session.id });
        }
        break;
      }
      case "checkout.session.completed": {
        const session = event.data.object;
        // A Ledger Evidence Report grants nothing in the app: it is built
        // and emailed by noshashi-evidence-report. Resolving its buyer
        // below would invite them into an account they never asked for,
        // so it is recorded here and stops.
        if (session.metadata?.product === "evidence_report") {
          await recordEvidenceOrder(session);
          break;
        }
        // A Verified Issuer subscription grants nothing in the app either.
        // Its reports come from invoice.paid below, one per month.
        if (session.metadata?.product === "verified_issuer") break;
        // Rippling API access is issued and reconciled by the operator.
        if (session.metadata?.product === "rippling_api") break;
        if (session.metadata?.product === "issuer_watch") {
          await recordWatch(session);
          break;
        }
        let accountId = session.metadata?.account_id ?? session.client_reference_id;

        // A purchase made from the marketing site carries an email and
        // no account id. Resolve it before anything else, so both the
        // credit-pack and subscription branches below have one.
        if (!accountId) {
          accountId = await resolveAccountByEmail(session.customer_details?.email);
        }
        if (!accountId) break;

        if (session.mode === "payment") {
          // Prepaid verification credits: add to the existing quota.
          const { data: current } = await db
            .from("entitlements")
            .select("verification_quota")
            .eq("account_id", accountId)
            .maybeSingle();
          const purchased = Number(session.metadata?.verifications ?? 0);
          await db
            .from("entitlements")
            .update({
              verification_quota: Number(current?.verification_quota ?? 0) + purchased,
              updated_at: new Date().toISOString(),
            })
            .eq("account_id", accountId);
        }

        if (session.mode === "subscription" && session.subscription) {
          // Stamping the id means the subscription lifecycle events that
          // follow take the ordinary metadata path.
          const tier = String(session.metadata?.tier ?? "desk");
          await stampSubscription(String(session.subscription), accountId, tier);
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        if (subscription.metadata?.product === "issuer_watch") {
          const live = subscription.status === "active" || subscription.status === "trialing";
          const { error } = await db.from("issuer_alert_subscriptions").update({ active: live }).eq("stripe_subscription_id", subscription.id);
          if (error) throw error;
          break;
        }
        const accountId = subscription.metadata?.account_id;
        if (!accountId) break;

        const item = subscription.items?.data?.[0];
        const tier = subscription.metadata?.tier ?? "operator";
        const seats = Number(item?.quantity ?? 1);
        const status = String(subscription.status);
        const periodEnd = resolvePeriodEnd(subscription);

        await db.from("subscriptions").upsert(
          {
            account_id: accountId,
            stripe_customer_id: subscription.customer,
            stripe_subscription_id: subscription.id,
            price_id: item?.price?.id ?? null,
            tier,
            status,
            seats,
            current_period_end: periodEnd,
            cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "stripe_subscription_id" },
        );

        // Only a paying, current subscription grants the paid tier.
        const entitled = status === "active" || status === "trialing";
        await applyEntitlement(
          accountId,
          entitled ? tier : "operator",
          entitled ? seats : 1,
          entitled ? periodEnd : null,
        );
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object;
        const subscriptionId=invoice.parent?.subscription_details?.subscription ?? invoice.subscription;
        if (typeof subscriptionId==='string') {
          if(!STRIPE_SECRET_KEY)throw new Error('Cannot reconcile invoice subscription.');
          const response=await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,{
            headers:{Authorization:`Bearer ${STRIPE_SECRET_KEY}`},signal:AbortSignal.timeout(10000),
          });
          if(!response.ok)throw new Error('Could not reconcile current subscription.');
          const subscription=await response.json();
          if (["issuer_watch", "rippling_api"].includes(subscription.metadata?.product)) break;
          if (subscription.metadata?.product === "verified_issuer") {
            if (event.type === "invoice.paid") await recordVerifiedInvoice(invoice, subscription);
            break;
          }
          const {error}=await db.from('subscriptions').update({
            status:subscription.status,current_period_end:resolvePeriodEnd(subscription),
            updated_at:new Date().toISOString(),
          }).eq('stripe_subscription_id',subscriptionId);
          if(error)throw error;
        }
        break;
      }

      default:
        break;
    }
  } catch (error) {
    console.error("webhook handling failed", event.type, error);
    // 500 asks Stripe to retry rather than silently dropping the event.
    return new Response("Handler error", { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { "Content-Type": "application/json" },
  });
});
