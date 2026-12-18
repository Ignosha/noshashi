import test from "node:test";
import assert from "node:assert/strict";
import { measure } from "./xrpl-obligations.mjs";

const hash = "A".repeat(64);
const currency = "524C555344000000000000000000000000000000";
const amount = "123456789.0123456";
function mock(change, seen = []) {
  return async (url, options) => {
    const {method, params:[params]} = JSON.parse(options.body);
    const result = {validated:true, ledger_hash:hash, ledger_index:100};
    if (method === "gateway_balances") {
      seen.push([url,params.ledger_hash]);
      Object.assign(result, {account:params.account, obligations:{[currency]:amount}});
      if (seen.length === 2) Object.assign(result, change);
    }
    return Response.json({result});
  };
}
test("uses a single pin and preserves decimal text across two hosts", async () => {
  const seen = [];
  const report = await measure("RLUSD", undefined, mock({},seen));
  assert.equal(report.amount, amount);
  assert.equal(report.authorizationGranted, false);
  assert.deepEqual(seen.map(x=>x[1]), [hash,hash]);
  assert.notEqual(seen[0][0], seen[1][0]);
});
test("one conflicting, incomplete or unavailable observation suppresses the amount", async () => {
  for (const change of [{validated:false},{ledger_index:101},{ledger_hash:"B".repeat(64)},
    {account:"other"},{status:"error"},{balances:{}},{obligations:{}},
    ...["0",123,"-1","1e8",amount+"1"].map(v=>({obligations:{[currency]:v}}))]) {
    assert.equal((await measure("RLUSD",hash,mock(change))).amount,null);
  }
  assert.equal((await measure("RLUSD","B".repeat(64),mock({}))).status,"UNKNOWN");
  assert.equal((await measure("USDC",hash,async()=>{throw Error()})).status,"UNKNOWN");
});
