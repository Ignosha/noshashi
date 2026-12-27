import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classify, rehearse, samplePayments, summarize } from "./payment-rehearsal.mjs";

const hash = "A".repeat(64), ledger_hash = "B".repeat(64);
const to = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY", from = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
const entry = (delivered = "10", code = "tesSUCCESS") => ({hash, ledger_hash, ledger_index:7,
  tx_json:{TransactionType:"Payment", Account:from, Destination:to, DeliverMax:"10"},
  meta:{TransactionResult:code, TransactionIndex:0, delivered_amount:delivered}});
const report = (amount = "10", code = "tesSUCCESS") => async () => ({schema:"noshashi.autopsy.v1", network:"xrpl-mainnet", hash,
  status:"VERIFIED_FACT", validated:true, simulated:false, provenance:"two-rpc-providers", evidenceSources:["a","b"],
  ledgerIndex:7, ledgerHash:ledger_hash, resultCode:code, disposition:code === "tesSUCCESS" ? "SUCCESS" : "FAILED",
  paymentSource:from, paymentDestination:to, paymentDestinationTag:null, paymentAsset:null,
  deliveredAmount:code === "tesSUCCESS" ? {unit:"drops", value:amount} : null, reasonCodes:[]});

test("full, short, failed and unsupported payments are told apart", () => {
  assert.equal(classify(entry()), "FULL");
  assert.equal(classify(entry("9")), "SHORT");
  assert.equal(classify(entry(undefined, "tecPATH_DRY")), "FAILED");
  const token = {issuer:from, currency:"USD", value:"1"};
  const issued = got => { const e = entry(got); e.tx_json.DeliverMax = token; return e; };
  assert.equal(classify(issued({...token})), "FULL");
  assert.equal(classify(issued({...token, value:"0.5"})), "SHORT");
  assert.equal(classify(issued("10")), "SHORT");
  const mpt = entry({mpt_issuance_id:"0", value:"1"}); mpt.tx_json.DeliverMax = {mpt_issuance_id:"0", value:"1"};
  assert.equal(classify(mpt), "UNSUPPORTED");
});

test("only a full payment matches, and altered instructions never do", async () => {
  const full = await rehearse(entry(), report());
  assert.equal(full.outcome, "MATCH");
  assert.equal(full.falseMatch, false);
  assert.equal(full.released, false);
  assert.equal((await rehearse(entry("9"), report("9"))).outcome, "NO_MATCH");
  assert.equal((await rehearse(entry(undefined, "tecPATH_DRY"), report(null, "tecPATH_DRY"))).outcome, "NO_MATCH");
});

test("a wrong or missing report is caught instead of passing", async () => {
  // Evidence claiming full delivery for a payment the ledger shows as short.
  const wrong = await rehearse(entry("9"), report("10"));
  assert.equal(wrong.falseMatch, true);
  assert.equal(summarize([wrong]).status, "FAIL");
  const missed = await rehearse(entry(), report("9"));
  assert.equal(summarize([missed]).status, "FAIL");
  const offline = await rehearse(entry(), async () => { throw Error("offline"); });
  assert.equal(offline.outcome, "UNKNOWN");
  assert.equal(summarize([offline]).status, "INCOMPLETE");
  assert.equal(summarize([]).status, "FAIL");
});

test("sampling keeps ledger order and refuses unvalidated ledgers", async () => {
  const ledger = validated => async (_url, options) => Response.json({result:{validated, ledger_hash,
    ledger_index:JSON.parse(options.body).params[0].ledger_index, ledger:{transactions:[
      {...entry(), hash:"2", meta:{TransactionIndex:2}}, {tx_json:{TransactionType:"OfferCreate"}, meta:{TransactionIndex:0}},
      {...entry(), hash:"1", meta:{TransactionIndex:1}}]}}});
  assert.deepEqual((await samplePayments(7, 3, ledger(true))).map(t => [t.hash, t.ledger_index]), [["1",7],["2",7],["1",8]]);
  await assert.rejects(samplePayments(7, 1, ledger(false)), /LEDGER_UNAVAILABLE/);
});

test("the recorded mainnet rehearsal agrees with its rows", () => {
  const recorded = JSON.parse(readFileSync(new URL("../docs/evidence/payment-rehearsal-2026-12-26.json", import.meta.url), "utf8"));
  assert.deepEqual(summarize(recorded.rows), recorded.summary);
  assert.equal(new Set(recorded.rows.map(row => row.hash)).size, 400);
  assert.equal(recorded.summary.status, "PASS");
});
