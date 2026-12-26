/*
 * An issuer's authority history: every validated transaction the issuer
 * itself signed that changed what it can do to holders. Freeze and
 * clawback switched on or off, holders frozen or unfrozen, balances
 * clawed back, keys and signer lists changed, the transfer fee changed.
 *
 * The certificate (api/_lib/authority.js) says what an issuer can do now.
 * This says what it has done, and when, so a listing team or a holder can
 * see whether a power that is still there has ever been used.
 *
 * Read from account_tx on validated ledgers only, and only transactions
 * that succeeded (tesSUCCESS) and that the issuer sent. Payments, offers
 * and everything else that does not change authority are skipped.
 *
 * Coverage is reported for the server's searched ledger range, never
 * assumed for the account's entire lifetime. An account with a long payment
 * history may have more transactions than one request reads, so the
 * reading takes the earliest page (where setup happens) and the most
 * recent pages, and says whether anything in between went unread. A
 * history with a gap is never presented as complete.
 *
 * Pure except readIssuerHistory(), which does the ledger reads.
 */

import { rippleRpc, ADDRESS_RE, decodeCurrency } from "./authority.js";
import { canonical } from "./asset-risk-receipt.js";

export const HISTORY_SCHEMA = "noshashi.issuer-history.v1";

/** AccountSet flag numbers (SetFlag / ClearFlag), as rippled defines them. */
const ACCOUNT_FLAGS = {
  1: "require destination tags",
  2: "approval required to hold (RequireAuth)",
  3: "disallow XRP",
  4: "master key disabled",
  5: "account transaction id",
  6: "freeze permanently given up (NoFreeze)",
  7: "global freeze",
  8: "default rippling",
  9: "deposit authorization",
  10: "NFT minter authorized",
  12: "incoming NFT offers blocked",
  13: "incoming checks blocked",
  14: "incoming payment channels blocked",
  15: "incoming trust lines blocked",
  16: "clawback enabled (AllowTrustLineClawback)",
};

/** Which AccountSet flags change what an issuer can do to holders. */
const AUTHORITY_FLAGS = new Set([2, 4, 6, 7, 16]);

/** TrustSet flags an issuer uses on a holder's line. */
const TF_SET_AUTH = 0x00010000;
const TF_SET_FREEZE = 0x00100000;
const TF_CLEAR_FREEZE = 0x00200000;
const TF_SET_DEEP_FREEZE = 0x00400000;
const TF_CLEAR_DEEP_FREEZE = 0x00800000;

/** How serious an event is for someone holding the issuer's token. */
export const SEVERITY = { power_used: "power_used", power_change: "power_change", key_change: "key_change", info: "info" };

const RIPPLE_EPOCH = 946684800;

function whenOf(entry, tx) {
  if (entry.close_time_iso) return entry.close_time_iso;
  const date = tx.date ?? entry.date;
  return Number.isFinite(date) ? new Date((date + RIPPLE_EPOCH) * 1000).toISOString().replace(".000Z", "Z") : null;
}

function amountText(amount) {
  if (amount == null) return "";
  if (typeof amount === "string") return `${Number(amount) / 1e6} XRP`;
  return `${amount.value} ${decodeCurrency(amount.currency)}`;
}

/**
 * One account_tx entry (api_version 1 or 2) to a history event, or null
 * when it did not change the issuer's authority. `issuer` is the account
 * whose history this is: only transactions it sent count.
 */
export function eventOf(entry, issuer) {
  const tx = entry.tx_json ?? entry.tx ?? {};
  const meta = entry.meta ?? entry.metaData ?? {};
  if (tx.Account !== issuer) return null;
  if (meta.TransactionResult !== "tesSUCCESS") return null;
  if (entry.validated === false) return null;

  const base = {
    hash: entry.hash ?? tx.hash ?? null,
    ledger_index: entry.ledger_index ?? tx.ledger_index ?? null,
    date: whenOf(entry, tx),
    type: tx.TransactionType,
  };

  switch (tx.TransactionType) {
    case "AccountSet": {
      const out = [];
      if (Number.isInteger(tx.SetFlag) && AUTHORITY_FLAGS.has(tx.SetFlag)) {
        out.push(`Turned on: ${ACCOUNT_FLAGS[tx.SetFlag]}`);
      }
      if (Number.isInteger(tx.ClearFlag) && AUTHORITY_FLAGS.has(tx.ClearFlag)) {
        out.push(`Turned off: ${ACCOUNT_FLAGS[tx.ClearFlag]}`);
      }
      if (tx.TransferRate !== undefined) {
        const rate = Number(tx.TransferRate);
        out.push(rate === 0 || rate === 1e9 ? "Transfer fee removed" : `Transfer fee set to ${((rate - 1e9) / 1e7).toFixed(2).replace(/\.?0+$/, "")}%`);
      }
      if (!out.length) return null;
      const flag = tx.SetFlag ?? tx.ClearFlag;
      const severity = flag === 4 ? SEVERITY.key_change : SEVERITY.power_change;
      return { ...base, severity, summary: out.join("; ") };
    }
    case "SetRegularKey":
      return {
        ...base,
        severity: SEVERITY.key_change,
        summary: tx.RegularKey ? `Regular key set to ${tx.RegularKey}` : "Regular key removed",
      };
    case "SignerListSet": {
      const quorum = Number(tx.SignerQuorum ?? 0);
      const signers = tx.SignerEntries?.length ?? 0;
      return {
        ...base,
        severity: SEVERITY.key_change,
        summary: quorum === 0 ? "Signer list removed" : `Signer list set: ${signers} signer${signers === 1 ? "" : "s"}, quorum ${quorum}`,
      };
    }
    case "TrustSet": {
      const flags = Number(tx.Flags ?? 0);
      const holder = tx.LimitAmount?.issuer;
      const currency = decodeCurrency(tx.LimitAmount?.currency ?? "");
      const parts = [];
      if (flags & TF_SET_FREEZE) parts.push("froze");
      if (flags & TF_CLEAR_FREEZE) parts.push("unfroze");
      if (flags & TF_SET_DEEP_FREEZE) parts.push("deep-froze");
      if (flags & TF_CLEAR_DEEP_FREEZE) parts.push("lifted the deep freeze on");
      if (flags & TF_SET_AUTH) parts.push("authorized");
      if (!parts.length || !holder) return null;
      const used = flags & (TF_SET_FREEZE | TF_SET_DEEP_FREEZE);
      return {
        ...base,
        severity: used ? SEVERITY.power_used : SEVERITY.info,
        holder,
        currency: tx.LimitAmount.currency,
        actions: [
          [TF_SET_FREEZE, "SET_FREEZE"],
          [TF_CLEAR_FREEZE, "CLEAR_FREEZE"],
          [TF_SET_DEEP_FREEZE, "SET_DEEP_FREEZE"],
          [TF_CLEAR_DEEP_FREEZE, "CLEAR_DEEP_FREEZE"],
          [TF_SET_AUTH, "SET_AUTH"],
        ].filter(([flag]) => flags & flag).map(([, action]) => action),
        summary: `${parts.join(" and ").replace(/^./, (c) => c.toUpperCase())} the ${currency} line of ${holder}`,
      };
    }
    case "Clawback": {
      const amount = tx.Amount ?? {};
      return {
        ...base,
        severity: SEVERITY.power_used,
        holder: amount.issuer ?? tx.Holder ?? null,
        summary: `Clawed back ${amountText(amount)} from ${amount.issuer ?? tx.Holder ?? "a holder"}`,
      };
    }
    case "AMMClawback":
      return {
        ...base,
        severity: SEVERITY.power_used,
        holder: tx.Holder ?? null,
        summary: `Clawed back ${amountText(tx.Amount ?? tx.Asset)} from an AMM position held by ${tx.Holder ?? "a holder"}`,
      };
    case "AccountDelete":
      return { ...base, severity: SEVERITY.key_change, summary: "Account deleted" };
    default:
      return null;
  }
}

/**
 * The events from one or more pages of account_tx, oldest first, each
 * transaction once (the earliest and the latest windows can overlap on a
 * short history).
 */
export function eventsFrom(entries, issuer) {
  const seen = new Set();
  const out = [];
  for (const entry of entries) {
    const event = eventOf(entry, issuer);
    if (!event) continue;
    const key = event.hash?.toUpperCase() ?? `${event.ledger_index}:${event.summary}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(event);
  }
  return out.sort((a, b) => (a.ledger_index ?? 0) - (b.ledger_index ?? 0));
}

/** Counts a reader can say in one line: how often each power was used. */
export function tally(events) {
  const count = (pred) => events.filter(pred).length;
  return {
    // The event classifier identifies set-freeze/deep-freeze flags, not prose.
    freezes: count((e) => e.type === "TrustSet" && e.severity === SEVERITY.power_used),
    clawbacks: count((e) => e.type === "Clawback" || e.type === "AMMClawback"),
    key_changes: count((e) => e.severity === SEVERITY.key_change),
    power_changes: count((e) => e.severity === SEVERITY.power_change),
  };
}

const PAGE = 200;

function transactionHash(entry) {
  return entry?.hash ?? entry?.tx_json?.hash ?? entry?.tx?.hash;
}

/** Validate evidence before an empty/malformed page can certify history. */
function historyPage(reply, issuer, expectedRange) {
  if (reply?.account !== issuer) throw new Error("account_tx account mismatch");
  if (!reply || !Array.isArray(reply.transactions)) throw new Error("Invalid account_tx transactions");
  if (reply.validated === false) throw new Error("Unvalidated account_tx response");
  const min = reply.ledger_index_min;
  const max = reply.ledger_index_max;
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min) {
    throw new Error("Missing or invalid account_tx ledger range");
  }
  if (expectedRange && (min !== expectedRange.ledger_index_min || max !== expectedRange.ledger_index_max)) {
    throw new Error("account_tx ledger range changed during pagination");
  }
  if (!reply.transactions.length && reply.validated !== true) throw new Error("Unvalidated empty account_tx response");
  for (const entry of reply.transactions) {
    if (!entry || entry.validated === false || (entry.validated !== true && reply.validated !== true)) {
      throw new Error("Unvalidated account_tx transaction");
    }
    const hash = transactionHash(entry);
    if (typeof hash !== "string" || !/^[0-9a-f]{64}$/i.test(hash)) throw new Error("Invalid account_tx transaction hash");
    const tx = entry.tx_json ?? entry.tx;
    const meta = entry.meta ?? entry.metaData;
    const index = entry.ledger_index ?? tx?.ledger_index;
    if (entry.hash && tx?.hash && entry.hash.toUpperCase() !== String(tx.hash).toUpperCase()) throw new Error("Conflicting transaction hash");
    if (entry.ledger_index !== undefined && tx?.ledger_index !== undefined && entry.ledger_index !== tx.ledger_index) throw new Error("Conflicting transaction ledger index");
    if (!tx || typeof tx.Account !== "string" || typeof tx.TransactionType !== "string" ||
        typeof meta?.TransactionResult !== "string" || !Number.isSafeInteger(index) || index < min || index > max) {
      throw new Error("Malformed account_tx transaction evidence");
    }
  }
  return { transactions: reply.transactions, range: { ledger_index_min: min, ledger_index_max: max } };
}

/**
 * Read an issuer's authority history from public XRPL servers. Pin the
 * searched range returned by the first page: account_tx can otherwise
 * choose a different range based on each server's available history.
 * "Complete" means this reported range was traversed, not that the server
 * has every ledger since the issuer was created.
 */
export async function readIssuerHistory(issuer, { recentPages = 4, rpc = rippleRpc } = {}) {
  if (!ADDRESS_RE.test(issuer)) throw new Error("Not an XRPL classic address");
  const params = { account: issuer, limit: PAGE, api_version: 2 };

  const first = await rpc("account_tx", { ...params, ledger_index_min: -1, ledger_index_max: -1, forward: true }, 15000);
  const { transactions: earliest, range } = historyPage(first, issuer);
  const entries = [];
  const seenEntries = new Map();
  // Identical overlapping transactions are normal, contradictory ones are not.
  const add = (batch) => {
    for (const entry of batch) {
      const key = transactionHash(entry).toUpperCase();
      const tx = { ...(entry.tx_json ?? entry.tx) };
      delete tx.hash;
      delete tx.ledger_index;
      const snapshot = canonical({ tx, meta: entry.meta ?? entry.metaData, index: entry.ledger_index ?? (entry.tx_json ?? entry.tx).ledger_index });
      if (seenEntries.has(key) && seenEntries.get(key) !== snapshot) throw new Error("Conflicting duplicate transaction evidence");
      if (!seenEntries.has(key)) {
        seenEntries.set(key, snapshot);
        entries.push(entry);
      }
    }
  };
  add(earliest);
  let complete = !first.marker;
  let read = earliest.length;
  if (!complete) {
    const earliestHashes = new Set(earliest.map((e) => transactionHash(e).toUpperCase()));
    let marker;
    const seenMarkers = new Set();
    for (let page = 0; page < recentPages; page += 1) {
      const reply = await rpc("account_tx", { ...params, ledger_index_min: range.ledger_index_min, ledger_index_max: range.ledger_index_max, forward: false, ...(marker ? { marker } : {}) }, 15000);
      const { transactions: txs } = historyPage(reply, issuer, range);
      read += txs.length;
      add(txs);
      if (txs.some((e) => earliestHashes.has(transactionHash(e).toUpperCase()))) {
        complete = true;
        break;
      }
      // Exhaustion without overlap contradicts the forward page. Do not
      // certify complete history using an inconsistent server response.
      if (!reply.marker) break;
      marker = reply.marker;
      const markerKey = JSON.stringify(marker);
      if (seenMarkers.has(markerKey)) break;
      seenMarkers.add(markerKey);
    }
  }

  const events = eventsFrom(entries, issuer);
  const rangeText = `${range.ledger_index_min}–${range.ledger_index_max}`;
  return {
    schema: HISTORY_SCHEMA,
    issuer,
    read_at: new Date().toISOString(),
    validated_to: range.ledger_index_max,
    coverage: {
      complete,
      ...range,
      transactions_read: read,
      note: complete
        ? `Every transaction returned for the account in the searched ledger range (${rangeText}) was read; earlier unavailable ledgers are not covered.`
        : `Read ${read} transaction rows in the searched ledger range (${rangeText}), including overlap. The middle may not have been read; older unavailable ledgers are not covered.`,
    },
    tally: tally(events),
    events,
  };
}


// Every CSV row bears the coverage scope; a zero-event read still emits a
// coverage-only row. Escape formula-leading text for spreadsheet consumers.
function csvCell(value) {
  let text = String(value ?? "");
  if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
export function issuerHistoryCsv(history) {
  const columns = ["schema", "issuer", "read_at", "range_min", "range_max", "coverage_complete", "transactions_read", "scope", "hash", "ledger_index", "date", "type", "severity", "holder", "currency", "actions", "summary"];
  const prefix = [history.schema, history.issuer, history.read_at, history.coverage.ledger_index_min, history.coverage.ledger_index_max, history.coverage.complete, history.coverage.transactions_read, history.coverage.note];
  const rows = history.events.length ? history.events.map(e => [...prefix, e.hash, e.ledger_index, e.date, e.type, e.severity, e.holder, e.currency, e.actions?.join("|"), e.summary]) : [[...prefix, ...Array(9).fill("")]];
  return [columns, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
