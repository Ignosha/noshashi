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
  return {status:complete ? "CORROBORATED_SAMPLE" : "UNKNOWN",
    authorizationGranted:false, rows};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await batch(process.argv[2], process.argv.slice(3));
  console.log(JSON.stringify(result));
  if (result.status === "UNKNOWN") process.exitCode = 1;
}
