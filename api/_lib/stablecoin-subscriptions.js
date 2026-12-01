import { createHmac, timingSafeEqual } from "node:crypto";
import { STABLECOIN_PLANS, stablecoinPlanFor } from "./stablecoin-keys.js";

/*
 * Stablecoin Desk keys issued automatically after card payment.
 *
 * A key is `nsh_stc_sub_<Stripe subscription id>.<HMAC>`. Nothing is stored:
 * the HMAC proves NOSHASHI issued the key for that subscription, and Stripe
 * says whether the subscription is still active and paid. A cancelled or
 * unpaid subscription stops working without anyone revoking anything.
 *
 * Keys issued by hand (STABLECOIN_API_KEYS) keep working alongside these.
 */

const PREFIX = "nsh_stc_sub_";
const SESSION_ID = /^cs_(?:test|live)_[A-Za-z0-9]{15,160}$/;
const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]{8,80}$/;
const PRODUCT = "stablecoin_api";
export const PAID_PLANS = Object.keys(STABLECOIN_PLANS).filter((id) => STABLECOIN_PLANS[id].monthly_usd > 0);

/** "live" or "test" when keys can be issued on this deployment, else null. */
export function stablecoinBillingMode(env = process.env) {
  if (!/^[a-f0-9]{64}$/i.test(env.STABLECOIN_SUBSCRIPTION_SECRET ?? "")) return null;
  const prefix = env.VERCEL_ENV === "production" ? "sk_live_" : "sk_test_";
  if (!env.STRIPE_SECRET_KEY?.startsWith(prefix)) return null;
  return prefix === "sk_live_" ? "live" : "test";
}

/** Card checkout is offered only when switched on and billing is configured. */
export function stablecoinCheckoutMode(env = process.env) {
  return env.STABLECOIN_CARD_CHECKOUT === "true" ? stablecoinBillingMode(env) : null;
}

function signature(subscriptionId, env) {
  return createHmac("sha256", Buffer.from(env.STABLECOIN_SUBSCRIPTION_SECRET, "hex"))
    .update(`noshashi:stablecoin:v1:${stablecoinBillingMode(env)}:${subscriptionId}`)
    .digest("base64url");
}

async function stripeRead(resource, env) {
  const response = await fetch(`https://api.stripe.com/v1/${resource}`, {
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
    signal: AbortSignal.timeout(5_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Stripe subscription verification unavailable");
  return response.json();
}

function activePlan(subscription, id, mode) {
  if (subscription?.id !== id || subscription.livemode !== (mode === "live") ||
      subscription.status !== "active" || subscription.latest_invoice?.status !== "paid" ||
      subscription.metadata?.product !== PRODUCT) return null;
  const plan = subscription.metadata.stablecoin_plan;
  return PAID_PLANS.includes(plan) ? plan : null;
}

/**
 * The Stripe Checkout form for one paid plan. Prices come from STABLECOIN_PLANS.
 * `from` is the page the buyer started on; they return there to see the key.
 */
export function stablecoinCheckoutForm(planId, origin, from = "stablecoins") {
  const back = from === "marketplace"
    ? { success: `${origin}/marketplace/?checkout=stablecoin#claim={CHECKOUT_SESSION_ID}`, cancel: `${origin}/marketplace/#stablecoin-plans` }
    : { success: `${origin}/stablecoins/?checkout=submitted#claim={CHECKOUT_SESSION_ID}`, cancel: `${origin}/stablecoins/#plans` };
  const plan = STABLECOIN_PLANS[planId];
  return new URLSearchParams({
    mode: "subscription",
    "payment_method_types[0]": "card",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(plan.monthly_usd * 100),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": `NOSHASHI Stablecoin Desk API · ${plan.label}`,
    "line_items[0][price_data][product_data][description]": `RLUSD and USDC on the XRP Ledger: ${plan.per_minute} calls a minute, reconciliation of up to ${plan.reconcile} payments a call, evidence reports and month-end holder statements. Your API key is shown after payment.`,
    "metadata[product]": PRODUCT,
    "metadata[stablecoin_plan]": planId,
    "subscription_data[metadata][product]": PRODUCT,
    "subscription_data[metadata][stablecoin_plan]": planId,
    success_url: back.success,
    cancel_url: back.cancel,
    "custom_text[submit][message]": "Billed monthly in USD. Your API key appears on the next page as soon as Stripe confirms payment. For billing or cancellation, email institutions@noshashi.app.",
  });
}

/** After checkout: the key for a paid, active subscription, or null. The same session always yields the same key. */
export async function claimStablecoinKey(sessionId, env = process.env) {
  const mode = stablecoinBillingMode(env);
  if (!mode || typeof sessionId !== "string" || !SESSION_ID.test(sessionId) ||
      !sessionId.startsWith(`cs_${mode}_`)) return null;
  const session = await stripeRead(`checkout/sessions/${sessionId}?expand[]=subscription.latest_invoice`, env);
  if (session?.id !== sessionId || session.livemode !== (mode === "live") ||
      session.status !== "complete" || session.payment_status !== "paid" ||
      session.mode !== "subscription" || session.metadata?.product !== PRODUCT) return null;
  const id = session.subscription?.id;
  if (!SUBSCRIPTION_ID.test(id ?? "")) return null;
  const plan = activePlan(session.subscription, id, mode);
  if (!plan || plan !== session.metadata.stablecoin_plan) return null;
  return { key: `${PREFIX}${id}.${signature(id, env)}`, plan };
}

// A subscription's state is re-read from Stripe at most once per CACHE_MS
// per warm instance, so a busy key does not cost a Stripe call per request.
const CACHE_MS = 5 * 60_000;
const verified = new Map();

/**
 * The plan for a request: "free" with no key, the plan of a valid key, or
 * null for a key that is not valid (or whose subscription is not active).
 */
export async function resolveStablecoinPlan(req, env = process.env, now = Date.now()) {
  const token = String(req.headers?.authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token.startsWith(PREFIX)) return stablecoinPlanFor(req, env);
  const mode = stablecoinBillingMode(env);
  const parts = token.slice(PREFIX.length).split(".");
  if (!mode || parts.length !== 2) return null;
  const [id, mac] = parts;
  if (!SUBSCRIPTION_ID.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(mac)) return null;
  if (!timingSafeEqual(Buffer.from(mac), Buffer.from(signature(id, env)))) return null;
  const hit = verified.get(id);
  if (hit && now - hit.at < CACHE_MS) return hit.plan;
  const plan = activePlan(await stripeRead(`subscriptions/${id}?expand[]=latest_invoice`, env), id, mode);
  if (verified.size > 1000) verified.clear();
  if (plan) verified.set(id, { plan, at: now });
  else verified.delete(id);
  return plan;
}

export function clearStablecoinPlanCache() { verified.clear(); }
