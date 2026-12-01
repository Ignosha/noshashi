import { expect, it, vi } from "vitest";
import { issuePilot, PILOT, pilotMode, pilotBankInstructions, pilotBalance } from "../api/_lib/pilot-order.js";
const env = { STRIPE_SECRET_KEY: "sk_test_example", VERCEL_ENV: "preview" };
function buyer() {
  return { company: "Example", signer: "Demo Buyer", email: "buyer@example.invalid", order: "01111111-2222-4333-8444-555555555555",
    started: Date.now(), version: PILOT.version, accepted: true, mode: "test" };
}
function response() {
  return { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
}
it("requires matching, explicit acceptance before writing any billing records", async () => {
  const request = vi.fn();
  for (const change of [{ accepted: false }, { version: "old" }, { started: 0 }, { mode: "live" }]) {
    const res = response();
    await issuePilot({ ...buyer(), ...change }, res, env, request);
    expect(res.code).toBeGreaterThanOrEqual(400);
  }
  expect(request).not.toHaveBeenCalled();
  expect(pilotMode({ VERCEL_ENV: "production", STRIPE_SECRET_KEY: "sk_live_x" })).toBe(null);
});
it("retries the same Stripe steps and binds accepted terms to a single payable invoice", async () => {
  const payload = buyer();
  const calls = [];
  let failed = false;
  const request = async (url, options) => {
    calls.push([url.split("/v1/")[1], options.headers["Idempotency-Key"], Object.fromEntries(options.body)]);
    if (url.endsWith("/invoiceitems") && !failed) { failed = true; return {ok:false}; }
    return { ok:true, json:async () => ({ id:url.endsWith("customers")?"cus_example":"in_example", created:123456,
      total:PILOT.amount, currency:"usd", hosted_invoice_url:"https://invoice.stripe.com/example", number:"DEMO-1" }) };
  };
  const first = response(), second = response();
  await issuePilot(payload, first, env, request);
  await issuePilot(payload, second, env, request);
  expect(first.code).toBe(502);
  expect(second.code).toBe(200);
  expect(calls.slice(0,3)).toEqual(calls.slice(3,6));
  expect(Object.entries(calls[1][2]).filter(([key]) => key.startsWith("metadata[agreement_")).map(([, chunk]) => chunk).join("")).toBe(second.body.agreement);
  expect(first.body.agreement).toBe(second.body.agreement);
  expect(calls[2][2]).toMatchObject({ invoice:"in_example", amount:"125000" });
  expect(calls[6][0]).toBe("invoices/in_example/finalize");
});

it("gates direct bank payments by mode and verified configuration", async () => {
  const live = { VERCEL_ENV: "production", PILOT_ORDERS_LIVE: "true", STRIPE_SECRET_KEY: "sk_live_example" };
  expect(pilotBankInstructions(live)).toBe(null);
  expect(pilotBankInstructions({...env, PILOT_VERIFIED_BANK_INSTRUCTIONS: "real instructions"})).toMatch(/Practice/);
  const request = vi.fn(), res = response();
  await issuePilot({...buyer(), mode:"live", paymentMethod:"bank"}, res, live, request);
  expect(res.code).toBe(400);
  expect(request).not.toHaveBeenCalled();
});
it("exposes only the matching order's current balance", async () => {
  const { order } = buyer();
  const request = async () => ({ ok:true, json:async () => ({ currency:"usd", status:"open", amount_remaining:60000, metadata:{order, product:"reconciliation_pilot"} }) });
  const res = response();
  await pilotBalance({order, invoiceId:"in_12345"}, res, env, request);
  expect(res.body).toEqual({status:"open", remaining:60000});
  await pilotBalance({order:order.replace("0111","1111"), invoiceId:"in_12345"}, res, env, request);
  expect(res.code).toBe(404);
});
