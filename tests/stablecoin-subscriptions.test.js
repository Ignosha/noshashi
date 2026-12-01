import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimStablecoinKey, resolveStablecoinPlan, stablecoinCheckoutForm, clearStablecoinPlanCache,
} from "../api/_lib/stablecoin-subscriptions.js";
import { controls, statement } from "../api/_lib/routes/stablecoin.js";

// Assembled rather than written out so push protection does not read it as a leaked key.
const env = {
  VERCEL_ENV: "preview",
  STRIPE_SECRET_KEY: ["sk", "test", "0".repeat(24)].join("_"),
  STABLECOIN_SUBSCRIPTION_SECRET: "cd".repeat(32),
};
const id = "sub_0123456789012345";
const sessionId = "cs_test_0123456789012345";
const subscription = {
  id, livemode: false, status: "active", latest_invoice: { status: "paid" },
  metadata: { product: "stablecoin_api", stablecoin_plan: "team" },
};
const session = {
  id: sessionId, livemode: false, status: "complete", payment_status: "paid", mode: "subscription",
  metadata: subscription.metadata, subscription,
};
const ok = (value) => ({ ok: true, status: 200, json: async () => value });

beforeEach(() => clearStablecoinPlanCache());
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("automatic Stablecoin Desk keys", () => {
  it("issues the same key for a paid session and stops honouring it when the subscription ends", async () => {
    const stripe = vi.fn(async () => ok(session));
    vi.stubGlobal("fetch", stripe);
    const issued = await claimStablecoinKey(sessionId, env);
    expect(issued.plan).toBe("team");
    expect(issued.key).toMatch(/^nsh_stc_sub_sub_0123456789012345\.[A-Za-z0-9_-]{43}$/);
    expect(await claimStablecoinKey(sessionId, env)).toEqual(issued);

    const req = { headers: { authorization: `Bearer ${issued.key}` } };
    stripe.mockResolvedValueOnce(ok(subscription));
    expect(await resolveStablecoinPlan(req, env, 0)).toBe("team");
    // Served from the cache inside five minutes: no further Stripe read.
    expect(await resolveStablecoinPlan(req, env, 60_000)).toBe("team");
    expect(stripe).toHaveBeenCalledTimes(3);
    // After the cache window Stripe is asked again, and a cancelled subscription is refused.
    stripe.mockResolvedValueOnce(ok({ ...subscription, status: "canceled" }));
    expect(await resolveStablecoinPlan(req, env, 10 * 60_000)).toBeNull();
  });

  it("refuses a forged or altered key without asking Stripe", async () => {
    const stripe = vi.fn(async () => ok(session));
    vi.stubGlobal("fetch", stripe);
    const { key } = await claimStablecoinKey(sessionId, env);
    stripe.mockClear();
    for (const bad of [`${key}x`, key.replace("0123", "9999"), "nsh_stc_sub_sub_0123456789012345." + "A".repeat(43)]) {
      expect(await resolveStablecoinPlan({ headers: { authorization: `Bearer ${bad}` } }, env)).toBeNull();
    }
    // A key signed for another product's secret is not a Stablecoin key.
    expect(await resolveStablecoinPlan({ headers: { authorization: `Bearer ${key}` } }, { ...env, STABLECOIN_SUBSCRIPTION_SECRET: "ef".repeat(32) })).toBeNull();
    expect(stripe).not.toHaveBeenCalled();
  });

  it("does not issue keys for unpaid sessions, other products or a mismatched plan", async () => {
    const stripe = vi.fn();
    vi.stubGlobal("fetch", stripe);
    for (const value of [
      { ...session, payment_status: "unpaid" },
      { ...session, subscription: { ...subscription, latest_invoice: { status: "open" } } },
      { ...session, metadata: { ...session.metadata, stablecoin_plan: "institution" } },
      { ...session, metadata: { product: "rippling_api", rippling_plan: "starter" } },
    ]) {
      stripe.mockResolvedValueOnce(ok(value));
      expect(await claimStablecoinKey(sessionId, env)).toBeNull();
    }
    // A live key on a preview, or a test session in production, never reaches Stripe.
    expect(await claimStablecoinKey(sessionId, { ...env, VERCEL_ENV: "production" })).toBeNull();
    expect(await claimStablecoinKey("cs_live_0123456789012345", env)).toBeNull();
    expect(stripe).toHaveBeenCalledTimes(4);
  });

  it("charges the published plan price and returns to the Stablecoin Desk to claim", () => {
    const form = Object.fromEntries(stablecoinCheckoutForm("builder", "https://www.noshashi.app"));
    expect(form).toMatchObject({
      mode: "subscription",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][unit_amount]": "29900",
      "line_items[0][price_data][recurring][interval]": "month",
      "metadata[product]": "stablecoin_api",
      "subscription_data[metadata][stablecoin_plan]": "builder",
      success_url: "https://www.noshashi.app/stablecoins/?checkout=submitted#claim={CHECKOUT_SESSION_ID}",
    });
  });

  it("returns a marketplace buyer to the marketplace to claim", () => {
    const form = Object.fromEntries(stablecoinCheckoutForm("team", "https://www.noshashi.app", "marketplace"));
    expect(form.success_url).toBe("https://www.noshashi.app/marketplace/?checkout=stablecoin#claim={CHECKOUT_SESSION_ID}");
    expect(form.cancel_url).toBe("https://www.noshashi.app/marketplace/#stablecoin-plans");
    expect(form["line_items[0][price_data][unit_amount]"]).toBe("125000");
  });

  it("lets an issued key into paid routes, and keeps hand-issued keys working", async () => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const stripe = vi.fn(async (url) => ok(String(url).includes("/checkout/") ? session : subscription));
    vi.stubGlobal("fetch", stripe);
    const { key } = await claimStablecoinKey(sessionId, env);
    const res = () => ({ headers: {}, setHeader(a, b) { this.headers[a] = b; }, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } });
    // Past the plan gate: an invalid account is a 400, not a 402.
    const a = res();
    await statement({ method: "GET", headers: { authorization: `Bearer ${key}` }, query: { asset: "rlusd", account: "x" } }, a);
    expect(a.code).toBe(400);
    const b = res();
    await statement({ method: "GET", headers: { authorization: `Bearer ${key}x` }, query: { asset: "rlusd" } }, b);
    expect(b.code).toBe(401);
    // Stripe down: the caller is told to retry, not that the key is invalid.
    clearStablecoinPlanCache();
    stripe.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    const c = res();
    await controls({ method: "GET", headers: { authorization: `Bearer ${key}` }, query: { asset: "rlusd" } }, c);
    expect(c.code).toBe(503);
  });
});
