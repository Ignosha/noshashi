import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { FAMILIES } from "../scripts/build-marketplace.mjs";
import { excerpt, ledgerOf } from "../scripts/capture-api-examples.mjs";

const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const rewrites = new Set(vercel.rewrites.map((r) => r.source));
const workbench = readFileSync(new URL("../scripts/build-marketplace.mjs", import.meta.url), "utf8");

/** An endpoint is live if vercel.json routes it or a function file answers it directly. */
function routed(path) {
  if (rewrites.has(path)) return true;
  const file = new URL(`../api/${path.replace(/^\/api\//, "")}.js`, import.meta.url);
  return existsSync(file);
}

describe("API catalogue", () => {
  it("lists the six products the platform sells", () => {
    expect(FAMILIES.map((f) => f.id)).toEqual(["payment-assurance", "issuer-risk", "liquidity", "policy-decision", "audit-evidence", "stablecoins"]);
  });

  it("only calls an API operational when every endpoint it lists is routed today", () => {
    for (const family of FAMILIES.filter((f) => f.status === "operational")) {
      expect(family.endpoints.length, family.id).toBeGreaterThan(0);
      for (const [endpoint] of family.endpoints) {
        const match = endpoint.match(/^(GET|POST) (\/api\/\S+)$/);
        if (!match) continue; // a described capability ("Every operational response", a report), not an endpoint
        expect(routed(match[2]), `${family.id}: ${endpoint}`).toBe(true);
      }
    }
  });

  it("offers the shared-engine Policy Decision endpoint without claiming custom policy adapters", () => {
    const policy = FAMILIES.find((f) => f.id === "policy-decision");
    expect(policy.status).toBe("operational");
    expect(policy.endpoints[0][0]).toBe("POST /api/v1/policy/decide");
    expect(policy.today).toContain("remain planned");
    expect(policy.pricing).toContain("Free");
  });

  it("states authentication, limits, pricing and documentation for every product", () => {
    for (const f of FAMILIES) for (const key of ["auth", "limits", "pricing", "docs", "who", "job"]) expect(f[key], `${f.id}.${key}`).toBeTruthy();
  });

  it("only offers Try for tools the live workbench can run", () => {
    for (const f of FAMILIES) for (const [, , , go] of f.endpoints) {
      if (go.tool) expect(workbench.includes(`tool: "${go.tool}"`), `${f.id}: ${go.tool}`).toBe(true);
    }
  });
});

describe("recorded API examples", () => {
  it("shortens arrays and long strings, and says how much it cut", () => {
    const out = excerpt({ rows: [1, 2, 3, 4, 5], note: "x".repeat(200) });
    expect(out.rows).toEqual([1, 2, 3, "… 2 more"]);
    expect(out.note.length).toBe(158);
  });

  it("finds the validated ledger in each response schema", () => {
    expect(ledgerOf({ ledger_index: 5 })).toBe(5);
    expect(ledgerOf({ ledger: { index: 6 } })).toBe(6);
    expect(ledgerOf({ ledgers: { liquidity: 7 } })).toBe(7);
    expect(ledgerOf({})).toBe(null);
  });

  it("keeps a receipt digest and a mainnet ledger for every recording", () => {
    const { examples } = JSON.parse(readFileSync(new URL("../data/api-examples.json", import.meta.url), "utf8"));
    for (const [id, ex] of Object.entries(examples)) {
      expect(ex.receipt_digest, id).toMatch(/^[0-9A-F]{64}$/);
      expect(ex.ledger_index, id).toBeGreaterThan(100_000_000);
      expect(ex.request, id).toMatch(/^(GET|POST) \/api\//);
    }
  });
});
