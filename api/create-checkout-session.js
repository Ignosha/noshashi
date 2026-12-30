/*
 * POST /api/create-checkout-session — start a Pro subscription, or, with
 * product=evidence-report, pay for a Ledger Evidence Report (by tier).
 *
 * What was wrong with this before, in the order it bites:
 *
 * 1. Every Stripe failure collapsed into `502 "Stripe could not create
 *    checkout."` — the same five words whether the key was from the
 *    wrong mode, the price had been archived, or the account was
 *    restricted. Stripe returns a precise `code` and `message` for all
 *    three and the handler threw them away, so the one signal that
 *    tells you which of them it is never reached anybody. Stripe's own
 *    error text is now logged in full and its `code` is returned to
 *    the caller.
 * 2. The price ID was a literal in source. Moving between Stripe test
 *    and live mode means a different price ID, so the literal could
 *    only ever be right in one of the two modes — and a live key with
 *    a test price fails with exactly the generic 502 above. It now
 *    reads STRIPE_PRO_PRICE_ID, keeping the literal as the default.
 * 3. `fetch` was unguarded: a network failure or a Stripe timeout threw
 *    out of the handler and became an unhandled 500 with a stack trace
 *    in the logs and nothing useful for the visitor.
 * 4. It only ever answered with a redirect, so the pricing page could
 *    not call it with `fetch` and show a real error — a failure just
 *    navigated the visitor to a blank error page.
 * 5. Quantity was the literal "1". The page sells Pro "per seat / month"
 *    and a seat is a person, so a four-person desk that bought here paid
 *    for one seat and the other three were free. Seats now come from the
 *    request, clamped server-side, and the Stripe page lets the buyer
 *    adjust them.
 * 6. The annual/monthly switch on the pricing page changed the rendered
 *    figures and nothing else: a visitor who chose "Annual prepay" and
 *    paid was put on the $749 *monthly* price. The cadence is now part
 *    of the request and selects a real annual price.
 * 7. The session carried no metadata, so `noshashi-stripe-webhook` —
 *    which keys entitlements off `metadata.account_id` — dropped the
 *    event and provisioned nothing. Somebody could pay $749 here and
 *    receive no entitlement at all. The tier and cadence now ride on the
 *    subscription, and the webhook resolves the account from the
 *    customer's email when no account id is present.
 * 8. `allow_promotion_codes` was unconditionally true, which is what let
 *    a one-off internal test coupon take a $749 subscription to $0.50.
 *    It is now off unless STRIPE_ALLOW_PROMOTION_CODES is set.
 *
 * `/api/stripe-status` reports which of these applies without exposing
 * the key.
 */

import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { issuePilot, pilotMode, pilotBankInstructions, pilotBalance } from "./_lib/pilot-order.js";
import { claimRipplingKey, ripplingBillingMode } from "./_lib/rippling-subscriptions.js";
import { RIPPLING_PLANS } from "./_lib/rippling-keys.js";
import { PAID_PLANS as STABLECOIN_PAID_PLANS, claimStablecoinKey, stablecoinCheckoutForm, stablecoinCheckoutMode } from "./_lib/stablecoin-subscriptions.js";
import { clientKey, take } from "./_lib/rate-limit.js";
import { EVIDENCE_TIERS, DEFAULT_TIER, tierOf, VERIFIED_MONTHLY_CENTS } from "./_lib/evidence-tiers.js";
import { CHECKOUT_PAUSED_MESSAGE, selfServeCheckoutEnabled } from "./_lib/checkout-switch.js";

/**
 * Pro, by billing period. Both are overridable by environment because a
 * test-mode key needs test-mode prices, and a price id is the one piece
 * of this that differs between the two modes.
 */
const DEFAULT_PRICE_IDS = {
  monthly: "price_1U6U1eGSxPXLjUKIGnORqp43",
  annual: "price_1UHV60GSxPXLjUKIytehVDNd",
};

/** A seat is a person. Nobody buys none, and 500 is well past a desk. */
const MIN_SEATS = 1;
const MAX_SEATS = 500;

function isConfigured(key) {
  return Boolean(key) && !key.includes("placeholder") && /^(?:sk|rk)_(test|live)_/.test(key);
}

/**
 * The body arrives as JSON from the pricing page's `fetch`, or as form
 * fields from the no-script `<form>` fallback. Vercel parses both into
 * `req.body`, but a body-less POST leaves it undefined.
 */
function readBody(req) {
  const body = req.body;
  if (!body) return {};
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return Object.fromEntries(new URLSearchParams(body));
    }
  }
  return body;
}

/**
 * Clamped server-side on purpose. The seat count decides the invoice, so
 * it is not something a posted form gets to be trusted about: a hand
 * -edited `seats=0` would otherwise be a free subscription, and a
 * `seats=1e9` an invoice nobody can pay.
 */
function readSeats(body) {
  const seats = Math.floor(Number(body.seats));
  if (!Number.isFinite(seats)) return MIN_SEATS;
  return Math.max(MIN_SEATS, Math.min(MAX_SEATS, seats));
}

function readCadence(body) {
  return String(body.cadence ?? "monthly") === "annual" ? "annual" : "monthly";
}

/**
 * The Ledger Evidence Report, in three tiers (api/_lib/evidence-tiers.js).
 * The report is built and emailed automatically once Stripe confirms the
 * payment (supabase/functions/noshashi-evidence-report). Its price comes
 * from the tier table here, never from the form, so a posted form cannot
 * name its own.
 */
const ADDRESS = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
/** A 3-character code, a longer code the report converts to hex, or 40 hex. */
const CURRENCY = /^([A-Za-z0-9]{3,20}|[0-9A-Fa-f]{40})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function list(value) {
  return [...new Set(String(value ?? "").split(/[\s,]+/).map((v) => v.trim()).filter(Boolean))];
}

/**
 * What the buyer wants covered, checked here because it ends up in
 * Stripe metadata (500 characters a value) and drives the automated
 * report. A report needs at least one issuer or one wallet: a book alone
 * is what /book-health/ already gives away.
 */
export function readReportScope(body) {
  const tier = tierOf(body.tier ?? DEFAULT_TIER);
  if (!tier || EVIDENCE_TIERS[tier].subscriptionOnly) return { error: "Choose Standard, Quarterly or Audit support." };
  const testEmail = String(process.env.EVIDENCE_TEST_EMAIL ?? "").trim();
  if (tier === "test" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) return { error: "Choose Standard, Quarterly or Audit support." };
  const limits = EVIDENCE_TIERS[tier].limits;
  const issuers = list(body.issuers);
  const wallets = list(body.wallets);
  const books = list(body.books);
  const periodEnd = String(body.period_end ?? "").trim();
  const organization = String(body.organization ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);

  if (!issuers.length && !wallets.length) return { error: "Name at least one issuing account or one wallet for the report to cover." };
  if (issuers.length > limits.issuers) return { error: `At most ${limits.issuers} issuing accounts on ${EVIDENCE_TIERS[tier].name}.` };
  if (wallets.length > limits.wallets) return { error: `At most ${limits.wallets} wallets per report.` };
  if (books.length > limits.books) return { error: `At most ${limits.books} order books on ${EVIDENCE_TIERS[tier].name}.` };
  const badAddress = [...issuers, ...wallets].find((a) => !ADDRESS.test(a));
  if (badAddress) return { error: `${badAddress.slice(0, 40)} is not an XRP Ledger classic address. They begin with r.` };
  for (const book of books) {
    const [currency, issuer, extra] = book.split(".");
    if (extra !== undefined || !CURRENCY.test(currency ?? "") || !ADDRESS.test(issuer ?? "") || currency.toUpperCase() === "XRP") {
      return { error: `Write each order book as CURRENCY.issuer, for example USD.rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B.` };
    }
  }
  if (periodEnd) {
    const day = new Date(`${periodEnd}T23:59:59Z`);
    if (!DATE.test(periodEnd) || Number.isNaN(day.getTime())) return { error: "Write the period end as YYYY-MM-DD." };
    if (day.getTime() < Date.parse("2013-01-01")) return { error: "The period end must be after the XRP Ledger's history begins." };
  }
  return { tier, issuers, wallets, books, periodEnd, organization, ...(tier === "test" ? { lockedEmail: testEmail } : {}) };
}

export function reportForm(scope, origin) {
  const tier = EVIDENCE_TIERS[scope.tier];
  const metadata = {
    product: "evidence_report",
    tier: scope.tier,
    issuers: scope.issuers.join(","),
    wallets: scope.wallets.join(","),
    books: scope.books.join(","),
    period_end: scope.periodEnd,
    organization: scope.organization,
    source: "noshashi.app",
  };
  const form = new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(tier.listCents ?? tier.cents),
    "line_items[0][price_data][product_data][name]": `NOSHASHI Ledger Evidence Report: ${tier.name}`,
    "line_items[0][price_data][product_data][description]":
      `${tier.summary} Read from validated XRP Ledger mainnet: issuer controls, who can move each wallet, and quoted versus funded order-book depth. Ledger-stamped, with the raw evidence, emailed automatically.`,
    success_url: `${origin}/evidence-report/ordered/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/evidence-report/`,
    // Institutions pay against an invoice and file it: Stripe issues one
    // for the payment, with the buyer's billing address and tax id on it.
    billing_address_collection: "required",
    "tax_id_collection[enabled]": "true",
    "invoice_creation[enabled]": "true",
    allow_promotion_codes: tier.promotionCodes || process.env.STRIPE_ALLOW_PROMOTION_CODES === "true" ? "true" : "false",
    "payment_intent_data[description]": `Ledger Evidence Report (${tier.name})${scope.organization ? ` for ${scope.organization}` : ""}`,
    "custom_text[submit][message]":
      "By paying you agree to NOSHASHI's Terms of Sale for the Ledger Evidence Report (noshashi.app/legal/report-terms). The report is a record of public XRP Ledger facts, not an audit opinion, valuation or legal advice.",
  });
  // The test tier's report can only ever go to the owner: Stripe shows a
  // prefilled customer_email as fixed, and the webhook delivers to it.
  if (scope.lockedEmail) form.set("customer_email", scope.lockedEmail);
  for (const [key, value] of Object.entries(metadata)) {
    if (!value) continue;
    // On the session for the webhook and the dashboard, on the payment
    // and the invoice so the scope travels with the money.
    form.set(`metadata[${key}]`, value);
    form.set(`payment_intent_data[metadata][${key}]`, value);
    form.set(`invoice_creation[invoice_data][metadata][${key}]`, value);
  }
  return form;
}

/**
 * The Verified Issuer subscription: $49 a month for one issuer. The
 * issuer is checked here because it rides in subscription metadata and
 * every month's report is built from it (the webhook turns each paid
 * invoice into one order of the "verified" tier).
 */
export function readVerifiedScope(body) {
  const issuer = String(body.issuer ?? "").trim();
  if (!ADDRESS.test(issuer)) return { error: "Enter your token's issuing account. It is an XRP Ledger address that begins with r." };
  const wallets = list(body.wallets);
  if (wallets.length > EVIDENCE_TIERS.verified.limits.wallets) return { error: `At most ${EVIDENCE_TIERS.verified.limits.wallets} team or treasury wallets.` };
  const bad = wallets.find((a) => !ADDRESS.test(a));
  if (bad) return { error: `${bad.slice(0, 40)} is not an XRP Ledger classic address. They begin with r.` };
  const currency = String(body.currency ?? "").trim();
  if (currency && (!CURRENCY.test(currency) || currency.toUpperCase() === "XRP")) return { error: "Write the token's currency code, for example SOLO." };
  const organization = String(body.organization ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
  return { issuer, wallets, books: currency ? [`${currency}.${issuer}`] : [], organization };
}

export function verifiedForm(scope, origin) {
  const metadata = {
    product: "verified_issuer",
    tier: "verified",
    issuers: scope.issuer,
    wallets: scope.wallets.join(","),
    books: scope.books.join(","),
    organization: scope.organization,
    source: "noshashi.app",
  };
  const form = new URLSearchParams({
    mode: "subscription",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(VERIFIED_MONTHLY_CENTS),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": "NOSHASHI Verified Issuer",
    success_url: `${origin}/verified/subscribed/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/verified/`,
    billing_address_collection: "auto",
    allow_promotion_codes: process.env.STRIPE_ALLOW_PROMOTION_CODES === "true" ? "true" : "false",
    "custom_text[submit][message]":
      "Cancel any time. Each month you receive a report read from the XRP Ledger. It is a record of public ledger facts, not an audit opinion, endorsement or advice. Terms: noshashi.app/legal/report-terms.",
  });
  for (const [key, value] of Object.entries(metadata)) {
    if (!value) continue;
    form.set(`metadata[${key}]`, value);
    // On the subscription, so every invoice it raises can be traced back
    // to the issuer and turned into that month's report.
    form.set(`subscription_data[metadata][${key}]`, value);
  }
  return form;
}

/** Issuer Watch: $19 a month to be emailed the moment one issuer's powers change. */
export const WATCH_MONTHLY_CENTS = 1_900;

export function readWatchScope(body) {
  const issuer = String(body.issuer ?? "").trim();
  if (!ADDRESS.test(issuer)) return { error: "Enter the token's issuing account. It is an XRP Ledger address that begins with r." };
  const label = String(body.label ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
  return { issuer, label };
}

export function watchForm(scope, origin) {
  const metadata = { product: "issuer_watch", issuer: scope.issuer, label: scope.label, source: "noshashi.app" };
  const form = new URLSearchParams({
    mode: "subscription",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(WATCH_MONTHLY_CENTS),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": "NOSHASHI Issuer Watch",
    success_url: `${origin}/watch/subscribed/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/watch/`,
    billing_address_collection: "auto",
    allow_promotion_codes: process.env.STRIPE_ALLOW_PROMOTION_CODES === "true" ? "true" : "false",
    "custom_text[submit][message]":
      "Cancel any time. You are emailed when this issuer changes a power on the XRP Ledger: freeze, clawback, approval, keys or fees. Facts read from the ledger, not advice.",
  });
  for (const [key, value] of Object.entries(metadata)) {
    if (!value) continue;
    form.set(`metadata[${key}]`, value);
    form.set(`subscription_data[metadata][${key}]`, value);
  }
  return form;
}

function ripplingCheckoutMode(env = process.env) {
  return env.RIPPLING_CARD_CHECKOUT === "true" ? ripplingBillingMode(env) : null;
}

// Separate preview-only evaluations never use production Checkout. The
// environment owner must explicitly configure an isolated Stripe test
// account and exact preview deployment. A production setting cannot enable it.
const SANDBOX_OWNER_EMAIL = "ignoshabuild@gmail.com";
function isolatedPreview(env = process.env) {
  return env.VERCEL_ENV === "preview" &&
    (env.EVIDENCE_LISTING_CHECKOUT === "test" || env.RIPPLING_CONSOLE_CHECKOUT === "test");
}
export function authorizedSandboxOperator(req, env = process.env) {
  const expected = String(env.NOSHASHI_SANDBOX_OPERATOR_TOKEN_SHA256 ?? "");
  const credential = /^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(String(req.headers?.authorization ?? ""));
  if (!/^[a-f0-9]{64}$/i.test(expected) || !credential) return false;
  const actual = createHash("sha256").update(credential[1], "utf8").digest();
  return timingSafeEqual(actual, Buffer.from(expected, "hex"));
}
export function sandboxCheckoutOrigin(product, env = process.env) {
  const flag = product === "listing" ? env.EVIDENCE_LISTING_CHECKOUT :
    product === "console" ? env.RIPPLING_CONSOLE_CHECKOUT : null;
  const key = String(env.STRIPE_SECRET_KEY ?? "");
  const explicitKey = String(env.NOSHASHI_ISOLATED_STRIPE_TEST_KEY ?? "");
  const host = String(env.VERCEL_URL ?? "");
  if (env.VERCEL_ENV !== "preview" || flag !== "test" || !/^[a-f0-9]{64}$/i.test(env.NOSHASHI_SANDBOX_OPERATOR_TOKEN_SHA256 ?? "") ||
      !/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(key) || key.includes("placeholder") ||
      key !== explicitKey || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.vercel\.app$/.test(host)) return null;
  if (product === "console" && (!/^sk_test_[A-Za-z0-9]+$/.test(key) || ripplingBillingMode(env) !== "test" ||
      !/^[a-f0-9]{64}$/i.test(env.NOSHASHI_ISOLATED_RIPPLING_SECRET ?? "") ||
      env.RIPPLING_SUBSCRIPTION_SECRET !== env.NOSHASHI_ISOLATED_RIPPLING_SECRET)) return null;
  return `https://${host}`;
}

function sandboxRequestMatches(req, origin) {
  return req.headers?.origin === origin && req.headers?.host === new URL(origin).host;
}

function ripplingForm(planId, origin, consoleReturn = false) {
  const plan = RIPPLING_PLANS[planId];
  const form = new URLSearchParams({
    mode: "subscription",
    "payment_method_types[0]": "card",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(plan.monthly_usd * 100),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": `NOSHASHI Rippling Exposure API · ${plan.label}`,
    "line_items[0][price_data][product_data][description]": `Scan up to ${plan.batch} XRPL wallets per request. Claim your API key after payment confirmation.`,
    "metadata[product]": "rippling_api",
    "metadata[rippling_plan]": planId,
    "subscription_data[metadata][product]": "rippling_api",
    "subscription_data[metadata][rippling_plan]": planId,
    "success_url": `${origin}${consoleReturn ? "/console/" : "/marketplace/"}?checkout=submitted#claim={CHECKOUT_SESSION_ID}`,
    "cancel_url": `${origin}${consoleReturn ? "/console/?sandbox=operator#rippling-batch" : "/marketplace/#plans"}`,
    "custom_text[submit][message]": "Billed monthly in USD. Return to NOSHASHI after checkout to claim your API key. For billing or cancellation, email institutions@noshashi.app.",
  });
  if (consoleReturn) { form.delete("payment_method_types[0]"); form.set("customer_email", SANDBOX_OWNER_EMAIL); }
  return form;
}

export default async function handler(req, res) {
  if (req.method === "GET" && req.query?.product === "listing-review-checkout") {
    res.setHeader("Cache-Control", "no-store");
    const origin = sandboxCheckoutOrigin("listing");
    return res.status(200).json({ cardCheckout: false, sandboxCheckout: Boolean(origin && req.headers?.host === new URL(origin).host && authorizedSandboxOperator(req)) });
  }
  if (req.method === "GET" && req.query?.product === "rippling-api" && req.query?.from === "console") {
    res.setHeader("Cache-Control", "no-store");
    const origin = sandboxCheckoutOrigin("console");
    const enabled = Boolean(origin && req.headers?.host === new URL(origin).host && authorizedSandboxOperator(req));
    return res.status(200).json({ cardCheckout: false, sandboxCheckout: enabled,
      plans: enabled ? Object.entries(RIPPLING_PLANS).filter(([, plan]) => plan.batch > 0).map(([id, plan]) => ({
        id, label: plan.label, monthlyUsd: plan.monthly_usd, issuerScans: plan.issuer_holders > 0,
      })) : [],
    });
  }
  if (req.method === "GET" && req.query?.product === "pilot-order") {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ mode: isolatedPreview() ? null : pilotMode(process.env), bankAvailable: !isolatedPreview() && Boolean(pilotBankInstructions(process.env)) });
  }
  if (req.method === "GET" && req.query?.product === "rippling-api") {
    res.setHeader("Cache-Control", "no-store");
    const mode = isolatedPreview() ? null : ripplingCheckoutMode();
    return res.status(200).json({ cardCheckout: mode === "live", sandboxCheckout: mode === "test" });
  }
  if (req.method === "GET" && req.query?.product === "stablecoin-api") {
    res.setHeader("Cache-Control", "no-store");
    const mode = isolatedPreview() ? null : stablecoinCheckoutMode();
    return res.status(200).json({ cardCheckout: mode === "live", sandboxCheckout: mode === "test" });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");

  // A browser form posts HTML and expects a redirect; the pricing page
  // calls with fetch and expects JSON it can show an error from.
  const wantsJson = String(req.headers.accept || "").includes("application/json");
  const fail = (status, message, extra = {}) =>
    wantsJson
      ? res.status(status).json({ error: message, ...extra })
      : res.status(status).send(
          `<!doctype html><meta charset="utf-8"><title>Checkout unavailable</title>` +
            `<body style="font:15px/1.6 system-ui;background:#0B0F14;color:#E6E8EB;padding:48px;max-width:46rem;margin:0 auto">` +
            `<h1 style="font-size:20px">Checkout could not start</h1><p>${message}</p>` +
            `<p><a style="color:#3A82F6" href="/marketplace/">Back to marketplace</a> · <a style="color:#3A82F6" href="/pricing/">Back to pricing</a> · ` +
            `<a style="color:#3A82F6" href="mailto:support@noshashi.app">support@noshashi.app</a></p></body>`
        );

  const limit = take(`checkout:${clientKey(req)}`, { limit: 10, windowMs: 60_000 });
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return fail(429, "Too many checkout attempts. Try again in a minute.");
  }

  const body = readBody(req);
  const isolatedProduct = body?.product === "listing-review-checkout" ||
    body?.from === "console" && ["rippling-api", "rippling-key-claim"].includes(body?.product);
  // An enabled isolated preview may not use any legacy marketplace, pilot,
  // stablecoin, subscription or payment path to bypass the owner gate.
  if (isolatedPreview() && !isolatedProduct) {
    return fail(503, "Only the authorized owner test route is available on this preview.", { reason: "isolated_preview_only" });
  }
  if (["pilot-order", "pilot-balance"].includes(body?.product)) {
    if (req.headers.origin !== `https://${req.headers.host}`) return fail(403, "Open the marketplace to place a pilot order.");
    return body.product === "pilot-balance" ? pilotBalance(body, res) : issuePilot(body, res);
  }
  const isRippling = body?.product === "rippling-api";
  const isClaim = body?.product === "rippling-key-claim";
  const isStablecoin = body?.product === "stablecoin-api";
  const isStablecoinClaim = body?.product === "stablecoin-key-claim";
  const isConsole = body?.from === "console" && (isRippling || isClaim);
  const consoleOrigin = isConsole ? sandboxCheckoutOrigin("console") : null;
  if (isConsole && (!consoleOrigin || body.sandbox !== true || !sandboxRequestMatches(req, consoleOrigin) || !authorizedSandboxOperator(req))) {
    return fail(503, "Console test checkout is unavailable. Request an invoice instead.", { reason: "console_test_only" });
  }
  const isListing = body?.product === "listing-review-checkout";
  const listingOrigin = isListing ? sandboxCheckoutOrigin("listing") : null;
  if (isListing && (!listingOrigin || body.sandbox !== true || !sandboxRequestMatches(req, listingOrigin) || !authorizedSandboxOperator(req))) {
    return fail(503, "Listing test checkout is unavailable. Request an invoice instead.", { reason: "listing_test_only" });
  }
  if ((isRippling || isClaim || isStablecoin || isStablecoinClaim) && req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) {
    return fail(403, "Open the marketplace to start checkout.");
  }

  if (isStablecoinClaim) {
    try {
      const claimed = await claimStablecoinKey(body.sessionId);
      if (!claimed) return fail(403, "A paid, active Stablecoin Desk subscription could not be confirmed.");
      return res.status(200).json(claimed);
    } catch {
      return fail(503, "Stripe verification is temporarily unavailable. Try again.");
    }
  }

  if (isClaim) {
    try {
      const claimed = await claimRipplingKey(body.sessionId, process.env, isConsole ? SANDBOX_OWNER_EMAIL : undefined);
      if (!claimed) return fail(403, "A paid, active Rippling subscription could not be confirmed.");
      return res.status(200).json(claimed);
    } catch {
      return fail(503, "Stripe verification is temporarily unavailable. Try again.");
    }
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!isConfigured(secretKey) && !(listingOrigin || consoleOrigin)) {
    return fail(
      503,
      "Card checkout is not configured on this deployment yet. Email support@noshashi.app and a subscription will be set up directly.",
      { reason: "stripe_not_configured" }
    );
  }

  const origin = (isRippling || isStablecoin) && process.env.VERCEL_ENV === "production"
    ? "https://www.noshashi.app"
    : process.env.PUBLIC_SITE_URL || `https://${req.headers.host}`;

  if (isListing) {
    if (body.tier !== "listing") return fail(400, "Choose Listing Review for test checkout.");
    const scope = readReportScope(body);
    if (scope.error) return fail(400, scope.error, { reason: "bad_scope" });
    if (scope.periodEnd && new Date(scope.periodEnd + "T00:00:00Z").toISOString().slice(0,10) !== scope.periodEnd) return fail(400, "Invalid period end.");
    const form = reportForm(scope, listingOrigin);
    form.set("allow_promotion_codes", "false");
    form.set("customer_email", SANDBOX_OWNER_EMAIL);
    form.set("cancel_url", `${listingOrigin}/evidence-report/?tier=listing&sandbox=operator`);
    // A preview return is not proof of delivery; no real invoice is created.
    form.delete("invoice_creation[enabled]");
    form.delete("tax_id_collection[enabled]");
    for (const name of [...form.keys()]) {
      if (name.startsWith("invoice_creation[")) form.delete(name);
    }
    form.set("success_url", `${listingOrigin}/evidence-report/?tier=listing&sandbox=returned`);
    return startCheckout(form, { product: "listing-review-checkout", sandbox: true });
  }

  if (isRippling) {
    if (!["starter", "desk", "institution"].includes(body.plan)) {
      return fail(400, "Select a Rippling Exposure API plan.");
    }
    const mode = isConsole ? "test" : ripplingCheckoutMode();
    if (!mode || (mode === "test") !== (body.sandbox === true)) {
      return fail(503, "Online checkout is unavailable. Request an invoice from the marketplace.", { reason: "rippling_invoice_only" });
    }
    return startCheckout(
      ripplingForm(body.plan, isConsole ? consoleOrigin : mode === "test" ? `https://${req.headers.host}` : origin, isConsole),
      { product: "rippling-api", plan: body.plan, ...(isConsole ? { sandbox: true } : {}) },
    );
  }

  if (isStablecoin) {
    if (!STABLECOIN_PAID_PLANS.includes(body.plan)) {
      return fail(400, "Select a Stablecoin Desk plan.");
    }
    const mode = stablecoinCheckoutMode();
    if (!mode || (mode === "test") !== (body.sandbox === true)) {
      return fail(503, "Online checkout is unavailable. Request an invoice instead.", { reason: "stablecoin_invoice_only" });
    }
    return startCheckout(
      stablecoinCheckoutForm(body.plan, mode === "test" ? `https://${req.headers.host}` : origin, body.from === "marketplace" ? "marketplace" : "stablecoins"),
      { product: "stablecoin-api", plan: body.plan },
    );
  }

  // Everything below is self-serve card checkout on the website: Pro, the
  // Ledger Evidence Report, Verified Issuer and Issuer Watch. It stays off
  // until the owner turns it on (api/_lib/checkout-switch.js); buyers are
  // sent a Payment Link or invoice instead (docs/BILLING.md).
  if (!selfServeCheckoutEnabled()) {
    return fail(503, CHECKOUT_PAUSED_MESSAGE, { reason: "checkout_paused" });
  }

  if (String(body.product ?? "") === "evidence-report") {
    const scope = readReportScope(body);
    if (scope.error) return fail(400, scope.error, { reason: "bad_scope" });
    return startCheckout(reportForm(scope, origin), { product: "evidence-report" });
  }

  if (String(body.product ?? "") === "verified-issuer") {
    const scope = readVerifiedScope(body);
    if (scope.error) return fail(400, scope.error, { reason: "bad_scope" });
    return startCheckout(verifiedForm(scope, origin), { product: "verified-issuer" });
  }

  if (String(body.product ?? "") === "issuer-watch") {
    const scope = readWatchScope(body);
    if (scope.error) return fail(400, scope.error, { reason: "bad_scope" });
    return startCheckout(watchForm(scope, origin), { product: "issuer-watch" });
  }

  const cadence = readCadence(body);
  const seats = readSeats(body);

  const priceId =
    cadence === "annual"
      ? process.env.STRIPE_PRO_ANNUAL_PRICE_ID || DEFAULT_PRICE_IDS.annual
      : process.env.STRIPE_PRO_PRICE_ID || DEFAULT_PRICE_IDS.monthly;

  const form = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": String(seats),
    // The buyer can still correct the seat count on Stripe's own page,
    // which is where they are when they realise they miscounted.
    "line_items[0][adjustable_quantity][enabled]": "true",
    "line_items[0][adjustable_quantity][minimum]": String(MIN_SEATS),
    "line_items[0][adjustable_quantity][maximum]": String(MAX_SEATS),
    success_url: `${origin}/billing/success/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/billing/cancelled/`,
    billing_address_collection: "auto",
    // Off by default. A discount should be a decision, not the standing
    // state of every checkout this site opens.
    allow_promotion_codes: process.env.STRIPE_ALLOW_PROMOTION_CODES === "true" ? "true" : "false",
    // The webhook reads the tier off the subscription to decide which
    // entitlements to write. Without it the payment lands and the buyer
    // is provisioned nothing.
    "subscription_data[metadata][tier]": "desk",
    "subscription_data[metadata][cadence]": cadence,
    "subscription_data[metadata][source]": "noshashi.app",
    "metadata[tier]": "desk",
    "metadata[cadence]": cadence,
  });

  return startCheckout(form, { priceId, cadence, seats });

  /** One Stripe call for every product this page sells. */
  async function startCheckout(form, context) {
    try {
      if (context.sandbox === true) {
        const suffix = [...randomBytes(8)].map(byte => String.fromCharCode(97 + byte % 26)).join("");
        form.set("integration_identifier", `noshashi_preview_${suffix}`);
      }
      const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          ...(context.sandbox === true ? { "Stripe-Version": "2026-12-16.endive" } : {}),
          // Stripe replays a retried request rather than double-charging.
          "Idempotency-Key": `noshashi-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        },
        body: form,
      });

      const session = await response.json().catch(() => ({}));

      if (!response.ok || !session.url) {
        const stripeError = session.error || {};
        // The whole point of this rewrite: the real reason goes to the
        // logs, where the operator can actually read it.
        console.error("[stripe] checkout session failed", {
          status: response.status,
          type: stripeError.type,
          code: stripeError.code,
          param: stripeError.param,
          message: stripeError.message,
          ...context,
        });

        const readable =
          stripeError.code === "resource_missing" && context.priceId
            ? "The configured Pro price does not exist on this Stripe account — most often a live key paired with a test-mode price ID. Set STRIPE_PRO_PRICE_ID (and STRIPE_PRO_ANNUAL_PRICE_ID) to prices from the same mode as STRIPE_SECRET_KEY."
            : stripeError.message ||
              "Stripe declined the checkout request. The error has been logged.";

        return fail(502, readable, { reason: stripeError.code || "stripe_error" });
      }

      if (context.sandbox === true) {
        // Never hand a browser a live or untrusted checkout URL.
        let checkoutUrl;
        try { checkoutUrl = new URL(session.url); } catch { return fail(502, "Invalid sandbox checkout response."); }
        if (session.livemode !== false || !/^cs_test_[A-Za-z0-9]{15,160}$/.test(session.id ?? "") ||
            checkoutUrl.origin !== "https://checkout.stripe.com" || checkoutUrl.username || checkoutUrl.password) {
          return fail(502, "Invalid sandbox checkout response.");
        }
      }
      if (wantsJson) return res.status(200).json({ url: session.url });
      return res.redirect(303, session.url);
    } catch (error) {
      console.error("[stripe] checkout request threw", error);
      return fail(504, "Stripe did not respond. Try again, or email support@noshashi.app.", {
        reason: "stripe_unreachable",
      });
    }
  }
}
