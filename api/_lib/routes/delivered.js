/*
 * GET /api/delivered?account=r…[&from=YYYY-MM-DD][&to=YYYY-MM-DD][&format=csv|json|raw|profile|flow]
 *
 * An account's validated payments with what each one actually delivered,
 * as a CSV for a spreadsheet, an accountant or tax software. See
 * api/_lib/delivered.js for why `Amount` and `delivered_amount` are
 * different numbers and why the difference matters.
 *
 * Free and unauthenticated. Every transaction is public ledger data, and
 * the account owner is the person most likely to ask. Bounded so one
 * request cannot hold a function open: the history is read newest first,
 * a page at a time, until the `from` date is passed, MAX_PAGES pages are
 * read, or the time budget runs out. When it stops early the response
 * says so — `complete: false` in JSON, the `X-NOSHASHI-Complete: false`
 * header on the CSV, and the oldest ledger it reached — so a partial
 * history is never mistaken for a whole one. Narrow the dates to read
 * further back.
 *
 *   format=csv   (default) text/csv, one row per payment
 *   format=json  the rows plus a summary and the completeness fields
 *   format=profile  direct successful payment activity by asset and counterparty
 *   format=flow     transaction edges incident to this account (not route hops)
 *   format=raw   the first page exactly as the ledger returned it, so
 *                anyone can check the rows against the source
 */

import { rippleRpcWithSource } from "../authority.js";
import { isValidClassicAddress } from "../classic-address.js";
import { deliveredRows, toCsv, summarize, RIPPLE_EPOCH } from "../delivered.js";
import { take, clientKey } from "../rate-limit.js";
import { observedPaymentProfile, observedPaymentFlow, observedAccountActivity } from "../observed-payment-activity.js";
import { queryOf } from "../query.js";

const PAGE_LIMIT = 200;
const MAX_PAGES = 25;
const BUDGET_MS = 40_000;
const HASH_RE = /^[0-9a-f]{64}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value, endOfDay) {
  if (!value) return null;
  if (!DATE_RE.test(value)) return NaN;
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) return NaN;
  return endOfDay ? ms + 86_400_000 - 1 : ms;
}

const txDateMs = (entry) => {
  if (entry.close_time_iso !== undefined) {
    if (typeof entry.close_time_iso !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(entry.close_time_iso)) return NaN;
    const ms = Date.parse(entry.close_time_iso);
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === entry.close_time_iso.slice(0, 19) ? ms : NaN;
  }
  const tx = entry.tx_json ?? entry.tx ?? {};
  const seconds = tx.date ?? entry.date;
  return Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 0xffffffff ? (seconds + RIPPLE_EPOCH) * 1000 : NaN;
};

function validatePage(result, account, range) {
  if (!result || !Array.isArray(result.transactions) || result.validated === false ||
      result.account !== account) throw new Error("Invalid account_tx response");
  const min = result.ledger_index_min, max = result.ledger_index_max;
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min ||
      (range && (min !== range.min || max !== range.max))) throw new Error("Invalid or changed account_tx range");
  if (!result.transactions.length && result.validated !== true) throw new Error("Unvalidated empty account_tx page");
  return { min, max };
}

function evidenceOf(entry, result, range) {
  if (!entry || entry.validated === false || (entry.validated !== true && result.validated !== true)) {
    throw new Error("Unvalidated account_tx transaction");
  }
  const tx = entry.tx_json ?? entry.tx;
  const meta = entry.meta ?? entry.metaData;
  const hash = entry.hash ?? tx?.hash;
  const ledger = entry.ledger_index ?? tx?.ledger_index;
  const ms = txDateMs(entry);
  if (typeof hash !== "string" || !HASH_RE.test(hash) ||
      (entry.hash !== undefined && tx?.hash !== undefined && String(tx.hash).toUpperCase() !== hash.toUpperCase()) ||
      (entry.ledger_index !== undefined && tx?.ledger_index !== undefined && entry.ledger_index !== tx.ledger_index) ||
      !Number.isSafeInteger(ledger) || ledger < range.min || ledger > range.max ||
      !Number.isFinite(ms) || typeof tx?.TransactionType !== "string" ||
      !isValidClassicAddress(tx.Account) || typeof meta?.TransactionResult !== "string") {
    throw new Error("Malformed account_tx transaction");
  }
  if (tx.TransactionType === "Payment" && (!isValidClassicAddress(tx.Destination) ||
      (tx.DestinationTag !== undefined && (!Number.isSafeInteger(tx.DestinationTag) || tx.DestinationTag < 0 || tx.DestinationTag > 0xffffffff)) ||
      typeof tx.Fee !== "string" || !/^\d{1,19}$/.test(tx.Fee))) throw new Error("Malformed payment evidence");
  return { hash: hash.toUpperCase(), ledger, ms };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const account = String(queryOf(req).account ?? "").trim();
  if (!isValidClassicAddress(account)) {
    return res.status(400).json({ error: "Pass ?account= an XRPL classic address. They begin with r." });
  }
  const fromMs = parseDate(String(queryOf(req).from ?? ""), false);
  const toMs = parseDate(String(queryOf(req).to ?? ""), true);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    return res.status(400).json({ error: "Dates are YYYY-MM-DD, in UTC." });
  }
  if (fromMs !== null && toMs !== null && fromMs > toMs) {
    return res.status(400).json({ error: "`from` is after `to`." });
  }
  const format = ["json", "raw", "profile", "flow"].includes(queryOf(req).format) ? queryOf(req).format : "csv";

  // A full read is up to 25 ledger round trips. A person downloads a
  // year once; a loop downloading it every second is not a person.
  const limit = take(`delivered:${clientKey(req)}`, { limit: 10, windowMs: 60_000 });
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return res.status(429).json({ error: "Too many exports. Try again in a minute." });
  }

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Expose-Headers", "X-NOSHASHI-Complete, X-NOSHASHI-Stopped-Because, X-NOSHASHI-Oldest-Ledger, X-NOSHASHI-Searched-Min-Ledger, X-NOSHASHI-Searched-Max-Ledger");

  const started = Date.now();
  const transactions = [];
  let marker;
  let pages = 0;
  let stoppedBecause = "end_of_history";
  let oldestLedger = null;
  let newestLedger = null;
  let range = null;
  let source = null;
  let previousLedger = Infinity;
  let previousMs = Infinity;
  const seen = new Map();
  const seenMarkers = new Set();

  try {
    for (;;) {
      // The RPC adapter can try three endpoints. Split the remaining
      // budget across them instead of allowing each to get a fresh 12s.
      const remaining = BUDGET_MS - (Date.now() - started);
      if (pages > 0 && remaining < 300) { stoppedBecause = "time_budget"; break; }
      const { result, endpoint } = await rippleRpcWithSource(
        "account_tx",
        {
          account,
          ledger_index_min: range?.min ?? -1,
          ledger_index_max: range?.max ?? -1,
          forward: false,
          limit: PAGE_LIMIT,
          ...(marker ? { marker } : {}),
        },
        Math.min(12_000, Math.max(100, Math.floor(remaining / 3))),
      );
      pages += 1;
      if (!Array.isArray(result?.transactions)) throw new Error("Invalid account_tx transactions");
      const page = result.transactions;

      if (source && endpoint !== source) throw new Error("account_tx pagination source changed");
      source = endpoint;
      range = validatePage(result, account, range);
      newestLedger = range.max;
      if (format === "raw") {
        // Keep original rows but do not let the raw export bypass account,
        // range, hash or validated-evidence checks. It is one page only.
        const fingerprints = new Map();
        for (const entry of page) {
          const { hash, ledger, ms } = evidenceOf(entry, result, range);
          const fingerprint = JSON.stringify(entry);
          if (fingerprints.has(hash) && fingerprints.get(hash) !== fingerprint)
            throw new Error("Conflicting duplicate transaction evidence");
          if (fingerprints.has(hash)) continue;
          if (ledger > previousLedger || ms > previousMs) throw new Error("account_tx evidence is not newest first");
          fingerprints.set(hash, fingerprint);
          previousLedger = ledger;
          previousMs = ms;
        }
        res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
        return res.status(200).json({
          schema: "noshashi.xrpl.account-tx-page/1",
          account,
          source,
          note: "First validated account_tx page, newest first; original transaction records retained. Not full history or proof of recipient posting.",
          ledger_index_min: range.min,
          ledger_index_max: range.max,
          validated: result.validated === true || page.every(entry => entry.validated === true),
          pages_read: 1,
          has_more_pages: Boolean(result.marker),
          complete: false,
          date_filters_applied: false,
          transactions: page,
        });
      }

      let passedFrom = false;
      for (const entry of page) {
        const { ms, ledger, hash } = evidenceOf(entry, result, range);
        const fingerprint = JSON.stringify(entry);
        if (seen.has(hash)) {
          if (seen.get(hash) !== fingerprint) throw new Error("Conflicting duplicate transaction evidence");
          continue;
        }
        seen.set(hash, fingerprint);
        if (ledger > previousLedger || ms > previousMs) throw new Error("account_tx evidence is not newest first");
        previousLedger = ledger;
        previousMs = ms;
        oldestLedger = ledger;
        if (fromMs !== null && ms < fromMs) {
          passedFrom = true;
          continue;
        }
        if (toMs !== null && ms > toMs) continue;
        transactions.push(entry);
      }

      marker = result.marker;
      if (marker) {
        const key = JSON.stringify(marker);
        if (seenMarkers.has(key)) throw new Error("Repeated account_tx pagination marker");
        seenMarkers.add(key);
      }
      if (passedFrom) { stoppedBecause = "reached_from_date"; break; }
      if (!marker) { stoppedBecause = "end_of_history"; break; }
      if (pages >= MAX_PAGES) { stoppedBecause = "page_cap"; break; }
      if (Date.now() - started > BUDGET_MS) { stoppedBecause = "time_budget"; break; }
    }
  } catch (error) {
    return res.status(502).json({
      error: "Could not read this account's history from a public XRPL node. Try again shortly.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  // Exhaustion of a public node's available history does not prove a
  // requested earlier date was covered.
  if (stoppedBecause === "end_of_history" && fromMs !== null && previousMs > fromMs) {
    stoppedBecause = "start_date_not_reached";
  }
  const complete = stoppedBecause === "end_of_history" || stoppedBecause === "reached_from_date";
  const rows = deliveredRows(account, transactions);

  // Recent history changes every few seconds; a fixed past range does not.
  const closedRange = toMs !== null && toMs < Date.now() - 86_400_000;
  res.setHeader(
    "Cache-Control",
    closedRange && complete
      ? "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400"
      : "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
  );

  if (["json", "profile", "flow"].includes(format)) {
    return res.status(200).json({
      account,
      from: queryOf(req).from || null,
      to: queryOf(req).to || null,
      complete,
      stopped_because: stoppedBecause,
      pages_read: pages,
      newest_ledger: newestLedger,
      searched_ledger_min: range.min,
      searched_ledger_max: range.max,
      source,
      oldest_ledger_reached: oldestLedger,
      summary: summarize(rows),
      ...(format === "profile" ? { profile: observedPaymentProfile(rows), account_tx_activity: observedAccountActivity(transactions, txDateMs) }
        : format === "flow" ? { flow: observedPaymentFlow(account, rows) } : { rows }),
      note:
        "amount_delivered is the ledger's delivered_amount, never Amount. "
        + "'unavailable' means delivered metadata is absent or invalid. "
        + "Successful payments only, within the reported searched ledger range; earlier unavailable ledgers and recipient internal accounting are not covered. " +
        "Completeness refers to the bounded account_tx scan, not global history or an audit. No historical fiat valuation. Not tax advice.",
    });
  }

  const name = `xrpl-delivered-${account}${queryOf(req).from ? `-${queryOf(req).from}` : ""}${queryOf(req).to ? `-to-${queryOf(req).to}` : ""}.csv`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.setHeader("X-NOSHASHI-Complete", String(complete));
  res.setHeader("X-NOSHASHI-Stopped-Because", stoppedBecause);
  res.setHeader("X-NOSHASHI-Searched-Min-Ledger", String(range.min));
  res.setHeader("X-NOSHASHI-Searched-Max-Ledger", String(range.max));
  if (oldestLedger) res.setHeader("X-NOSHASHI-Oldest-Ledger", String(oldestLedger));
  return res.status(200).send(toCsv(rows));
}
