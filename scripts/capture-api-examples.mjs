#!/usr/bin/env node
/*
 * Records one real response per API product for the catalogue at
 * /marketplace/, from XRPL Mainnet, through NOSHASHI's own handlers.
 *
 *   node scripts/build-site.mjs && node scripts/dev-site.mjs &   # serves /api/*
 *   node scripts/capture-api-examples.mjs                         # writes data/api-examples.json
 *
 * Nothing here is invented. Each example keeps the request that produced
 * it, the validated ledger index it was read at, the time it was captured
 * and its SHA-256 receipt digest. Long arrays are shortened so the page
 * stays readable, and the page says so: the shortened excerpt is not
 * meant to verify against the receipt; the live request is.
 *
 * Run it again whenever a response schema changes. If an endpoint fails,
 * the previous recording is kept rather than replaced with nothing.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data/api-examples.json");
const BASE = (process.env.API_BASE || "http://localhost:4321").replace(/\/+$/, "");

const RLUSD = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const RLUSD_HEX = "524C555344000000000000000000000000000000";

// One request per product. Public, well-known accounts only.
export const REQUESTS = {
  "policy-decision": { method: "POST", path: "/api/v1/policy/decide", body: { account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", amount_xrp: 1, profile: "d-retail" } },
  "payment-assurance": "/api/v1/destination-preflight?account=rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B",
  "issuer-risk": `/api/v1/asset-risk?issuer=${RLUSD}&currency=${RLUSD_HEX}&amount=10000`,
  liquidity: "/api/v1/stablecoin/depth?coin=rlusd",
  "audit-evidence": "/api/v1/stablecoin/controls?coin=rlusd",
  stablecoins: "/api/v1/stablecoin/compare",
};

/** Shortens a response for display: arrays to three items, long strings to 160 characters. */
export function excerpt(value, depth = 0) {
  if (Array.isArray(value)) {
    const head = value.slice(0, 3).map((v) => excerpt(v, depth + 1));
    return value.length > 3 ? [...head, `… ${value.length - 3} more`] : head;
  }
  if (value && typeof value === "object") {
    if (depth > 4) return "{…}";
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, excerpt(v, depth + 1)]));
  }
  if (typeof value === "string" && value.length > 160) return `${value.slice(0, 157)}…`;
  return value;
}

/** The validated ledger a response was read at, wherever its schema keeps it. */
export function ledgerOf(body) {
  return body?.ledger_index ?? body?.ledger?.index ?? body?.ledgers?.liquidity ?? body?.ledgers?.issuer_controls ?? null;
}

async function main() {
  let previous = {};
  try { previous = JSON.parse(await readFile(OUT, "utf8")).examples ?? {}; } catch { /* first run */ }
  const examples = { ...previous };
  const only = process.argv.find(arg => arg.startsWith("--only="))?.slice(7);
  if (only && !Object.hasOwn(REQUESTS, only)) throw new Error("Unknown API example ID");
  for (const [id, request] of Object.entries(REQUESTS).filter(([id]) => !only || id === only)) {
    try {
      const spec = typeof request === "string" ? { method: "GET", path: request } : request;
      const res = await fetch(BASE + spec.path, { method: spec.method, headers: { Accept: "application/json", ...(spec.body ? { "Content-Type": "application/json" } : {}) }, ...(spec.body ? { body: JSON.stringify(spec.body) } : {}) });
      const body = await res.json();
      if (!res.ok || !ledgerOf(body) || !body?.receipt?.digest) throw new Error(`HTTP ${res.status} ${body?.error ?? "no receipt"}`);
      examples[id] = {
        request: `${spec.method} ${spec.path}`,
        ...(spec.body ? { request_body: spec.body, response: body } : {}),
        captured_at: new Date().toISOString(),
        ledger_index: ledgerOf(body),
        receipt_digest: body.receipt.digest,
        excerpt: excerpt(body),
      };
      console.log(`[examples] ${id}: ledger ${examples[id].ledger_index}`);
    } catch (error) {
      console.log(`[examples] ${id}: kept previous recording (${error.message})`);
    }
  }
  await writeFile(OUT, JSON.stringify({ network: "XRPL Mainnet", examples }, null, 2) + "\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
