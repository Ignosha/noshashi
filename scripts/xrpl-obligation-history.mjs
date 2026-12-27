import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { measure } from "./xrpl-obligations.mjs";

function delta(current, prior) {
  const parts = [current, prior].map(value => value.split("."));
  const scale = Math.max(...parts.map(([,f=""])=>f.length));
  const [a,b] = parts.map(([n,f=""])=>BigInt(n+f.padEnd(scale,"0")));
  const digits = (a>=b ? a-b : b-a).toString().padStart(scale+1,"0");
  const fraction = scale ? digits.slice(-scale).replace(/0+$/,"") : "";
  return (a<b ? "-" : "") + digits.slice(0,digits.length-scale) + (fraction ? "."+fraction : "");
}

// One read-only sample per invocation. The local database is operator-owned.
export async function capture(file, symbol, hash, fetchFn=fetch, threshold=null) {
  const unknown = reason=>({status:"UNKNOWN",reason,delta:null,authorizationGranted:false});
  if (threshold !== null && (typeof threshold !== "string" || threshold.length > 96 ||
      !/^(0|[1-9]\d*)(\.\d+)?$/.test(threshold) || !/[1-9]/.test(threshold)))
    return unknown("INVALID_THRESHOLD");
  const sample = await measure(symbol,hash,fetchFn,"tatum");
  if (sample.status !== "CORROBORATED") return unknown(sample.reason);
  let db;
  try {
    db = new DatabaseSync(file);
    db.exec(`CREATE TABLE IF NOT EXISTS observations (
      issuer TEXT NOT NULL, currency TEXT NOT NULL, height INTEGER NOT NULL,
      hash TEXT NOT NULL, amount TEXT NOT NULL, evidence TEXT NOT NULL,
      PRIMARY KEY (issuer,currency,height));
      BEGIN IMMEDIATE`);
    const {account,currency,ledgerIndex,ledgerHash,amount} = sample;
    const last = db.prepare("SELECT * FROM observations WHERE issuer=? AND currency=? ORDER BY height DESC LIMIT 1")
      .get(account,currency);
    if (last && ledgerIndex < last.height) return unknown("REGRESSION");
    if (last && ledgerIndex === last.height) {
      if (ledgerHash !== last.hash || amount !== last.amount) return unknown("CONFLICT");
      return {...sample,status:"DUPLICATE",delta:null};
    }
    if (last && ledgerHash === last.hash) return unknown("CONFLICT");
    const change = last ? delta(amount,last.amount) : null;
    const thresholdReached = change === null || threshold === null ? null :
      !delta(change.replace(/^-/, ""),threshold).startsWith("-");
    db.prepare("INSERT INTO observations VALUES(?,?,?,?,?,?)")
      .run(account,currency,ledgerIndex,ledgerHash,amount,JSON.stringify({...sample,delta:change,threshold,thresholdReached}));
    db.exec("COMMIT");
    return {...sample,threshold,thresholdReached,previousLedgerHash:last?.hash ?? null,delta:change};
  } catch {
    return unknown("STORAGE_UNAVAILABLE");
  } finally {
    db?.close(); // rolls back any unfinished transaction
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file,symbol,hash] = process.argv.slice(2);
  if (!file || !symbol) throw Error("Expected database path, symbol and optional ledger hash");
  const result = await capture(file,symbol,hash,fetch,process.env.NOSHASHI_ABSOLUTE_THRESHOLD ?? null);
  console.log(JSON.stringify(result));
  if (result.status === "UNKNOWN") process.exitCode=1;
}
