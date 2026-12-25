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
