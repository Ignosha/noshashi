/*
 * The Stablecoin Desk API. Read-only: nothing is signed or submitted.
 *
 * Free (12 calls a minute without a key):
 *   GET  /api/v1/stablecoin/controls?asset=rlusd
 *     What the issuer can do to a holder's balance and how many keys
 *     must agree.
 *   GET  /api/v1/stablecoin/depth?asset=rlusd
 *     How much of the coin can be exchanged for XRP on the ledger before
 *     the price moves 0.25%, 0.5%, 1%, 2% or 5%, AMM and order book.
 *   GET  /api/v1/stablecoin/payment?asset=rlusd&hash=…[&amount=…&destination=r…&tag=…]
 *     Whether one transaction paid an invoice in the real coin.
 *
 * Paid (Authorization: Bearer nsh_stc_…, plans in ../stablecoin-keys.js):
 *   POST /api/v1/stablecoin/reconcile
 *     {"asset":"rlusd","payments":[{"hash":"…","amount":"…","destination":"r…","tag":1,"reference":"INV-1"}]}
 *     Every payment checked, with totals, in one call.
 *   GET  /api/v1/stablecoin/report?asset=rlusd
 *     Controls, depth and supply pinned to one validated ledger, with a
 *     SHA-256 receipt: the record a treasury or auditor files.
 *
 * Every answer carries the ledger it read, the node that answered, its
 * limitations and a SHA-256 receipt over the canonical report.
 */

import { clientKey, take } from "../rate-limit.js";
import { queryOf } from "../query.js";
import { isValidClassicAddress } from "../classic-address.js";
import { receiptFor } from "../asset-risk-receipt.js";
import { decimal } from "../rlusd.js";
import {
  STABLECOIN_SCHEMA, assetFor, readControls, readDepth, readPayment, paymentProof,
  parseExpectation, pinnedLedger, LIMITATIONS,
} from "../stablecoin.js";
import { STABLECOIN_PLANS, stablecoinPlanFor, BUY, upgradeOffer } from "../stablecoin-keys.js";

const HASH = /^[A-Fa-f0-9]{64}$/;
const CACHE_MS = 60_000;
const cache = new Map();

async function cached(key, read) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (hit?.pending) return hit.pending;
  const pending = read().then((value) => { cache.set(key, { value, at: Date.now() }); return value; });
  cache.set(key, { ...hit, pending });
  try { return await pending; } catch (e) { cache.delete(key); throw e; }
}

/** Method, plan and rate limit. Returns { plan, p, asset } or null after replying. */
function begin(req, res, { method = "GET", paid = false } = {}) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== method) {
    res.setHeader("Allow", method);
    res.status(405).json({ error: `Use ${method}.` });
    return null;
  }
  const plan = stablecoinPlanFor(req);
  if (plan === null) { res.status(401).json({ error: "That API key is not valid." }); return null; }
  const p = STABLECOIN_PLANS[plan];
  if (paid && plan === "free") { res.status(402).json({ code: "PAID_PLAN", error: BUY, plan, upgrade: upgradeOffer(plan) }); return null; }
  const limit = take(`stablecoin:${plan}:${String(req.headers?.authorization ?? "").slice(-12)}:${clientKey(req)}`, { limit: p.per_minute });
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    res.status(429).json({ error: "Rate limit reached. Try again shortly.", upgrade: plan === "free" ? upgradeOffer(plan) : undefined });
    return null;
  }
  let body = req.body;
  if (method === "POST") { try { if (typeof body === "string") body = JSON.parse(body); } catch { body = null; } }
  const id = method === "POST" ? body?.asset : queryOf(req).asset;
  const asset = assetFor(id);
  if (!asset) { res.status(400).json({ error: "Unknown asset. Supported: rlusd." }); return null; }
  return { plan, p, asset, body };
}

async function send(res, report, limitation) {
  const full = { schema: STABLECOIN_SCHEMA, network: "XRPL Mainnet", ...report };
  return res.status(200).json({ ...full, receipt: { algorithm: "SHA-256", canonical: "sorted-key JSON of the report without receipt and limitation", digest: await receiptFor(full) }, limitation });
}

const unavailable = (res) => res.status(503).json({ error: "XRPL data is temporarily unavailable. Try again shortly." });

export async function controls(req, res, deps = {}) {
  const g = begin(req, res);
  if (!g) return;
  try {
    const r = deps.rpc ? await readControls(g.asset, deps.rpc) : await cached(`controls:${g.asset.id}`, () => readControls(g.asset));
    return send(res, { kind: "controls", asset: g.asset, ledger: r.ledger, source: r.source, ...r.controls }, LIMITATIONS.controls);
  } catch { return unavailable(res); }
}

export async function depth(req, res, deps = {}) {
  const g = begin(req, res);
  if (!g) return;
  try {
    const r = deps.rpc ? await readDepth(g.asset, deps.rpc) : await cached(`depth:${g.asset.id}`, () => readDepth(g.asset));
    return send(res, { kind: "depth", asset: g.asset, ledger: r.ledger, source: r.source, supply_on_xrpl: r.supply_on_xrpl, amm_account: r.amm_account, ...r.depth }, LIMITATIONS.depth);
  } catch { return unavailable(res); }
}

async function checkOne(asset, item, rpc) {
  const hash = String(item?.hash ?? "").trim().toUpperCase();
  const reference = item?.reference === undefined ? null : String(item.reference).slice(0, 80);
  if (!HASH.test(hash)) return { reference, transaction_hash: hash || null, verdict: "INVALID_INPUT", findings: ["HASH_MUST_BE_64_HEX"] };
  const parsed = parseExpectation({ amount: item?.amount, destination: item?.destination, tag: item?.tag }, isValidClassicAddress);
  if (parsed.error) return { reference, transaction_hash: hash, verdict: "INVALID_INPUT", findings: [parsed.error] };
  try {
    const { result, source } = await readPayment(hash, rpc);
    return { reference, expected: parsed.expected, source, ...paymentProof(result, asset, parsed.expected) };
  } catch (error) {
    if (error?.code === "txnNotFound") return { reference, transaction_hash: hash, verdict: "NOT_FOUND", findings: ["TRANSACTION_NOT_FOUND"] };
    return { reference, transaction_hash: hash, verdict: "UNRESOLVED", findings: ["LEDGER_UNAVAILABLE"] };
  }
}

export async function payment(req, res, deps = {}) {
  const g = begin(req, res);
  if (!g) return;
  const q = queryOf(req);
  const hash = String(q.hash ?? "").trim();
  if (!HASH.test(hash)) return res.status(400).json({ error: "Pass ?hash= a 64-character transaction hash." });
  const parsed = parseExpectation({ amount: q.amount, destination: q.destination, tag: q.tag }, isValidClassicAddress);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const r = await checkOne(g.asset, { hash, amount: q.amount, destination: q.destination, tag: q.tag }, deps.rpc);
  if (r.verdict === "UNRESOLVED") return unavailable(res);
  if (r.verdict === "NOT_FOUND") return res.status(404).json({ error: "Transaction not found on the XRP Ledger." });
  return send(res, { kind: "payment", asset: g.asset, ...r }, LIMITATIONS.payment);
}

/** Sum non-negative decimal strings exactly. */
export function sumDecimals(values) {
  let scale = 0;
  const parts = values.map((v) => { const [i, f = ""] = decimal(v).split("."); scale = Math.max(scale, f.length); return [i, f]; });
  const total = parts.reduce((acc, [i, f]) => acc + BigInt(i + f.padEnd(scale, "0")), 0n).toString().padStart(scale + 1, "0");
  return decimal(scale ? `${total.slice(0, -scale)}.${total.slice(-scale)}` : total);
}

export async function reconcile(req, res, deps = {}) {
  const g = begin(req, res, { method: "POST", paid: true });
  if (!g) return;
  const items = Array.isArray(g.body?.payments) ? g.body.payments : null;
  if (!items?.length) return res.status(400).json({ error: 'Send {"asset":"rlusd","payments":[{"hash":"…","amount":"…","destination":"r…"}]}.' });
  if (items.length > g.p.reconcile) return res.status(413).json({ error: `Your ${g.p.label} plan reconciles up to ${g.p.reconcile} payments a call.`, upgrade: upgradeOffer(g.plan) });

  const results = new Array(items.length);
  let next = 0;
  const deadline = Date.now() + 45_000;
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = Date.now() > deadline
        ? { reference: items[i]?.reference ?? null, verdict: "NOT_READ", findings: ["TIME_BUDGET_REACHED"] }
        : await checkOne(g.asset, items[i], deps.rpc);
    }
  }));

  const byVerdict = {};
  for (const r of results) byVerdict[r.verdict] = (byVerdict[r.verdict] ?? 0) + 1;
  const real = results.filter((r) => r.delivered && r.verdict !== "LOOKALIKE_ISSUER" && r.verdict !== "WRONG_ASSET");
  const expected = results.filter((r) => r.expected?.amount).map((r) => r.expected.amount);
  return send(res, {
    kind: "reconciliation",
    plan: g.plan,
    asset: g.asset,
    observed_at: new Date().toISOString(),
    summary: {
      payments: results.length,
      paid_in_full: byVerdict.PAID_IN_FULL ?? 0,
      needs_review: results.length - (byVerdict.PAID_IN_FULL ?? 0) - (byVerdict.DELIVERED ?? 0),
      by_verdict: byVerdict,
      delivered_total: real.length ? sumDecimals(real.map((r) => r.delivered.value)) : "0",
      expected_total: expected.length ? sumDecimals(expected) : null,
    },
    payments: results,
  }, LIMITATIONS.payment);
}

export async function report(req, res, deps = {}) {
  const g = begin(req, res, { paid: true });
  if (!g) return;
  try {
    const rpc = deps.rpc;
    const ledger = await pinnedLedger(rpc);
    const [c, d] = await Promise.all([readControls(g.asset, rpc, ledger), readDepth(g.asset, rpc, ledger)]);
    return send(res, {
      kind: "evidence_report",
      plan: g.plan,
      asset: g.asset,
      ledger,
      observed_at: new Date().toISOString(),
      supply_on_xrpl: d.supply_on_xrpl,
      controls: c.controls,
      depth: d.depth,
      amm_account: d.amm_account,
      sources: [...new Set([c.source, d.source].filter(Boolean))],
    }, [LIMITATIONS.controls, LIMITATIONS.depth, LIMITATIONS.supply].join(" "));
  } catch { return unavailable(res); }
}
