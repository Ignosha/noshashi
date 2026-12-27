// Offline untrusted-record candidate discovery; never verifies settlement,
// accounts, invoice uniqueness beyond the supplied export, or posting.
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const HASH = /^[0-9A-Fa-f]{64}$/;
const ADDRESS_SHAPE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const validTag = n => n === null || (Number.isInteger(n) && n >= 0 && n <= 0xffffffff);
function memoIDs(memos) {
  if (!Array.isArray(memos)) return [];
  const result = new Set();
  for (const wrapper of memos) {
    const hex = wrapper?.Memo?.MemoData;
    // Exact ASCII invoice-reference convention only: no guessing encodings,
    // substrings, lowercasing, memo type heuristics or arbitrary text scans.
    if (typeof hex !== "string" || !/^(?:[0-9A-Fa-f]{2}){1,80}$/.test(hex)) continue;
    const value = Buffer.from(hex, "hex").toString("utf8");
    if (ID.test(value)) result.add(value);
  }
  return [...result];
}
export function memoCandidates(invoiceFile, ledger) {
  const account = ledger?.account;
  if (typeof account !== "string" || !ADDRESS_SHAPE.test(account) ||
      !Array.isArray(ledger.transactions) || ledger.transactions.length > 1000)
    throw new Error("Supply a bounded account_tx export (maximum 1,000 rows).");
  // Fully local input is untrusted; the upstream page's validation claim
  // can support per-row absence of a flag, never override explicit false.
  if (ledger.validated === false) throw new Error("The supplied page is explicitly unvalidated.");
  const hasRange = Object.hasOwn(ledger, "ledger_index_min") || Object.hasOwn(ledger, "ledger_index_max");
  const min = ledger.ledger_index_min, max = ledger.ledger_index_max;
  if (hasRange && (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min))
    throw new Error("Invalid supplied ledger range.");
  const invoices = invoiceFile?.invoices;
  if (!Array.isArray(invoices) || invoices.length < 1 || invoices.length > 25)
    throw new Error("Supply 1–25 invoices.");
  const byId = new Map();
  for (const invoice of invoices) {
    if (typeof invoice?.invoice_id !== "string" || !ID.test(invoice.invoice_id) || byId.has(invoice.invoice_id) ||
        invoice.destination !== account || !Object.hasOwn(invoice, "destination_tag") ||
        !validTag(invoice.destination_tag))
      throw new Error("Expected unique ASCII invoice references, the export's destination account, and explicit destination_tag (null or uint32).");
    byId.set(invoice.invoice_id, { ...invoice, hashes: new Set() });
  }
  const byHash = new Map();
  const conflictHashes = new Set();
  let ignoredRows = 0;
  for (const entry of ledger.transactions) {
    const tx = entry?.tx_json ?? entry?.tx;
    const meta = entry?.meta ?? entry?.metaData;
    const hash = entry?.hash ?? tx?.hash;
    if (typeof hash !== "string" || !HASH.test(hash)) { ignoredRows++; continue; }
    const key = hash.toUpperCase();
    const exact = JSON.stringify(entry);
    if (byHash.has(key)) {
      if (byHash.get(key) !== exact) conflictHashes.add(key);
      // An identical repeated record contributes once; a conflicting repeat
      // is considered below and cannot become a single candidate.
    } else byHash.set(key, exact);
    const index = entry?.ledger_index ?? tx?.ledger_index;
    if ((hasRange && (!Number.isSafeInteger(index) || index < min || index > max ||
          (entry?.ledger_index !== undefined && tx?.ledger_index !== undefined && entry.ledger_index !== tx.ledger_index))) ||
        entry?.validated === false || (entry?.validated !== true && ledger.validated !== true) || (entry?.hash && tx?.hash && entry.hash.toUpperCase() !== String(tx.hash).toUpperCase()) ||
        tx?.TransactionType !== "Payment" || meta?.TransactionResult !== "tesSUCCESS" ||
        tx?.Destination !== account || tx?.Account === account || typeof tx?.Account !== "string" ||
        !ADDRESS_SHAPE.test(tx.Account) || (Object.hasOwn(tx, "DestinationTag") &&
          (tx.DestinationTag === null || !validTag(tx.DestinationTag)))) {
      ignoredRows++;
      continue;
    }
    const ids = memoIDs(tx.Memos).filter(id => byId.has(id));
    if (ids.length > 1) conflictHashes.add(key);
    for (const id of ids) {
      const invoice = byId.get(id);
      if ((tx.DestinationTag ?? null) === invoice.destination_tag) invoice.hashes.add(key);
    }
  }
  return {
    schema: "noshashi.xrpl.unverified-invoice-candidates/1",
    account,
    supplied_records: ledger.transactions.length,
    supplied_coverage: {
      ledger_index_min: hasRange ? min : null,
      ledger_index_max: hasRange ? max : null,
      has_more_pages: typeof ledger.has_more_pages === "boolean" ? ledger.has_more_pages : null,
      completeness: "NOT_INDEPENDENTLY_VERIFIED",
      page_claims_validation: ledger.validated === true,
    },
    ignored_records: ignoredRows,
    limitations: [
      "Local import only; neither the export nor its validation flags are independently authenticated.",
      "Exact MemoData reference, destination and tag only. Amount, issuer, network, invoice status, external duplicates and bookkeeping are not verified.",
      "An absent candidate does not mean a payment is missing; the supplied export may be incomplete.",
      "A single observed candidate is not permission to post, credit, or resend. Review the candidate hash and invoice independently before taking action.",
    ],
    invoices: [...byId.values()].map(invoice => {
      const candidate_hashes = [...invoice.hashes].sort();
      const status = !candidate_hashes.length ? "NOT_OBSERVED_IN_EXPORT" :
        candidate_hashes.length !== 1 || candidate_hashes.some(hash => conflictHashes.has(hash))
          ? "AMBIGUOUS_IN_EXPORT" : "CANDIDATE_REQUIRES_REVIEW";
      return { invoice_id: invoice.invoice_id, destination: invoice.destination,
        destination_tag: invoice.destination_tag, candidate_hashes, status };
    }),
  };
}
