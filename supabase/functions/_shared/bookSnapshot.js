/** Reject old/mismatched book results for dated reports before summarizing.
 * Deliberately require the new date and provenance fields rather than
 * assuming that an endpoint honored its query. */
export function bookSnapshotError(reply, currency, issuer, at) {
  const index = reply?.ledger_index;
  const close = Date.parse(reply?.close_time);
  if (!reply || reply.currency !== currency.toUpperCase() || reply.issuer !== issuer || !Number.isSafeInteger(index) || index < 32570 || !/^[0-9A-Fa-f]{64}$/.test(reply.ledger_hash ?? "") || !Number.isFinite(close)) return "Book evidence identity or ledger provenance did not match the request.";
  for (const side of ["bid", "ask"]) {
    const quoted = reply.quoted?.[side], funded = reply.fillable?.[side], ratio = reply.fillable_ratio?.[side];
    const count = reply.offers_read?.[side + "s"];
    if (typeof quoted !== "number" || !Number.isFinite(quoted) || quoted < 0 || typeof funded !== "number" || !Number.isFinite(funded) || funded < 0 || funded > quoted || (quoted === 0 ? ratio !== null : typeof ratio !== "number" || !Number.isFinite(ratio) || Math.abs(ratio - funded / quoted) > 1e-9) || !Number.isSafeInteger(count) || count < 0 || count > 100) return "Book evidence depth or coverage was missing or inconsistent.";
  }
  if (at && (!Number.isFinite(Date.parse(at + "T23:59:59Z")) || reply.date !== at || close > Date.parse(at + "T23:59:59Z"))) return "The requested period-end book evidence could not be established.";
  return null;
}
