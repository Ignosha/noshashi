/*
 * Vercel's Hobby plan deploys at most twelve serverless functions, and a
 * deployment over the limit fails outright ("exceeded_serverless_functions_
 * per_deployment") rather than dropping one. Every .js file directly under
 * api/ is a function; api/_lib/ is not. Add a route to api/tools.js and a
 * rewrite in vercel.json instead of a new file.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

describe("serverless functions", () => {
  it("stays within the Hobby plan's twelve", () => {
    const functions = readdirSync("api").filter((f) => f.endsWith(".js"));
    expect(functions.length).toBeLessThanOrEqual(12);
  });

  it("rewrites every public tool URL to a route that exists", async () => {
    const { rewrites = [] } = JSON.parse(readFileSync("vercel.json", "utf8"));
    const tools = rewrites.filter((r) => r.destination.startsWith("/api/tools?tool="));
    expect(tools.map((r) => r.source).sort()).toEqual(["/api/badge", "/api/book", "/api/book-health", "/api/delivered", "/api/issuer-history", "/api/issuer-state", "/api/ledger-summary", "/api/mpt-authority", "/api/replay-check", "/api/rlusd", "/api/settlement-check", "/api/stellar/authority", "/api/stellar/withdrawal", "/api/terminal", "/api/treasury", "/api/v1/account-trustlines", "/api/v1/asset-risk", "/api/v1/deposit-triage", "/api/v1/destination-preflight", "/api/v1/domain-proof", "/api/v1/payment-receipt", "/api/v1/protect/sandbox", "/api/v1/rehearsals/sample", "/api/v1/rippling", "/api/v1/rippling/batch", "/api/v1/rippling/issuer", "/api/v1/signer-quorum", "/api/v1/stablecoin/compare", "/api/v1/stablecoin/controls", "/api/v1/stablecoin/crosschain", "/api/v1/stablecoin/depth", "/api/v1/stablecoin/events", "/api/v1/stablecoin/lookalikes", "/api/v1/stablecoin/payment", "/api/v1/stablecoin/preflight", "/api/v1/stablecoin/reconcile", "/api/v1/stablecoin/report", "/api/v1/stablecoin/statement", "/api/v1/stablecoin/supply-log", "/api/v1/ticket-capacity", "/api/v1/xrp-corridor/readiness", "/mcp", "/v1/verify-payment"]);
    const source = readFileSync("api/tools.js", "utf8");
    for (const r of tools) expect(source).toContain(r.destination.split("=")[1]);
  });
});
