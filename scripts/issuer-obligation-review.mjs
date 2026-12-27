#!/usr/bin/env node
// Local review of already-collected NOSHASHI stablecoin supply-log reports.
// Never calls a ledger, sends a notification, or claims issuer reserves.
import { readFile, stat } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { receiptFor } from "../api/_lib/asset-risk-receipt.js";
import { ASSETS, STABLECOIN_SCHEMA, compareDecimal, subtractDecimals } from "../api/_lib/stablecoin.js";
import { decimal } from "../api/_lib/rlusd.js";

const HASH = /^[0-9a-f]{64}$/i;
const LIMIT = "Comparison of saved, caller-supplied issuer obligation snapshots, not continuous coverage. Receipt checks detect content mismatch only; the unkeyed digest does not authenticate the source. Not total circulating supply, ownership, reserves, or an alert delivery receipt.";

function source(value) {
  if (typeof value !== "string" || value.length > 240) throw new Error("Missing source");
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) throw new Error("Invalid evidence source");
  return u.href;
}

async function point(report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) throw new Error("Invalid report");
  const {receipt, ...signed} = report;
  if (signed.schema !== STABLECOIN_SCHEMA || signed.network !== "XRPL Mainnet" || signed.kind !== "supply_log" ||
      receipt?.algorithm !== "SHA-256" || typeof receipt?.digest !== "string" || !HASH.test(receipt.digest) ||
      await receiptFor(signed) !== receipt.digest.toUpperCase()) throw new Error("Invalid supply-log evidence receipt");
  const known = typeof report.asset?.id === "string" && Object.hasOwn(ASSETS, report.asset.id) ? ASSETS[report.asset.id] : null;
  if (!known || known.issuer !== report.asset.issuer || known.currency !== report.asset.currency) throw new Error("Unknown or mismatched issuer asset");
  const l = report.ledger;
  const t = l?.closed_at;
  if (!Number.isSafeInteger(l?.index) || l.index < 32570 || typeof l.hash !== "string" || !HASH.test(l.hash) ||
      typeof t !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(t) ||
      !Number.isFinite(Date.parse(t)) || new Date(t).toISOString().replace(".000Z","Z") !== t.replace(".000Z","Z")) throw new Error("Missing or invalid ledger evidence");
  return { asset: known.id, issuer: known.issuer, currency: known.currency,
    ledger_index: l.index, ledger_hash: l.hash.toUpperCase(), closed_at: t,
    obligations: decimal(report.supply_on_xrpl), source: source(report.source), receipt_digest: receipt.digest.toUpperCase() };
}

export async function reviewObligations(reports, minChange) {
  const threshold = decimal(minChange);
  if (threshold === "0") throw new Error("Positive threshold required");
  if (!Array.isArray(reports) || reports.length < 2 || reports.length > 50) throw new Error("Supply 2–50 chronological saved supply-log reports");
  const points = [];
  const changes = [];
  for (const report of reports) {
    const next = await point(report);
    const prior = points.at(-1);
    if (prior) {
      if (prior.asset !== next.asset || prior.issuer !== next.issuer || prior.currency !== next.currency ||
          next.ledger_index <= prior.ledger_index || Date.parse(next.closed_at) < Date.parse(prior.closed_at) ||
          points.some(p => p.ledger_hash === next.ledger_hash)) throw new Error("Mixed assets or duplicate/reversed/conflicting ledger evidence");
      const change = subtractDecimals(next.obligations, prior.obligations);
      changes.push({ from_ledger: prior.ledger_index, from_hash: prior.ledger_hash, from_time: prior.closed_at, from_receipt_digest: prior.receipt_digest,
        to_ledger: next.ledger_index, to_hash: next.ledger_hash, to_time: next.closed_at, to_receipt_digest: next.receipt_digest,
        previous_obligations: prior.obligations, latest_obligations: next.obligations, change,
        threshold_reached: compareDecimal(change.replace(/^-/,""), threshold) >= 0 });
    }
    points.push(next);
  }
  return { schema: "noshashi.local-obligation-review.v1", metric: "reported_issuer_obligation_change", asset: points[0].asset, issuer: points[0].issuer,
    currency: points[0].currency, threshold, limitation: LIMIT, points, changes };
}

function csvCell(v) {
  let s = String(v ?? "");
  if (/^\s*[=+@-]|^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export function reviewCsv(review) {
  const columns = ["schema","metric","asset","issuer","currency","threshold","limitation","from_ledger","from_hash","from_time","from_receipt_digest","to_ledger","to_hash","to_time","to_receipt_digest","previous_obligations","latest_obligations","change","threshold_reached"];
  return [columns, ...review.changes.map(change=>columns.map(c=>Object.hasOwn(change,c)?change[c]:review[c]))].map(row=>row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
export async function runReview(args) {
  const [input, threshold, format="json"] = args;
  if (!input || !threshold || !["json", "csv"].includes(format) || args.length > 3) throw new Error("Usage: node scripts/issuer-obligation-review.mjs reports.json MIN_CHANGE [json|csv]");
  if ((await stat(input)).size > 1_048_576) throw new Error("Report input too large");
  const body = await readFile(input, "utf8");
  if (Buffer.byteLength(body) > 1_048_576) throw new Error("Report input too large");
  const reviewed = await reviewObligations(JSON.parse(body), threshold);
  return format === "csv" ? reviewCsv(reviewed) : JSON.stringify(reviewed, null, 2) + "\n";
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(await runReview(process.argv.slice(2))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
