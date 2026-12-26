/** Bounded, validated account_tx evidence for the watcher's cursor. */
type Row = Record<string, any>;
export function validatedWatchPage(reply: Row, address: string, from: number, to: number, previousLedger: number) {
  if (reply?.account !== address || reply.ledger_index_min !== from || reply.ledger_index_max !== to) throw new Error("Watch account_tx account or range mismatch");
  if (reply.validated === false || !Array.isArray(reply.transactions)) throw new Error("Invalid watch account_tx evidence");
  if (!reply.transactions.length && (reply.validated !== true || reply.marker != null)) throw new Error("Unvalidated or nonprogressing empty watch page");
  let lastLedger = previousLedger;
  for (const row of reply.transactions) {
    const tx = row?.tx_json ?? row?.tx;
    const meta = row?.meta ?? row?.metaData;
    const hash = row?.hash ?? tx?.hash;
    const index = row?.ledger_index ?? tx?.ledger_index;
    if (!row || row.validated === false || (row.validated !== true && reply.validated !== true) ||
        typeof hash !== "string" || !/^[0-9a-f]{64}$/i.test(hash) ||
        !Number.isSafeInteger(index) || index < from || index > to || index < lastLedger ||
        typeof tx?.Account !== "string" || typeof tx?.TransactionType !== "string" ||
        typeof meta?.TransactionResult !== "string" ||
        (row.hash != null && tx.hash != null && String(row.hash).toUpperCase() !== String(tx.hash).toUpperCase()) ||
        (row.ledger_index != null && tx.ledger_index != null && row.ledger_index !== tx.ledger_index)) {
      throw new Error("Malformed, unvalidated, or out-of-order watch transaction");
    }
    lastLedger = index;
  }
  return { rows: reply.transactions as Row[], lastLedger };
}

/** A partial page can only establish completion through the prior ledger. */
export function watchFrontier(from: number, to: number, lastLedger: number, complete: boolean) {
  if (complete) return to;
  const frontier = lastLedger - 1;
  if (frontier < from) throw new Error("Watch page cap reached inside the first ledger; cursor retained");
  return frontier;
}

/** Refresh cadence is daily. This 36-hour bound is NOSHASHI's conservative
 * local screening policy, not a regulator-defined clearance guarantee. */
export function freshSanctionsSnapshot(asOf: string | null, listed: number, now = Date.now()) {
  const at = typeof asOf === "string" ? Date.parse(asOf) : NaN;
  return Number.isSafeInteger(listed) && listed > 0 && Number.isFinite(at) && Number.isFinite(now) && at <= now && now - at < 36 * 60 * 60 * 1000;
}

/** Read a bounded ascending range. Return only fully traversed ledger rows.
 * The caller may classify/screen/persist after the evidence boundary holds.
 */
export async function readValidatedWatchPages({
  address, from, to, fetchPage, maxPages = 2, hardPageCap = 10,
}: {
  address: string; from: number; to: number; fetchPage: (marker: unknown) => Promise<Row>;
  maxPages?: number; hardPageCap?: number;
}) {
  let marker: unknown;
  let lastLedger = from - 1;
  const seenMarkers = new Set<string>();
  const seenTransactions = new Set<string>();
  const rows: Row[] = [];
  for (let page = 0; page < maxPages || (lastLedger <= from && page < hardPageCap); page++) {
    const result = await fetchPage(marker);
    const parsed = validatedWatchPage(result, address, from, to, lastLedger);
    lastLedger = parsed.lastLedger;
    for (const row of parsed.rows) {
      const hash = String(row.hash ?? row.tx_json?.hash ?? row.tx?.hash).toUpperCase();
      if (seenTransactions.has(hash)) throw new Error("Duplicate watch transaction during pagination");
      seenTransactions.add(hash);
      rows.push(row);
    }
    marker = result.marker;
    if (marker == null) return { rows, processedTo: watchFrontier(from, to, lastLedger, true), complete: true };
    const markerKey = JSON.stringify(marker);
    if (seenMarkers.has(markerKey)) throw new Error("Watch pagination marker repeated");
    seenMarkers.add(markerKey);
  }
  const processedTo = watchFrontier(from, to, lastLedger, false);
  return { rows: rows.filter(row => (row.ledger_index ?? row.tx_json?.ledger_index ?? row.tx?.ledger_index) <= processedTo), processedTo, complete: false };
}

/** Strict evidence boundary for the legacy issuer/treasury alert worker.
 * Missing optional fields are meaningful only on a real validated AccountRoot.
 * No defaulting malformed Flags or unvalidated latest state to a clean account.
 */
export function validatedAlertAccount(reply: Row, account: string) {
  const index = typeof reply?.ledger_index === "string" && /^\d+$/.test(reply.ledger_index) ? Number(reply.ledger_index) : reply?.ledger_index;
  const data = reply?.account_data;
  if (reply?.validated !== true || reply.ledger_current_index !== undefined ||
      !Number.isSafeInteger(index) || index < 1 ||
      typeof data !== "object" || data === null || data.Account !== account ||
      data.LedgerEntryType !== "AccountRoot" || !Number.isInteger(data.Flags) ||
      data.Flags < 0 || data.Flags > 0xffffffff ||
      (data.TransferRate !== undefined && (!Number.isInteger(data.TransferRate) || data.TransferRate < 0 || data.TransferRate > 2_000_000_000))) {
    throw new Error("Unvalidated, malformed or mismatched alert account evidence");
  }
  if (data.RegularKey !== undefined && (typeof data.RegularKey !== "string" || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(data.RegularKey))) throw new Error("Invalid alert regular key");
  if (data.Domain !== undefined && (typeof data.Domain !== "string" || !/^(?:[A-Fa-f0-9]{2}){0,256}$/.test(data.Domain))) throw new Error("Invalid alert domain");
  // Signer list may be omitted (unknown), but a provided malformed list is
  // not proof that an issuer has removed the list.
  const lists = reply.signer_lists ?? data.signer_lists;
  if (lists !== undefined) {
    if (!Array.isArray(lists) || lists.length > 1) throw new Error("Invalid alert signer list");
    for (const list of lists) {
      if (!list || !Number.isSafeInteger(list.SignerQuorum) || list.SignerQuorum < 1 ||
          !Array.isArray(list.SignerEntries) || !list.SignerEntries.length) throw new Error("Invalid alert signer list");
      const seen = new Set<string>();
      let total = 0;
      for (const wrapped of list.SignerEntries) {
        const entry = wrapped?.SignerEntry ?? wrapped;
        if (!entry || typeof entry.Account !== "string" || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(entry.Account) ||
            entry.Account === account || seen.has(entry.Account) || !Number.isInteger(entry.SignerWeight) ||
            entry.SignerWeight < 1 || entry.SignerWeight > 0xffff) throw new Error("Invalid alert signer entry");
        seen.add(entry.Account);
        total += entry.SignerWeight;
      }
      if (list.SignerQuorum > total) throw new Error("Unreachable alert signer quorum");
    }
  }
  if (reply.signer_lists !== undefined && data.signer_lists !== undefined && JSON.stringify(reply.signer_lists) !== JSON.stringify(data.signer_lists)) throw new Error("Conflicting alert signer lists");
  return index as number;
}

export function validatedAlertLedger(reply: Row) {
  const index = typeof reply?.ledger_index === "string" && /^\d+$/.test(reply.ledger_index) ? Number(reply.ledger_index) : reply?.ledger_index;
  const hash = reply?.ledger_hash;
  if (reply?.validated !== true || reply.ledger_current_index !== undefined ||
      !Number.isSafeInteger(index) || index < 1 || typeof hash !== "string" || !/^[a-f0-9]{64}$/i.test(hash) ||
      (reply.ledger?.ledger_index !== undefined && Number(reply.ledger.ledger_index) !== index) ||
      (reply.ledger?.ledger_hash !== undefined && String(reply.ledger.ledger_hash).toUpperCase() !== hash.toUpperCase())) throw new Error("Invalid alert ledger anchor");
  return index as number;
}

export function advancingAlertLedger(previous: unknown, next: number) {
  if (!Number.isSafeInteger(next) || next < 1) return false;
  return previous == null || (typeof previous === "number" && Number.isSafeInteger(previous) && previous >= 1 && next > previous);
}
