// Accept either a direct result or one JSON-RPC wrapper. Never recover
// ledger fields from the wrapper when an explicit result is invalid.
function usable(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (!Object.hasOwn(value, "status") || value.status === "success") &&
    !["error", "error_code", "error_message"].some(key => Object.hasOwn(value, key));
}

export function evidenceResult(raw) {
  if (!usable(raw)) return null;
  if (!Object.hasOwn(raw, "result")) return raw;
  // A wrapper may carry transport metadata, but only one object can supply
  // ledger evidence. Never choose between two competing representations.
  if (["validated", "ledger_index", "ledger_hash", "hash", "tx_json", "meta",
       "TransactionType", "Account", "Destination", "DestinationTag",
       "account_data", "account_flags", "ledger_entry", "node", "node_binary", "index"].some(key => Object.hasOwn(raw, key)))
    return null;
  return usable(raw.result) && !Object.hasOwn(raw.result, "result") ? raw.result : null;
}

// Call only after validating the enclosing ledger. A nested transaction or
// ledger entry may repeat its pin, but cannot supply a second RPC result.
export function consistentLedgerPayload(envelope, payload) {
  return usable(payload) &&
    !["result", "meta", "tx_json"].some(key => Object.hasOwn(payload, key)) &&
    (!Object.hasOwn(payload, "validated") || payload.validated === true) &&
    (!Object.hasOwn(payload, "ledger_index") || payload.ledger_index === envelope.ledger_index) &&
    (!Object.hasOwn(payload, "ledger_hash") || (typeof payload.ledger_hash === "string" &&
      payload.ledger_hash.toUpperCase() === envelope.ledger_hash.toUpperCase()));
}

// The ledger object ID is distinct from the ledger height and ledger hash.
// Reject contradictory IDs without assuming an omitted ID was authenticated.
export function consistentObjectIds(...objects) {
  const ids = objects.filter(o=>Object.hasOwn(o,"index")).map(o=>o.index);
  return ids.every(id=>typeof id==="string" && /^[A-Fa-f0-9]{64}$/.test(id)) &&
    new Set(ids.map(id=>id.toUpperCase())).size <= 1;
}
