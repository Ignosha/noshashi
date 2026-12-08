import { rippleRpcWithSource } from "../authority.js";
import { assetFor, pinnedLedger } from "../stablecoin.js";
import { receiptFor } from "../asset-risk-receipt.js";
import { clientKey, take } from "../rate-limit.js";
import { queryOf } from "../query.js";

const asset = assetFor("rlusd");
const LIMIT = 100;
const CACHE_MS = 15_000;
const MAX_LEDGER_AGE = 90_000;
const ORDER = { currency: asset.currency, issuer: asset.issuer };
let hit, pending;

async function readMarket(rpc = rippleRpcWithSource) {
  const ledger = await pinnedLedger(rpc);
  const validatedIndex = ledger.index;
  const { result, endpoint } = await rpc("book_offers", {
    taker_gets: ORDER, taker_pays: { currency: "XRP" }, ledger_index: validatedIndex, limit: LIMIT,
  }, 6000);
  if (Number(result?.ledger_index) !== ledger.index || (result.ledger_hash && result.ledger_hash !== ledger.hash)
      || result.validated === false || !Array.isArray(result.offers) || result.offers.length > LIMIT)
    throw new Error("Book is not pinned to the validated ledger");
  return { ledger, offers: result.offers, source: endpoint };
}

async function market() {
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (!pending) pending = readMarket().then(value => {
    hit = { at: Date.now(), value };
    return value;
  }).finally(() => { pending = undefined; });
  return pending;
}

function issued(v) {
  return (v?.currency === ORDER.currency && v.issuer === ORDER.issuer && typeof v.value === "string")
    ? Number(v.value) : NaN;
}

export function screen(offers, target, band) {
  const seen = new Set();
  const levels = [];
  for (const o of offers) {
    if (typeof o.Account !== "string" || seen.has(o.Account)) continue;
    // Never count a second offer against the same maker's inventory.
    seen.add(o.Account);
    const full = issued(o.TakerGets);
    const funded = o.taker_gets_funded !== undefined ? issued(o.taker_gets_funded)
      : typeof o.owner_funds === "string" ? Number(o.owner_funds) : NaN;
    if (typeof o.TakerPays !== "string" || !/^\d+$/.test(o.TakerPays)) continue;
    const price = Number(o.TakerPays) / 1e6 / full;
    if (![full, funded, price].every(v => Number.isFinite(v) && v > 0)) continue;
    levels.push({ price, amount: Math.min(full, funded) });
  }
  levels.sort((a,b) => a.price-b.price);
  const best = levels[0]?.price;
  const eligible = levels.filter(o => o.price <= best * (1 + band/10_000));
  const observed = eligible.reduce((sum, o) => sum + o.amount, 0);
  // Whole units only, never display fractional capacity from floating estimates.
  const estimate = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(observed));
  return {
    status: !levels.length ? "INSUFFICIENT_DATA" : estimate >= target ? "VISIBLE_DEPTH_MEETS_TARGET" : "TARGET_NOT_MET_IN_OBSERVED_BOOK",
    requested_rlusd: target,
    band_bps_above_best_observed_ask: band,
    observed_depth_rlusd_whole: levels.length ? estimate : null,
    best_observed_ask_xrp_per_rlusd: best ?? null,
    offers_observed: offers.length,
    eligible_makers: eligible.length,
    offer_limit: LIMIT,
    response_at_limit: offers.length === LIMIT,
  };
}

const fiatChecks = Object.freeze([
  "BANK_ACCOUNT_AND_COUNTERPARTY_ACCESS",
  "EXECUTABLE_SIZE_SPECIFIC_FIAT_QUOTE",
  "BANK_CUTOFF_AND_SETTLEMENT_DEADLINE",
  "INDEPENDENT_FALLBACK_AND_SHARED_DEPENDENCIES",
]);

export default async function handler(req, res, deps = {}) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Use GET." });
  }
  const q = queryOf(req);
  const target = q.targetRlusd ?? "1000";
  const band = q.bandBps ?? "100";
  if (typeof target !== "string" || !/^[1-9][0-9]{0,7}$/.test(target)
      || typeof band !== "string" || !/^[1-9][0-9]{0,2}$/.test(band) || Number(band) > 500)
    return res.status(400).json({ error: "Use whole targetRlusd (1–99999999) and bandBps (1–500)." });
  const limit = take("xrp-corridor:" + clientKey(req), { limit: 12 });
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return res.status(429).json({ error: "Rate limit reached." });
  }
  try {
    const sample = deps.rpc ? await readMarket(deps.rpc) : await market();
    const age = Date.now() - Date.parse(sample.ledger.closed_at);
    if (!Number.isFinite(age) || age > MAX_LEDGER_AGE || age < -5000) throw new Error("Ledger is not fresh");
    const report = {
      schema: "noshashi.xrp-corridor.readiness.v1",
      network: "XRPL Mainnet",
      mode: "live",
      observed_at: new Date().toISOString(),
      direction: "XRP_TO_RLUSD",
      asset: ORDER,
      ledger: sample.ledger,
      source: sample.source,
      market_screen: screen(sample.offers, Number(target), Number(band)),
      corridor_status: "UNVERIFIED",
      bank_evidence_required: fiatChecks,
      limitations: [
        "Read-only direct XRPL order-book screen. Counts one explicitly funded offer per maker, up to the first 100 offers. Does not include AMMs, other pairs, or exchange venues.",
        "The band is relative to the best observed funded ask, not a midpoint or executable quote. No fees, taker-specific restrictions, fiat conversion, or future liquidity are verified.",
        "RLUSD is not a fiat bank credit. Market depth does not verify the recipient, bank deadline, or fallback. No transaction is signed or sent.",
      ],
    };
    return res.status(200).json({ ...report, receipt: { algorithm: "SHA-256", digest: await receiptFor(report) } });
  } catch {
    return res.status(503).json({ corridor_status: "UNVERIFIED", error: "A fresh validated XRPL order book is unavailable." });
  }
}
