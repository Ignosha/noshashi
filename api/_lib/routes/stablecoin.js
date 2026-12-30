import { commercialHistoryUnavailable, HISTORY_UNAVAILABLE } from "../ledger-provider.js";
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
import { queryOf, isUtcDate } from "../query.js";
import { isValidClassicAddress } from "../classic-address.js";
import { receiptFor } from "../asset-risk-receipt.js";
import {
  STABLECOIN_SCHEMA, assetFor, readControls, readDepth, readPayment, paymentProof,
  parseExpectation, pinnedLedger, LIMITATIONS, sumDecimals,
} from "../stablecoin.js";
import { STABLECOIN_PLANS, BUY, upgradeOffer } from "../stablecoin-keys.js";
import { resolveStablecoinPlan } from "../stablecoin-subscriptions.js";
import { readSupplyLog, obligationThreshold, readTokenCheck, readWalletLookalikes, readPreflight, readStatement, readCompare, WORKFLOW_LIMITATIONS } from "../stablecoin-workflows.js";
import { readIssuerHistory, tally } from "../issuer-history.js";
import { decimal } from "../rlusd.js";
import { snapshot as rlusdSnapshot } from "../rlusd.js";

const HASH = /^[A-Fa-f0-9]{64}$/;
const CACHE_MS = 60_000;
const cache = new Map();

async function cached(key, read, keep = () => true) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (hit?.pending) return hit.pending;
  const pending = read().then((value) => { if (keep(value)) cache.set(key, { value, at: Date.now() }); else cache.delete(key); return value; });
  cache.set(key, { ...hit, pending });
  try { return await pending; } catch (e) { cache.delete(key); throw e; }
}

/** Method, plan and rate limit. Returns { plan, p, asset } or null after replying. */
async function begin(req, res, { method = "GET", paid = false } = {}) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== method) {
    res.setHeader("Allow", method);
    res.status(405).json({ error: `Use ${method}.` });
    return null;
  }
  let plan;
  try { plan = await resolveStablecoinPlan(req); } catch {
    res.status(503).json({ error: "Key verification is temporarily unavailable. Try again shortly." });
    return null;
  }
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
  if (!asset) { res.status(400).json({ error: "Unknown asset. Supported: rlusd, usdc." }); return null; }
  return { plan, p, asset, body };
}

async function send(res, report, limitation) {
  const full = { schema: STABLECOIN_SCHEMA, network: "XRPL Mainnet", ...report, limitation };
  return res.status(200).json({ ...full, receipt: { algorithm: "SHA-256", digest: await receiptFor(full) } });
}

const unavailable = (res) => res.status(503).json({ error: "XRPL data is temporarily unavailable. Try again shortly." });

export async function controls(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  try {
    const r = deps.rpc ? await readControls(g.asset, deps.rpc) : await cached(`controls:${g.asset.id}`, () => readControls(g.asset));
    return send(res, { kind: "controls", asset: g.asset, ledger: r.ledger, source: r.source, ...r.controls }, LIMITATIONS.controls);
  } catch { return unavailable(res); }
}

export async function depth(req, res, deps = {}) {
  const g = await begin(req, res);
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
    const proof = paymentProof(result, asset, parsed.expected);
    if (proof.transaction_hash !== hash || !Number.isSafeInteger(proof.ledger_index) || proof.ledger_index < 1) {
      return { reference, transaction_hash: hash, expected: parsed.expected, verdict: "UNRESOLVED", findings: ["TRANSACTION_IDENTITY_UNVERIFIED"] };
    }
    return { reference, expected: parsed.expected, source, ...proof };
  } catch (error) {
    if (commercialHistoryUnavailable(error)) return { reference, transaction_hash: hash, expected: parsed.expected, verdict: "UNRESOLVED", findings: ["HISTORY_UNAVAILABLE"] };
    if (error?.code === "txnNotFound") return { reference, transaction_hash: hash, verdict: "NOT_FOUND", findings: ["TRANSACTION_NOT_FOUND"] };
    return { reference, transaction_hash: hash, verdict: "UNRESOLVED", findings: ["LEDGER_UNAVAILABLE"] };
  }
}

export async function payment(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  const q = queryOf(req);
  const hash = String(q.hash ?? "").trim();
  if (!HASH.test(hash)) return res.status(400).json({ error: "Pass ?hash= a 64-character transaction hash." });
  const parsed = parseExpectation({ amount: q.amount, destination: q.destination, tag: q.tag }, isValidClassicAddress);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const r = await checkOne(g.asset, { hash, amount: q.amount, destination: q.destination, tag: q.tag }, deps.rpc);
  if (r.verdict === "UNRESOLVED" && r.findings.includes("HISTORY_UNAVAILABLE")) return res.status(503).json({ ...r, status: "UNRESOLVED", code: "HISTORY_UNAVAILABLE", error: HISTORY_UNAVAILABLE });
  if (r.verdict === "UNRESOLVED") return unavailable(res);
  if (r.verdict === "NOT_FOUND") return res.status(404).json({ error: "Transaction not found on the queried XRPL node; absence is not proof of failure." });
  return send(res, { kind: "payment", asset: g.asset, ...r }, LIMITATIONS.payment);
}

export { sumDecimals };

export async function reconcile(req, res, deps = {}) {
  const g = await begin(req, res, { method: "POST", paid: true });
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
      ...(byVerdict.UNRESOLVED || byVerdict.NOT_READ ? { coverage: "INCOMPLETE", unresolved: (byVerdict.UNRESOLVED ?? 0) + (byVerdict.NOT_READ ?? 0), delivered_total_scope: "Observed deliveries only; missing evidence is not a zero delivery." } : {}),
      delivered_total: real.length ? sumDecimals(real.map((r) => r.delivered.value)) : "0",
      expected_total: expected.length ? sumDecimals(expected) : null,
    },
    payments: results,
  }, LIMITATIONS.payment);
}

export async function report(req, res, deps = {}) {
  const g = await begin(req, res, { paid: true });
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

/* ── Workflows (see ../stablecoin-workflows.js) ───────────────────── */

const SLOW_CACHE_MS = 5 * 60_000;
async function slowCached(key, read) {
  const hit = cache.get(key);
  if (hit?.value && Date.now() - hit.at < SLOW_CACHE_MS) return hit.value;
  const value = await read();
  cache.set(key, { value, at: Date.now() });
  return value;
}

/** GET /api/v1/stablecoin/supply-log?asset=rlusd — net supply change over 1, 7 and 30 days. */
export async function supplyLog(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  const requested = queryOf(req).min_change;
  let threshold;
  if (requested !== undefined) {
    try {
      threshold = decimal(requested);
      if (threshold === "0") throw new Error("zero threshold");
    } catch {
      return res.status(400).json({ error: "min_change must be a positive decimal in token units." });
    }
  }
  try {
    const r = deps.rpc ? await readSupplyLog(g.asset, deps.rpc) : await slowCached(`supply:${g.asset.id}`, () => readSupplyLog(g.asset));
    return send(res, { kind: "supply_log", asset: g.asset, ...r, ...(threshold === undefined ? {} : { threshold_check: obligationThreshold(r, threshold) }) }, WORKFLOW_LIMITATIONS.supply);
  } catch { return unavailable(res); }
}

/**
 * GET /api/v1/stablecoin/lookalikes?issuer=r…&currency=…   one token
 * GET /api/v1/stablecoin/lookalikes?account=r…             everything a wallet holds
 */
export async function lookalikes(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  const q = queryOf(req);
  const account = String(q.account ?? "").trim();
  const issuer = String(q.issuer ?? "").trim();
  const currency = String(q.currency ?? "").trim();
  try {
    if (account) {
      if (!isValidClassicAddress(account)) return res.status(400).json({ error: "account must be an XRPL classic address." });
      const r = await readWalletLookalikes(account, deps.rpc);
      return send(res, { kind: "wallet_lookalikes", verdict: r.lookalikes.length ? "LOOKALIKES_HELD" : "NONE_FOUND", ...r }, WORKFLOW_LIMITATIONS.lookalikes);
    }
    if (!isValidClassicAddress(issuer) || !/^([A-Za-z0-9?!@#$%^&*<>(){}[\]|]{3}|[0-9A-Fa-f]{40})$/.test(currency)) {
      return res.status(400).json({ error: "Pass ?account=r… to scan a wallet, or ?issuer=r…&currency=… (3 characters or 40 hex) to check one token." });
    }
    const code = currency.length === 40 ? currency.toUpperCase() : currency;
    const r = await readTokenCheck({ issuer, currency: code }, deps.rpc);
    return send(res, { kind: "token_check", ...r }, WORKFLOW_LIMITATIONS.lookalikes);
  } catch (error) {
    if (error?.code === "actNotFound") return res.status(404).json({ error: "No account exists at that address on the XRP Ledger." });
    return unavailable(res);
  }
}

/** GET /api/v1/stablecoin/preflight?asset=rlusd&destination=r…[&amount=…&tag=…&sender=r…] */
export async function preflight(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  const q = queryOf(req);
  const parsed = parseExpectation({ amount: q.amount, destination: q.destination, tag: q.tag }, isValidClassicAddress);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  if (!parsed.expected.destination) return res.status(400).json({ error: "Pass ?destination= the receiving XRPL classic address." });
  const sender = q.sender ? String(q.sender).trim() : undefined;
  if (sender && !isValidClassicAddress(sender)) return res.status(400).json({ error: "sender must be an XRPL classic address." });
  try {
    const r = await readPreflight(g.asset, parsed.expected.destination, { amount: parsed.expected.amount, tag: parsed.expected.tag, sender }, deps.rpc);
    return send(res, { kind: "preflight", asset: g.asset, expected: parsed.expected, ...r }, WORKFLOW_LIMITATIONS.preflight);
  } catch { return unavailable(res); }
}

/** GET /api/v1/stablecoin/statement?asset=rlusd&account=r…&date=YYYY-MM-DD | &ledger=N  (paid) */
export async function statement(req, res, deps = {}) {
  const g = await begin(req, res, { paid: true });
  if (!g) return;
  const q = queryOf(req);
  const account = String(q.account ?? "").trim();
  if (!isValidClassicAddress(account)) return res.status(400).json({ error: "Pass ?account= the holder's XRPL classic address." });
  const date = q.date ? String(q.date) : undefined;
  const ledgerIndex = q.ledger ? Number(q.ledger) : undefined;
  if (date && (!isUtcDate(date) || Date.parse(`${date}T23:59:59.999Z`) >= Date.now())) return res.status(400).json({ error: "date must be a past day as YYYY-MM-DD." });
  if (date && ledgerIndex !== undefined) return res.status(400).json({ error: "Choose date or ledger, not both." });
  if (ledgerIndex !== undefined && (!Number.isSafeInteger(ledgerIndex) || ledgerIndex < 32570)) return res.status(400).json({ error: "ledger must be a validated ledger index." });
  try {
    const r = await readStatement(g.asset, account, { date, ledgerIndex }, deps.rpc);
    return send(res, { kind: "statement", plan: g.plan, asset: g.asset, requested: { date: date ?? null, ledger: ledgerIndex ?? null }, ...r }, WORKFLOW_LIMITATIONS.statement);
  } catch (error) {
    if (commercialHistoryUnavailable(error)) return res.status(503).json({ status: "UNRESOLVED", code: "HISTORY_UNAVAILABLE", error: HISTORY_UNAVAILABLE });
    if (error?.code === "lgrNotFound") return res.status(404).json({ error: "That ledger is not available on the public servers. Try a more recent date." });
    if (error?.code === "actNotFound") return res.status(404).json({ error: "The account did not exist at that ledger." });
    return unavailable(res);
  }
}

/** GET /api/v1/stablecoin/compare — every listed coin at one ledger. */
export async function compare(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  try {
    const r = deps.rpc ? await readCompare(deps.rpc) : await slowCached("compare", () => readCompare());
    return send(res, { kind: "compare", ...r }, WORKFLOW_LIMITATIONS.compare);
  } catch { return unavailable(res); }
}

/** GET /api/v1/stablecoin/events?asset=rlusd[&since=YYYY-MM-DD] — what the issuer did with its powers. */
export async function events(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  const since = queryOf(req).since ? String(queryOf(req).since) : null;
  if (since && !isUtcDate(since)) return res.status(400).json({ error: "since must be a date such as 2026-11-01." });
  try {
    const h = deps.history ? await deps.history(g.asset.issuer) : await slowCached(`events:${g.asset.id}`, () => readIssuerHistory(g.asset.issuer, { recentPages: 3 }));
    const list = since ? h.events.filter((e) => e.date && Date.parse(e.date) >= Date.parse(since)) : h.events;
    return send(res, {
      kind: "issuer_events", asset: g.asset, validated_to: h.validated_to, coverage: h.coverage, tally: tally(list), since,
      events: list, email_alerts: "https://www.noshashi.app/watch/",
    }, WORKFLOW_LIMITATIONS.events);
  } catch { return unavailable(res); }
}

/** GET /api/v1/stablecoin/crosschain?asset=rlusd — XRPL obligations and Ethereum totalSupply, never summed. */
export async function crosschain(req, res, deps = {}) {
  const g = await begin(req, res);
  if (!g) return;
  if (g.asset.id !== "rlusd") return res.status(400).json({ error: "Cross-chain supply is available for RLUSD." });
  try {
    const s = deps.snapshot ? await deps.snapshot() : await cached("crosschain:rlusd", () => rlusdSnapshot(), (s) => s.xrpl?.status === "available" && s.ethereum?.status === "available");
    return send(res, { kind: "crosschain_supply", asset: g.asset, observed_at: s.observed_at, xrpl: s.xrpl, ethereum: s.ethereum }, s.limitation);
  } catch { return unavailable(res); }
}
