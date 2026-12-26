import { afterEach, describe, expect, it, vi } from "vitest";
import handler, { listingCheckoutMode } from "../api/create-checkout-session.js";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function response() {
  return { statusCode: 0, body: null, setHeader() {}, status(n) { this.statusCode=n; return this; },
    json(body) { this.body=body; return this; } };
}
const valid = { product:"listing-review-checkout", tier:"listing", issuers:"rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" };
let client=1;
function request(body=valid, origin="https://preview.example") {
  return { method:"POST", headers:{accept:"application/json", origin, host:"preview.example",
    "x-forwarded-for":"192.0.2."+client++}, body };
}
function env3(environment, flag, key) {
  vi.stubEnv("VERCEL_ENV", environment); vi.stubEnv("EVIDENCE_LISTING_CHECKOUT", flag);
  vi.stubEnv("STRIPE_SECRET_KEY", key); vi.stubEnv("SELF_SERVE_CHECKOUT", "false");
}
describe("Listing Review self-serve checkout", () => {
  it("keeps test keys in preview and live keys in production", () => {
    const mode=(VERCEL_ENV,EVIDENCE_LISTING_CHECKOUT,STRIPE_SECRET_KEY)=>
      listingCheckoutMode({VERCEL_ENV,EVIDENCE_LISTING_CHECKOUT,STRIPE_SECRET_KEY});
    expect(mode("production","live","rk_live_example")).toBe("live");
    expect(mode("preview","test","rk_test_example")).toBe("test");
    expect(mode("preview","live","sk_live_example")).toBeNull();
    expect(mode("production","test","sk_test_example")).toBeNull();
    expect(mode("production","live","sk_live_placeholder")).toBeNull();
    expect(mode("production","","sk_live_example")).toBeNull();
  });
  it("does not reach Stripe when off, out of scope, or on the wrong origin", async () => {
    const outbound=vi.fn();vi.stubGlobal("fetch",outbound);
    env3("preview","","sk_test_example");
    const off=response();await handler(request({...valid,sandbox:true}),off);
    expect(off.statusCode).toBe(503);
    env3("preview","test","sk_test_example");
    const other=response();await handler(request({...valid,sandbox:true,tier:"standard"}),other);
    expect(other.statusCode).toBe(400);
    const badOrigin=response();await handler(request({...valid,sandbox:true},"https://example.org"),badOrigin);
    expect(badOrigin.statusCode).toBe(403);
    expect(outbound).not.toHaveBeenCalled();
  });
  it("in preview uses the sandbox and the server-set 750 USD price", async () => {
    env3("preview","test","rk_test_example");
    const outbound=vi.fn().mockResolvedValue({ok:true,json:async()=>({url:"https://checkout.stripe.com/c/pay/cs_test_example"})});
    vi.stubGlobal("fetch",outbound);
    const res=response();await handler(request({...valid,sandbox:true,amount:1}),res);
    expect(res.statusCode).toBe(200);
    expect(outbound).toHaveBeenCalledTimes(1);
    const [url,opts]=outbound.mock.calls[0];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(opts.headers.Authorization).toBe("Bearer rk_test_example");
    expect(opts.body.get("line_items[0][price_data][unit_amount]")).toBe("75000");
    expect(opts.body.get("metadata[tier]")).toBe("listing");
    expect(opts.body.get("metadata[product]")).toBe("evidence_report");
    expect(opts.body.get("allow_promotion_codes")).toBe("false");
    expect(opts.body.get("success_url")).toContain("https://preview.example/");
  });
});
