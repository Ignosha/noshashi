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
  return usable(raw.result) && !Object.hasOwn(raw.result, "result") ? raw.result : null;
}
