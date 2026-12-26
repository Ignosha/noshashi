// Public historical partial payment from the hosted verification regression.
// No wallet, customer input, asset signing, or submission.
import assert from "node:assert/strict";
import { rpc } from "./ledger.ts";
import { parseReconciliation, reconcilePayment } from "./reconcile.ts";

const servers = ["https://xrplcluster.com/", "https://s2.ripple.com/"];
const transaction = "F3B8B18E6AEFDCEA3388D0B0932820C4F10F4849847E7989876FA9CD19687A70";
try {
  const signal = AbortSignal.timeout(12000);
  const row = await rpc(servers[0], "tx", { transaction, api_version: 2 }, signal);
  const request = parseReconciliation({
    transaction_hash: transaction,
    // Historical reconstruction, not evidence of a pre-existing review.
    expected_signing_hash: "9DC5AEBD3E7E3246CE00C5068F9ADB451039BE9F2343F374837BDD3276F88C57",
    expectation: { invoice_id: "historical-fixture", source: row.tx_json.Account,
      destination: "rogue5HnPRSszD9CWGSUz8UGHMVwSSKF6", expected_amount: "162.6994990013102",
      asset: { kind: "issued", currency: "CSC", issuer: "rCSCManTZ8ME9EoLrSHHYKW8PPwWMgkwr" } },
  });
  const result = await reconcilePayment(request, servers, signal);
  assert.equal(result.authorizationGranted, false);
  assert.equal(result.ledger_index, 107587014);
  assert.equal(result.corroborated, true);
  assert.equal(result.payment_binding?.result, "MATCH");
  assert.equal(result.status, "EXCEPTION");
  assert.deepEqual(result.findings, ["UNDERPAYMENT", "PARTIAL_PAYMENT_FLAG"]);
  console.log(JSON.stringify({ historical: true, ledger: result.ledger_index, binding: result.payment_binding.result,
    status: result.status, findings: result.findings, authorizationGranted: false }));
} catch {
  console.error("Historical transaction binding or delivery check failed. No transaction submitted.");
  process.exitCode = 1;
}
