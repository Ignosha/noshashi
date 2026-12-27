import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

import handler from "../api/create-checkout-session.js";

/**
 * The website's own checkout endpoint.
 *
 * These exist because every defect they cover was live and silent. The
 * page sold Pro "per seat / month" while the endpoint posted a literal
 * quantity of 1; it rendered an annual figure the endpoint could not
 * charge; it sent no metadata, so the webhook that keys entitlements off
 * `metadata.account_id` dropped the event and a completed payment
 * provisioned nothing; and it invited a promotion code on every session,
 * which is how an internal test coupon took $749 to $0.50.
 *
 * None of that failed anything. It all returned 200.
 */

const MONTHLY = "price_1U6U1eGSxPXLjUKIGnORqp43";
const ANNUAL = "price_1UHV60GSxPXLjUKIytehVDNd";

/**
 * Not a key, and deliberately not written as one.
 *
 * `isConfigured` only checks the shape of STRIPE_SECRET_KEY, so any
 * correctly-shaped string exercises the handler. Spelling it out as a
 * literal makes GitHub's push protection reject the whole branch as a
 * leaked Stripe test key, which is a false positive that still costs a
 * push. Assembling it keeps the shape and leaves nothing to match.
 */
const FAKE_KEY = ["sk", "test", "0".repeat(24)].join("_");

/** Captures the form Stripe would have received. */
let sent;

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    redirect(code, url) {
      this.statusCode = code;
      this.body = url;
      return this;
    },
  };
  return res;
}

function post(body, { accept = "application/json" } = {}) {
  return {
    method: "POST",
    headers: { accept, host: "noshashi.app", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250) + 1}` },
    body,
  };
}

/** The parsed body of the single Stripe call the handler made. */
function stripeForm() {
  return Object.fromEntries(new URLSearchParams(sent));
}

beforeEach(() => {
  sent = undefined;
  process.env.STRIPE_SECRET_KEY = FAKE_KEY;
  // The tests below exercise checkout itself, so the owner's switch is on.
  // "self-serve checkout is the owner's decision" covers it being off.
  process.env.SELF_SERVE_CHECKOUT = "true";
  delete process.env.STRIPE_ALLOW_PROMOTION_CODES;
  delete process.env.STRIPE_PRO_PRICE_ID;
  delete process.env.STRIPE_PRO_ANNUAL_PRICE_ID;

  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, init) => {
      sent = init.body.toString();
      return {
        ok: true,
        status: 200,
        json: async () => ({ url: "https://checkout.stripe.com/c/pay/test" }),
      };
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("self-serve checkout is the owner's decision", () => {
  it("opens no Stripe session for Pro unless SELF_SERVE_CHECKOUT is true", async () => {
    delete process.env.SELF_SERVE_CHECKOUT;
    const res = mockRes();
    await handler(post({ seats: 2 }), res);
    expect(res.statusCode).toBe(503);
    expect(res.body.reason).toBe("checkout_paused");
    expect(res.body.error).toContain("/contact/");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("treats anything other than the exact string true as off", async () => {
    for (const value of ["1", "TRUE", "yes", ""]) {
      process.env.SELF_SERVE_CHECKOUT = value;
      const res = mockRes();
      await handler(post({ seats: 1 }), res);
      expect(res.statusCode).toBe(503);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("pauses the evidence report, Verified Issuer and Issuer Watch too", async () => {
    delete process.env.SELF_SERVE_CHECKOUT;
    for (const product of ["evidence-report", "verified-issuer", "issuer-watch"]) {
      const res = mockRes();
      await handler(post({ product }), res);
      expect(res.statusCode).toBe(503);
      expect(res.body.reason).toBe("checkout_paused");
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows a readable page to the no-script form", async () => {
    delete process.env.SELF_SERVE_CHECKOUT;
    const res = mockRes();
    await handler(post("seats=1&cadence=monthly", { accept: "text/html" }), res);
    expect(res.statusCode).toBe(503);
    expect(String(res.body)).toContain("Card checkout on this site is paused");
  });
});

describe("seats are what the buyer asked for", () => {
  it("bills the seat count it was given, not one", async () => {
    const res = mockRes();
    await handler(post({ seats: 4 }), res);
    expect(res.statusCode).toBe(200);
    expect(stripeForm()["line_items[0][quantity]"]).toBe("4");
  });

  it("defaults to a single seat when none is stated", async () => {
    const res = mockRes();
    await handler(post({}), res);
    expect(stripeForm()["line_items[0][quantity]"]).toBe("1");
  });

  it("refuses a free subscription dressed up as zero seats", async () => {
    const res = mockRes();
    await handler(post({ seats: 0 }), res);
    expect(stripeForm()["line_items[0][quantity]"]).toBe("1");
  });

  it("refuses an invoice nobody could pay", async () => {
    const res = mockRes();
    await handler(post({ seats: 1e9 }), res);
    expect(stripeForm()["line_items[0][quantity]"]).toBe("500");
  });

  it("ignores a seat count that is not a number", async () => {
    const res = mockRes();
    await handler(post({ seats: "four" }), res);
    expect(stripeForm()["line_items[0][quantity]"]).toBe("1");
  });

  it("lets the buyer correct the count on Stripe's own page", async () => {
    const res = mockRes();
    await handler(post({ seats: 2 }), res);
    expect(stripeForm()["line_items[0][adjustable_quantity][enabled]"]).toBe("true");
  });
});

describe("the billing period is the one that was chosen", () => {
  it("charges the monthly price by default", async () => {
    const res = mockRes();
    await handler(post({}), res);
    expect(stripeForm()["line_items[0][price]"]).toBe(MONTHLY);
  });

  it("charges the annual price when annual was chosen", async () => {
    const res = mockRes();
    await handler(post({ cadence: "annual" }), res);
    expect(stripeForm()["line_items[0][price]"]).toBe(ANNUAL);
  });

  it("treats an unknown period as monthly rather than guessing", async () => {
    const res = mockRes();
    await handler(post({ cadence: "weekly" }), res);
    expect(stripeForm()["line_items[0][price]"]).toBe(MONTHLY);
  });

  it("reads both prices from the environment when set", async () => {
    process.env.STRIPE_PRO_ANNUAL_PRICE_ID = "price_test_annual";
    const res = mockRes();
    await handler(post({ cadence: "annual" }), res);
    expect(stripeForm()["line_items[0][price]"]).toBe("price_test_annual");
  });
});

describe("the payment can be attached to somebody", () => {
  it("names the tier the webhook has to write", async () => {
    const res = mockRes();
    await handler(post({ seats: 1 }), res);
    const form = stripeForm();
    expect(form["subscription_data[metadata][tier]"]).toBe("desk");
    expect(form["metadata[tier]"]).toBe("desk");
  });

  it("records which period was bought", async () => {
    const res = mockRes();
    await handler(post({ cadence: "annual" }), res);
    expect(stripeForm()["subscription_data[metadata][cadence]"]).toBe("annual");
  });
});

describe("discounts are a decision, not a default", () => {
  it("does not invite a promotion code", async () => {
    const res = mockRes();
    await handler(post({}), res);
    expect(stripeForm().allow_promotion_codes).toBe("false");
  });

  it("invites one only when the deployment says so", async () => {
    process.env.STRIPE_ALLOW_PROMOTION_CODES = "true";
    const res = mockRes();
    await handler(post({}), res);
    expect(stripeForm().allow_promotion_codes).toBe("true");
  });
});

describe("the no-script form still works", () => {
  it("accepts form-encoded fields and redirects", async () => {
    const res = mockRes();
    await handler(post("seats=3&cadence=annual", { accept: "text/html" }), res);
    const form = stripeForm();
    expect(form["line_items[0][quantity]"]).toBe("3");
    expect(form["line_items[0][price]"]).toBe(ANNUAL);
    expect(res.statusCode).toBe(303);
  });
});

describe("the Ledger Evidence Report", () => {
  const ISSUER = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
  const WALLET = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
  const report = (fields) => post({ product: "evidence-report", ...fields });

  it("charges the fixed price once, whatever the form says", async () => {
    const res = mockRes();
    await handler(report({ issuers: ISSUER, seats: 40, unit_amount: 1, price: "price_x" }), res);
    expect(res.statusCode).toBe(200);
    const form = stripeForm();
    expect(form.mode).toBe("payment");
    expect(form["line_items[0][price_data][unit_amount]"]).toBe("250000");
    expect(form["line_items[0][price_data][currency]"]).toBe("usd");
    expect(form["line_items[0][quantity]"]).toBe("1");
    expect(form["line_items[0][price]"]).toBeUndefined();
  });

  it("carries the scope to the session, the payment and the invoice", async () => {
    const res = mockRes();
    await handler(report({ organization: "Acme Treasury", issuers: ISSUER, wallets: `${WALLET}\n${ISSUER}`, books: `USD.${WALLET}`, period_end: "2026-09-30" }), res);
    const form = stripeForm();
    expect(form["metadata[product]"]).toBe("evidence_report");
    expect(form["metadata[wallets]"]).toBe(`${WALLET},${ISSUER}`);
    expect(form["payment_intent_data[metadata][books]"]).toBe(`USD.${WALLET}`);
    expect(form["invoice_creation[invoice_data][metadata][period_end]"]).toBe("2026-09-30");
    expect(form["invoice_creation[enabled]"]).toBe("true");
    expect(form.success_url).toContain("/evidence-report/ordered/");
    expect(form["subscription_data[metadata][tier]"]).toBeUndefined();
  });

  it("refuses a report with nothing to cover", async () => {
    const res = mockRes();
    await handler(report({ books: `USD.${WALLET}` }), res);
    expect(res.statusCode).toBe(400);
    expect(sent).toBeUndefined();
  });

  it("refuses something that is not an address", async () => {
    const res = mockRes();
    await handler(report({ wallets: "not-an-address" }), res);
    expect(res.statusCode).toBe(400);
    expect(sent).toBeUndefined();
  });

  it("refuses a scope larger than one report", async () => {
    const res = mockRes();
    await handler(report({ issuers: [ISSUER, WALLET, "rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq", "rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz"].join(",") }), res);
    expect(res.statusCode).toBe(400);
  });

  it("charges each tier its own price, and refuses a tier that does not exist", async () => {
    for (const [tier, cents] of [["standard", "250000"], ["quarterly", "750000"], ["audit", "1500000"]]) {
      const res = mockRes();
      await handler(report({ tier, wallets: WALLET }), res);
      expect(res.statusCode).toBe(200);
      expect(stripeForm()["line_items[0][price_data][unit_amount]"]).toBe(cents);
      expect(stripeForm()["metadata[tier]"]).toBe(tier);
    }
    sent = undefined;
    const res = mockRes();
    await handler(report({ tier: "platinum", wallets: WALLET }), res);
    expect(res.statusCode).toBe(400);
    expect(sent).toBeUndefined();
  });

  it("offers the test tier only when the owner's address is configured, and locks the receipt to it", async () => {
    let res = mockRes();
    await handler(report({ tier: "test", wallets: WALLET }), res);
    expect(res.statusCode).toBe(400);
    expect(sent).toBeUndefined();

    process.env.EVIDENCE_TEST_EMAIL = "owner@example.com";
    try {
      res = mockRes();
      await handler(report({ tier: "test", wallets: WALLET }), res);
      expect(res.statusCode).toBe(200);
      expect(stripeForm()["line_items[0][price_data][unit_amount]"]).toBe("100");
      expect(stripeForm().allow_promotion_codes).toBe("true");
      expect(stripeForm().customer_email).toBe("owner@example.com");
    } finally {
      delete process.env.EVIDENCE_TEST_EMAIL;
    }
  });

  it("states the terms of sale at the point of payment", async () => {
    const res = mockRes();
    await handler(report({ wallets: WALLET }), res);
    expect(stripeForm()["custom_text[submit][message]"]).toContain("noshashi.app/legal/report-terms");
    expect(stripeForm().customer_email).toBeUndefined();
    // Promotion codes stay off for every tier that is sold.
    expect(stripeForm().allow_promotion_codes).toBe("false");
  });

  it("gives Audit support its larger scope", async () => {
    const six = ["rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq", "rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz", ISSUER, WALLET].join(",");
    const res = mockRes();
    await handler(report({ tier: "audit", issuers: six }), res);
    expect(res.statusCode).toBe(200);
  });

  it("holds the Issuer check to one issuer and charges $950", async () => {
    let res = mockRes();
    await handler(report({ tier: "issuer", issuers: [ISSUER, "rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq"].join(",") }), res);
    expect(res.statusCode).toBe(400);
    expect(sent).toBeUndefined();
    res = mockRes();
    await handler(report({ tier: "issuer", issuers: ISSUER, wallets: WALLET }), res);
    expect(res.statusCode).toBe(200);
    expect(stripeForm()["line_items[0][price_data][unit_amount]"]).toBe("95000");
    expect(stripeForm().allow_promotion_codes).toBe("false");
  });

  it("refuses a malformed order book or period end", async () => {
    for (const fields of [{ wallets: WALLET, books: "XRP." + ISSUER }, { wallets: WALLET, books: "USD" }, { wallets: WALLET, period_end: "30/09/2026" }]) {
      const res = mockRes();
      await handler(report(fields), res);
      expect(res.statusCode).toBe(400);
    }
    expect(sent).toBeUndefined();
  });
});

describe("Rippling marketplace checkout", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("RIPPLING_SUBSCRIPTION_SECRET", "af".repeat(32));
  });
  afterEach(() => vi.unstubAllEnvs());

  it("keeps checkout closed until explicitly enabled", async () => {
    vi.stubEnv("RIPPLING_CARD_CHECKOUT", "false");
    const res = mockRes();
    await handler(post({ product: "rippling-api", plan: "starter" }), res);
    expect(res.statusCode).toBe(503);
    expect(res.body.reason).toBe("rippling_invoice_only");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses the published plan price and isolates the purchase from app entitlements", async () => {
    vi.stubEnv("RIPPLING_CARD_CHECKOUT", "true");
    const res = mockRes();
    await handler(post({ product: "rippling-api", plan: "starter", sandbox: true, seats: 15, price: 1 }), res);
    expect(res.statusCode).toBe(200);
    expect(stripeForm()).toMatchObject({
      mode: "subscription",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][unit_amount]": "29900",
      "line_items[0][price_data][recurring][interval]": "month",
      "metadata[product]": "rippling_api",
      "subscription_data[metadata][product]": "rippling_api",
      "subscription_data[metadata][rippling_plan]": "starter",
    });
    expect(stripeForm()).not.toHaveProperty("metadata[tier]");
  });

  it("rejects unknown plans without falling back to Pro", async () => {
    vi.stubEnv("RIPPLING_CARD_CHECKOUT", "true");
    const res = mockRes();
    await handler(post({ product: "rippling-api", plan: "__proto__" }), res);
    expect(res.statusCode).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not advertise test-mode checkout to shoppers", async () => {
    vi.stubEnv("RIPPLING_CARD_CHECKOUT", "true");
    const res = mockRes();
    await handler({ method: "GET", query: { product: "rippling-api" } }, res);
    expect(res.body).toEqual({ cardCheckout: false, sandboxCheckout: true });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("never allows a live Stripe key on a preview checkout", async () => {
    vi.stubEnv("RIPPLING_CARD_CHECKOUT", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", FAKE_KEY.replace("_test_", "_live_"));
    for (const sandbox of [false, true]) {
      const res = mockRes();
      await handler(post({ product: "rippling-api", plan: "starter", sandbox }), res);
      expect(res.statusCode).toBe(503);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("requires sandbox requests to opt in and refuses them in production", async () => {
    vi.stubEnv("RIPPLING_CARD_CHECKOUT", "true");
    const preview = mockRes();
    await handler(post({ product: "rippling-api", plan: "starter" }), preview);
    expect(preview.statusCode).toBe(503);

    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("STRIPE_SECRET_KEY", FAKE_KEY.replace("_test_", "_live_"));
    const production = mockRes();
    await handler(post({ product: "rippling-api", plan: "starter", sandbox: true }), production);
    expect(production.statusCode).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Stablecoin Desk checkout", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("STABLECOIN_SUBSCRIPTION_SECRET", "cd".repeat(32));
  });
  afterEach(() => vi.unstubAllEnvs());

  it("stays closed until switched on, then charges the published price", async () => {
    vi.stubEnv("STABLECOIN_CARD_CHECKOUT", "false");
    const closed = mockRes();
    await handler(post({ product: "stablecoin-api", plan: "team", sandbox: true }), closed);
    expect(closed.statusCode).toBe(503);
    expect(closed.body.reason).toBe("stablecoin_invoice_only");
    expect(fetch).not.toHaveBeenCalled();

    vi.stubEnv("STABLECOIN_CARD_CHECKOUT", "true");
    const res = mockRes();
    await handler(post({ product: "stablecoin-api", plan: "team", sandbox: true, price: 1 }), res);
    expect(res.statusCode).toBe(200);
    expect(stripeForm()).toMatchObject({
      mode: "subscription",
      "line_items[0][price_data][unit_amount]": "125000",
      "metadata[product]": "stablecoin_api",
      "subscription_data[metadata][stablecoin_plan]": "team",
    });
    expect(stripeForm()).not.toHaveProperty("metadata[tier]");
  });

  it("sends marketplace buyers back to the marketplace, and only there when asked", async () => {
    vi.stubEnv("STABLECOIN_CARD_CHECKOUT", "true");
    await handler(post({ product: "stablecoin-api", plan: "builder", sandbox: true, from: "marketplace" }), mockRes());
    expect(stripeForm().success_url).toMatch(/\/marketplace\/\?checkout=stablecoin#claim=\{CHECKOUT_SESSION_ID\}$/);
    await handler(post({ product: "stablecoin-api", plan: "builder", sandbox: true, from: "https://evil.example" }), mockRes());
    expect(stripeForm().success_url).toMatch(/\/stablecoins\/\?checkout=submitted#claim=/);
  });

  it("rejects the free plan and unknown plans", async () => {
    vi.stubEnv("STABLECOIN_CARD_CHECKOUT", "true");
    for (const plan of ["free", "__proto__", "starter"]) {
      const res = mockRes();
      await handler(post({ product: "stablecoin-api", plan, sandbox: true }), res);
      expect(res.statusCode).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports availability without advertising test checkout as live", async () => {
    vi.stubEnv("STABLECOIN_CARD_CHECKOUT", "true");
    const res = mockRes();
    await handler({ method: "GET", query: { product: "stablecoin-api" } }, res);
    expect(res.body).toEqual({ cardCheckout: false, sandboxCheckout: true });
  });

  it("never issues a key for a session Stripe does not confirm as paid", async () => {
    vi.stubEnv("STABLECOIN_CARD_CHECKOUT", "true");
    const res = mockRes();
    await handler(post({ product: "stablecoin-key-claim", sessionId: "not-a-session" }), res);
    expect(res.statusCode).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
});
