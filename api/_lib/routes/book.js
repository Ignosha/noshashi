/*
 * GET /api/book?currency=USD&issuer=r…[&at=YYYY-MM-DD|&ledger=N][&format=json|raw|levels]
 *
 * What the XRP / issued-currency order book QUOTES against what can
 * actually FILL, at one validated ledger. See api/_lib/book.js. Free and
 * unauthenticated like the certificate; a minute at the edge.
 *
 * Optional past UTC day or exact ledger index: one historical snapshot,
 * never interpolation or a stored time series. Raw preserves both offer
 * arrays. Levels exposes observed prices and funded/quoted quantities.
 * These are bounded to the offers returned by the public node.
 */

import { rippleRpc, ADDRESS_RE, decodeCurrency } from "../authority.js";
import { assembleBook, quotedVsFillable, DISCLOSURES, requireOffers } from "../book.js";
import { queryOf, isUtcDate } from "../query.js";
import { selectPeriodLedger, requirePinnedEvidence, rippleTimeToIso } from "../treasury.js";
import { clientKey, take } from "../rate-limit.js";

const LEVELS = 100;
// Three-letter codes, or the 40-hex form for longer tickers.
const CURRENCY_RE = /^(?:[A-Za-z0-9?!@#$%^&*<>(){}[\]|]{3}|[0-9A-Fa-f]{40})$/;

/** Check that each reported amount belongs to the requested side. The
 * shared helper validates the basic shape; this adds identity and bounds
 * at the historical replay boundary, including any funded annotations. */
function offersFor(offers, gets, pays) {
  const rows = requireOffers(offers);
  const valid = (value, asset, funded = false) => {
    if (asset.currency === "XRP") return typeof value === "string" && /^\d+$/.test(value) && Number.isFinite(Number(value)) && (funded || Number(value) > 0);
    return value && typeof value === "object" && value.currency === asset.currency && value.issuer === asset.issuer &&
      typeof value.value === "string" && /^\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(value.value) && Number.isFinite(Number(value.value)) && (funded || Number(value.value) > 0);
  };
  if (rows.length > LEVELS || rows.some(o => !valid(o.TakerGets, gets) || !valid(o.TakerPays, pays) ||
      (o.taker_gets_funded !== undefined && !valid(o.taker_gets_funded, gets, true)) ||
      (o.taker_pays_funded !== undefined && !valid(o.taker_pays_funded, pays, true)))) throw new Error("Order-book evidence did not match the selected market or offer limit");
  return rows;
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const currency = String(queryOf(req).currency ?? "").trim();
  const issuer = String(queryOf(req).issuer ?? "").trim();
  if (!CURRENCY_RE.test(currency) || currency.toUpperCase() === "XRP") {
    return res.status(400).json({ error: "Pass ?currency= a 3-character code or a 40-hex currency code (not XRP)." });
  }
  if (!ADDRESS_RE.test(issuer)) {
    return res.status(400).json({ error: "Pass ?issuer= the issuing account (r…)." });
  }
  const issued = { currency: currency.toUpperCase(), issuer };
  const q = queryOf(req);
  const at = String(q.at ?? "").trim(), pinned = String(q.ledger ?? "").trim();
  const format = String(q.format ?? "json");
  if (at && !isUtcDate(at)) return res.status(400).json({ error: "Pass ?at= a date as YYYY-MM-DD (UTC)." });
  if (pinned && !/^\d{1,10}$/.test(pinned)) return res.status(400).json({ error: "Pass ?ledger= a ledger index." });
  if (at && pinned) return res.status(400).json({ error: "Pass either at or ledger, not both." });
  if (!["json", "raw", "levels"].includes(format)) return res.status(400).json({ error: "Use format=json, raw or levels." });

  // Date lookup has multiple sequential ledger reads. Limit this new expensive
  // path per warm instance; this is not a distributed quota or an SLA.
  if (at) {
    const limit = take(`book-date:${clientKey({ headers: req.headers ?? {}, socket: req.socket })}`, { limit: 12, windowMs: 60_000 });
    if (!limit.ok) {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Retry-After", String(limit.retryAfter));
      return res.status(429).json({ error: "Too many uncached historical date requests. Try an exact ledger index instead." });
    }
  }

  try {
    // Both sides at the SAME ledger: read the validated index once and pin it.
    // Keep a whole-request budget below the shared function's 60s deadline
    // and the report worker's 50s deadline. rippleRpc tries at most three
    // endpoints, each with the supplied timeout.
    const deadline = Date.now() + 36_000;
    const rpc = (method, params) => {
      const remaining = deadline - Date.now();
      if (remaining < 300) throw new Error("Order-book evidence read deadline exceeded");
      return rippleRpc(method, params, Math.min(8000, Math.floor(remaining / 3)));
    };
    const { anchor } = await selectPeriodLedger(rpc, { at, pinned });
    const validatedIndex = anchor.index;
    const [bidRes, askRes] = await Promise.all([
      rpc("book_offers", { taker_gets: { currency: "XRP" }, taker_pays: issued, ledger_index: validatedIndex, limit: LEVELS }),
      rpc("book_offers", { taker_gets: issued, taker_pays: { currency: "XRP" }, ledger_index: validatedIndex, limit: LEVELS }),
    ]);

    requirePinnedEvidence(bidRes, anchor);
    requirePinnedEvidence(askRes, anchor);
    const xrp = { currency: "XRP" };
    const bids = offersFor(bidRes.offers, xrp, issued), asks = offersFor(askRes.offers, issued, xrp);
    const metadata = {
      ledger_index: validatedIndex,
      ledger_hash: anchor.hash,
      close_time: rippleTimeToIso(anchor.closeTime),
      date: at || null,
      levels_requested: LEVELS,
      offers_read: { bids: bids.length, asks: asks.length },
    };
    // The read_at timestamp describes the observation, so not an immutable
    // response even though the underlying historical ledger is immutable.
    res.setHeader("Cache-Control", at || pinned
      ? "public, max-age=3600, s-maxage=86400"
      : "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    res.setHeader("Access-Control-Allow-Origin", "*");

    if (format === "raw") {
      return res.status(200).json({ currency: issued.currency, issuer, ...metadata, bids, asks });
    }

    const book = assembleBook(bids, asks, validatedIndex);
    // The raw code is what the ledger holds and stays in `currency`; the
    // display name is for people. A 40-hex code for a long ticker reads as
    // "524C5553…" otherwise.
    const label = decodeCurrency(issued.currency);
    const depth = quotedVsFillable(book);
    return res.status(200).json({
      pair: `XRP/${label}`,
      currency_label: label,
      currency: issued.currency,
      issuer,
      ...metadata,
      read_at: new Date().toISOString(),
      reference: { bid: book.referenceBid ?? null, ask: book.referenceAsk ?? null, mid: book.mid ?? null, touch_crossed: book.crossed },
      quoted: { bid: depth.quotedBid, ask: depth.quotedAsk },
      fillable: { bid: depth.fillableBid, ask: depth.fillableAsk },
      fillable_ratio: { bid: depth.bidRatio ?? null, ask: depth.askRatio ?? null },
      band: depth.band ?? null,
      units: `quantities in ${label}; prices in XRP per ${label}`,
      disclosures: DISCLOSURES,
      ...(format === "levels" ? {
        price_levels: { bids: book.bids, asks: book.asks },
        price_level_scope: "All returned offers (not restricted to the summary's band); no interpolation and not a complete order book.",
      } : {}),
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    if (error?.code === "lgrNotFound") return res.status(404).json({ error: "Requested historical ledger is unavailable; no later ledger was substituted." });
    if (error?.code === "periodNotEnded") return res.status(400).json({ error: error.message });
    return res.status(502).json({
      error: "Could not read the order book from a public XRPL node. Try again shortly.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
