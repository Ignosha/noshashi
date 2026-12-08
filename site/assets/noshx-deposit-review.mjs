/**
 * NOSHX's read-only review compares two public XRPL Mainnet responses.
 * Accounting records, when supplied, never leave the browser. It does not
 * verify account ownership, approve a payment, or change the books.
 */
const ENDPOINTS = ["wss://s1.ripple.com", "wss://s2.ripple.com"];
const RLUSD_ISSUER = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const RLUSD_CODE = "524C555344000000000000000000000000000000";
const HASH = /^[0-9a-f]{64}$/i;
const ADDRESS_SHAPE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const RULE = "noshx-rlusd-review/v1";
const UNKNOWN = "Credit status unknown.";
const NO_SOURCE = "No paired, validated ledger evidence.";
const DO_NOT_RESEND = " Do not resend on this evidence alone.";

function hashKey(value) {
  return typeof value === "string" && HASH.test(value.trim()) ? value.trim().toUpperCase() : null;
}

// Normalize coefficients and powers of ten without floating-point arithmetic.
// Bounds on input and exponent avoid pathological strings and memory use.
function decimal(value) {
  if (typeof value !== "string" || value.length > 120) return null;
  const m = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,3}))?$/.exec(value.trim());
  if (!m || Math.abs(Number(m[3] ?? 0)) > 120) return null;
  const significant = (m[1] + (m[2] ?? "")).replace(/^0+/, "");
  if (!significant) return { key: "0", display: "0" };
  const digits = significant.replace(/0+$/, "");
  const power = Number(m[3] ?? 0) - (m[2] ?? "").length + significant.length - digits.length;
  const point = digits.length + power;
  const display = point > 24 || point < -8
    ? digits[0] + (digits.length > 1 ? "." + digits.slice(1) : "") + "e" + (point - 1)
    : point <= 0
      ? "0." + "0".repeat(-point) + digits
      : point >= digits.length
        ? digits + "0".repeat(point - digits.length)
        : digits.slice(0, point) + "." + digits.slice(point);
  return { key: digits + ":" + power, display };
}

function currency(value, allowLabel = false) {
  if (typeof value !== "string") return null;
  if (allowLabel && value === "RLUSD") return RLUSD_CODE;
  if (/^[0-9A-Fa-f]{40}$/.test(value)) return value.toUpperCase();
  return /^[!-~]{3}$/.test(value) ? value : null;
}

function normalizedReply(reply, requested) {
  const r = reply?.result, t = r?.tx_json, meta = r?.meta;
  if (reply?.status !== "success" || r?.validated !== true ||
      hashKey(r.hash) !== requested || !hashKey(r.ledger_hash) ||
      !Number.isSafeInteger(r.ledger_index) || r.ledger_index <= 0 ||
      typeof t?.TransactionType !== "string" ||
      typeof meta?.TransactionResult !== "string") return null;
  const base = { hash: requested, ledgerHash: hashKey(r.ledger_hash), ledger: r.ledger_index,
    type: t.TransactionType, result: meta.TransactionResult };
  if (base.type !== "Payment" || base.result !== "tesSUCCESS") return base;
  if (typeof t.Destination !== "string" || !ADDRESS_SHAPE.test(t.Destination)) return null;
  if (t.DestinationTag !== undefined &&
      (!Number.isInteger(t.DestinationTag) || t.DestinationTag < 0 || t.DestinationTag > 0xffffffff)) return null;
  const delivered = meta.delivered_amount;
  const context = { ...base, destination: t.Destination, tag: t.DestinationTag ?? null };
  if (typeof delivered === "string" && /^\d{1,30}$/.test(delivered) && decimal(delivered)?.key !== "0") {
    return { ...context, asset: "XRP", amount: decimal(delivered) };
  }
  const amount = decimal(delivered?.value), code = currency(delivered?.currency);
  if (!code || !amount || amount.key === "0" || typeof delivered?.issuer !== "string" ||
      !ADDRESS_SHAPE.test(delivered.issuer)) return null;
  return { ...context, asset: code, issuer: delivered.issuer, amount };
}

function fetchLedgerReply(url, hash) {
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(url); } catch { reject(new Error("Ledger connection unavailable.")); return; }
    let done = false;
    const timeout = setTimeout(() => finish(null), 9000);
    function finish(reply) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
      try { ws.close(); } catch { /* No open connection. */ }
      if (reply) resolve(reply);
      else reject(new Error("Ledger response unavailable."));
    }
    ws.onopen = () => {
      try { ws.send(JSON.stringify({ id: 1, command: "tx", transaction: hash, api_version: 2 })); }
      catch { finish(null); }
    };
    ws.onclose = ws.onerror = () => finish(null);
    ws.onmessage = (event) => {
      try {
        if (typeof event.data !== "string" || event.data.length > 2_000_000) return finish(null);
        const parsed = JSON.parse(event.data);
        if (parsed?.id === 1) finish(parsed);
      } catch { finish(null); }
    };
  });
}

function result(status, arrived, books, next, source = NO_SOURCE, href = "") {
  return { status, arrived, books, next, source: source + " Rule: " + RULE + ".", href };
}

export async function reviewDeposit(hash, accounting = null, lookup = fetchLedgerReply) {
  const key = hashKey(hash);
  if (!key) return result("Invalid transaction hash", "Not checked.", UNKNOWN, "Enter one 64-character XRPL transaction hash.");
  const reads = await Promise.allSettled(ENDPOINTS.map(async url => normalizedReply(await lookup(url, key), key)));
  const [a, b] = reads.map(r => r.status === "fulfilled" ? r.value : null);
  if (!a || !b) return result("Ledger evidence unavailable", "Not confirmed.", UNKNOWN,
    "Wait for both public Mainnet servers to return complete validated evidence, then recheck." + DO_NOT_RESEND);
  if (JSON.stringify(a) !== JSON.stringify(b)) return result("Ledger sources disagree", "Not confirmed.", UNKNOWN,
    "Compare the two Mainnet readings again before deciding." + DO_NOT_RESEND, "The two Mainnet servers returned different validated facts.");
  const source = "s1.ripple.com and s2.ripple.com agree · XRPL Mainnet ledger " + a.ledger + ".";
  const href = "https://livenet.xrpl.org/transactions/" + key;
  if (a.type !== "Payment") return result("Outside RLUSD scope", "This is not a Payment transaction.", UNKNOWN,
    "Use an XRPL Mainnet RLUSD Payment hash.", source, href);
  if (a.result !== "tesSUCCESS") return result("Payment did not succeed", "Both servers confirm the validated payment did not succeed.", UNKNOWN,
    "Review the transaction result before deciding how to proceed." + DO_NOT_RESEND, source, href);
  if (a.asset !== RLUSD_CODE || a.issuer !== RLUSD_ISSUER) return result("Outside RLUSD scope",
    "The confirmed payment did not deliver official XRPL Mainnet RLUSD.", UNKNOWN,
    "Use the matching payment review tool for the delivered asset.", source, href);
  const arrived = a.amount.display + " RLUSD delivered on-chain.";
  const rows = accounting?.credits;
  if (accounting?.creditExportComplete !== true || !Array.isArray(rows) || rows.length > 10_000) {
    return result("Credit status unknown", arrived, UNKNOWN,
      "Check a complete credit export for this hash before closing the case." + DO_NOT_RESEND, source, href);
  }
  // Missing/malformed row identifiers make it impossible to know that all
  // relevant rows were considered, including when none appears to match.
  if (rows.some(row => !hashKey(row?.txHash))) {
    return result("Credit status unknown", arrived, UNKNOWN,
      "Use a complete export with a valid txHash on every row." + DO_NOT_RESEND, source, href);
  }
  const matches = rows.filter(row => hashKey(row.txHash) === key);
  if (!matches.length) return result("No matching credit in export", arrived,
    "0 matching rows in the export marked complete.", "Confirm the export covers this deposit and check the posting workflow." + DO_NOT_RESEND, source, href);
  if (matches.some(row => !decimal(row.amount) || !currency(row.currency, true) ||
    typeof row.issuer !== "string" || !ADDRESS_SHAPE.test(row.issuer))) {
    return result("Credit status unknown", arrived, UNKNOWN,
      "Check the matched rows for valid amount, currency and issuer fields." + DO_NOT_RESEND, source, href);
  }
  const different = matches.some(row => decimal(row.amount).key !== a.amount.key ||
    currency(row.currency, true) !== a.asset || row.issuer !== a.issuer);
  if (matches.length > 1 && different) return result("Credit mismatch", arrived,
    matches.length + " rows match the hash, but at least one amount, currency, or issuer differs.",
    "Investigate the discrepancy and possible duplicate postings before closing the case." + DO_NOT_RESEND, source, href);
  if (matches.length > 1) return result("Duplicate credit", arrived,
    matches.length + " credit rows match the same hash in the supplied export.",
    "Review all matching postings before closing the case. Do not automatically reverse or resend.", source, href);
  if (different) {
    return result("Credit mismatch", arrived, "One row matches the hash, but its amount, currency, or issuer differs.",
      "Compare the credit row against the delivered amount and asset before closing." + DO_NOT_RESEND, source, href);
  }
  return result("Credited once", arrived, "One matching RLUSD credit with the same delivered amount in the supplied export.",
    "Record the evidence after confirming your export covers the relevant account and time window.", source, href);
}

// A fixed-format summary omits raw rows, addresses, transaction links and the
// original input text. The public transaction link is shown separately.
export function summarizeReview(review) {
  return [
    "NOSHX · RLUSD deposit review",
    "Result: " + review.status,
    "What arrived: " + review.arrived,
    "What the books show: " + review.books,
    "What to do next: " + review.next,
    "Evidence: " + review.source,
    "No raw accounting records included. This does not authorize any payment.",
  ].join("\n");
}
