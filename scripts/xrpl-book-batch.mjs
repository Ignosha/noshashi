import { pathToFileURL } from "node:url";
import { fundedBook } from "./xrpl-funded-book.mjs";

export async function batch(hash, symbols, fetchFn = fetch) {
  const rows = [];
  for (const symbol of new Set(symbols)) {
    const result = await fundedBook(symbol, hash, fetchFn);
    rows.push({symbol, ...result});
  }
  const complete = rows.length > 0 && rows.every(row =>
    row.status === "CORROBORATED_SAMPLE" && row.ledgerIndex === rows[0].ledgerIndex);
  // Never pool coverage across inconsistent ledger observations.
  const samples = rows.filter(row => row.status === "CORROBORATED_SAMPLE" &&
    row.ledgerHash === hash && Number.isSafeInteger(row.ledgerIndex) && row.ledgerIndex > 0);
  const issuers = new Set(samples.map(row => row.asset.issuer));
  const consistent = new Set(samples.map(row => row.ledgerIndex)).size === 1;
  const uniqueIssuers = consistent ? [...issuers].sort() : [];
  return {uniqueIssuers, uniqueIssuerCount:uniqueIssuers.length, status:complete ? "CORROBORATED_SAMPLE" : "UNKNOWN",
    authorizationGranted:false, rows};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await batch(process.argv[2], process.argv.slice(3));
  console.log(JSON.stringify(result));
  if (result.status === "UNKNOWN") process.exitCode = 1;
}
