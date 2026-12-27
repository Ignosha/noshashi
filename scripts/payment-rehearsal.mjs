/**
 * Rehearses case review on real public payments from a pinned ledger onward.
 * The payer's requested amount, recipient and tag stand in for a customer's
 * instruction. No customer data, approvals or signing keys are involved.
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { corroborateAutopsy } from "./autopsy-gateway.mjs";
import { reviewInstitutionalCase } from "./institutional-case-review.mjs";
import { PROFILES } from "./xrpl-coverage-batch.mjs";

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const asset = amount => typeof amount === "string" ? null : {issuer:amount.issuer, currency:amount.currency};
const value = amount => typeof amount === "string" ? amount : amount.value;

/** Expected outcome comes from the sampled ledger, not from the code under test. */
export function classify({tx_json:tx, meta}) {
  if (meta.TransactionResult !== "tesSUCCESS") return "FAILED";
  const [asked, got] = [tx.DeliverMax ?? tx.Amount, meta.delivered_amount];
  if (typeof asked !== typeof got) return "SHORT";
  if (typeof asked === "string") return asked === got ? "FULL" : "SHORT";
  if (!asked?.issuer || !asked.currency) return "UNSUPPORTED"; // For example an MPT.
  return ["issuer","currency","value"].every(k => asked[k] === got?.[k]) ? "FULL" : "SHORT";
}

function caseFor(entry, change = {}) {
  const tx = entry.tx_json, amount = tx.DeliverMax ?? tx.Amount;
  const snapshot = {network:"xrpl-mainnet", transactionHash:entry.hash, ledgerIndex:entry.ledger_index,
    ledgerHash:entry.ledger_hash, destination:change.destination ?? tx.Destination,
    destinationTagRequired:false, issuerGlobalFreeze:false, trustLineFrozen:false, trustLineAuthorized:true,
    policyVersion:"rehearsal"};
  return {hash:entry.hash, approved:snapshot, current:snapshot, expectedPayment:{asset:asset(amount),
    value:change.value ?? value(amount),
    destinationTag:Object.hasOwn(change, "tag") ? change.tag : tx.DestinationTag ?? null}};
}

export async function rehearse(entry, lookup) {
  const report = await lookup(entry.hash).catch(() => null);
  const run = change => reviewInstitutionalCase(caseFor(entry, change), {lookup:async () => report});
  const expected = classify(entry), tx = entry.tx_json;
  const plain = await run();
  const altered = [];
  for (const change of [{value:value(tx.DeliverMax ?? tx.Amount) + "1"},
      {tag:((tx.DestinationTag ?? 0) + 1) % 0x100000000},
      {destination:tx.Destination === "rrrrrrrrrrrrrrrrrrrrrhoLvTp" ? tx.Account : "rrrrrrrrrrrrrrrrrrrrrhoLvTp"}])
    altered.push((await run(change)).paymentComparison === "MATCH");
  const outcome = report?.status !== "VERIFIED_FACT" ? "UNKNOWN" :
    plain.paymentComparison === "MATCH" ? "MATCH" : "NO_MATCH";
  return {hash:entry.hash, expected, outcome, reasonCodes:plain.reasonCodes,
    // The one unacceptable result: calling a payment matched when it is not.
    falseMatch:(outcome === "MATCH" && expected !== "FULL") || altered.some(Boolean),
    missedMatch:outcome === "NO_MATCH" && expected === "FULL",
    released:plain.verdict !== "HOLD" || plain.authorizationGranted !== false};
}

export async function samplePayments(start, count, fetchFn = fetch) {
  const sample = [];
  for (let index = start; sample.length < count && index < start + 50; index++) {
    const reply = await fetchFn(PROFILES.ripple[1].url, {method:"POST", redirect:"error",
      signal:AbortSignal.timeout(20000), headers:{"content-type":"application/json"},
      body:JSON.stringify({method:"ledger", params:[{ledger_index:index, transactions:true, expand:true, api_version:2}]})});
    const result = (await reply.json()).result;
    if (result?.validated !== true || result.ledger_index !== index) throw Error("LEDGER_UNAVAILABLE");
    // Ledger order, no filtering by result, so failed and partial payments stay in.
    sample.push(...result.ledger.transactions.filter(t => t.tx_json?.TransactionType === "Payment")
      .sort((a, b) => a.meta.TransactionIndex - b.meta.TransactionIndex)
      .map(t => ({...t, ledger_index:index, ledger_hash:result.ledger_hash})));
  }
  if (sample.length < count) throw Error("SAMPLE_TOO_SMALL");
  return sample.slice(0, count);
}

export function summarize(rows) {
  const tally = key => rows.reduce((all, row) => ({...all, [row[key]]:(all[row[key]] ?? 0) + 1}), {});
  const count = key => rows.filter(row => row[key]).length;
  const failures = {falseMatches:count("falseMatch"), missedMatches:count("missedMatch"), released:count("released")};
  const unknown = rows.filter(row => row.outcome === "UNKNOWN").length;
  return {status:!rows.length || Object.values(failures).some(Boolean) ? "FAIL" : unknown ? "INCOMPLETE" : "PASS",
    payments:rows.length, expected:tally("expected"), outcomes:tally("outcome"), ...failures};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, start, count = "50"] = process.argv.slice(2);
  if (!file || !/^\d+$/.test(start ?? "") || !/^[1-9]\d{0,2}$/.test(count))
    throw Error("Usage: payment-rehearsal.mjs OUT.json START_LEDGER_INDEX [COUNT]");
  const sample = await samplePayments(Number(start), Number(count));
  const lookup = async hash => {
    let report;
    for (let n = 0; n < 3; n++) {
      if (n) await wait(2000 * n);
      report = await corroborateAutopsy(hash, {servers:PROFILES.ripple});
      if (report.reasonCodes[0] !== "INDEPENDENT_EVIDENCE_UNAVAILABLE") break;
    }
    return report;
  };
  const rows = [];
  for (let n = 0; n < sample.length; n += 4) // Four at a time stays within public limits.
    rows.push(...await Promise.all(sample.slice(n, n + 4).map(entry => rehearse(entry, lookup))));
  const report = {schema:"noshashi.payment-rehearsal.research.v0", observedAt:new Date().toISOString(),
    startLedger:Number(start), providers:PROFILES.ripple.map(p => p.name), summary:summarize(rows), rows};
  writeFileSync(file, JSON.stringify(report, null, 1) + "\n", {flag:"wx"});
  console.log(JSON.stringify(report.summary, null, 2));
  if (report.summary.status !== "PASS") process.exitCode = 1;
}
