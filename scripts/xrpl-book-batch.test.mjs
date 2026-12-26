import test from "node:test";
import assert from "node:assert/strict";
import { batch } from "./xrpl-book-batch.mjs";

const hash = "A".repeat(64);
function book(index) {
  return Response.json({result:{validated:true, ledger_index:index, ledger_hash:hash, offers:[]}});
}
test("deduplicates and checks both providers per symbol", async () => {
  let calls = 0;
  const report = await batch(hash, ["USDC","USDC","EUROP"], async () => { calls++; return book(12); });
  assert.equal(calls, 4);
  assert.equal(report.rows.length, 2);
  assert.equal(report.status, "CORROBORATED_SAMPLE");
  assert.equal(report.authorizationGranted, false);
});
test("empty, partial and inconsistent batches fail closed", async () => {
  assert.equal((await batch(hash, [])).status, "UNKNOWN");
  assert.equal((await batch(hash, ["USDC","BAD"], async () => book(12))).status, "UNKNOWN");
  let calls = 0;
  assert.equal((await batch(hash, ["USDC","EUROP"], async () => book(++calls <= 2 ? 12 : 13))).status, "UNKNOWN");
});

test("coverage counts only corroborated unique issuers on one ledger", async () => {
  const result = await batch(hash, ["USDC","BAD","USDC","EUROP"], async () => book(12));
  assert.equal(result.status,"UNKNOWN");
  assert.equal(result.uniqueIssuerCount,2);
  assert.deepEqual(result.uniqueIssuers,[result.rows[0].asset.issuer,result.rows[2].asset.issuer].sort());
  let calls=0;
  const split = await batch(hash, ["USDC","EUROP"], async () => book(++calls <= 2 ? 12 : 13));
  assert.deepEqual(split.uniqueIssuers,[]);
  assert.equal((await batch(hash,["BAD"])).uniqueIssuerCount,0);
});

test("GateHub books bind each standard currency to its published cold wallet", async () => {
  const requests = [];
  const sample = await batch(hash, ["GHUSD","GHBTC","GHETH"], async (_,options)=>{
    requests.push(JSON.parse(options.body).params[0].taker_pays);
    return book(12);
  });
  assert.deepEqual(requests, [
    {issuer:"rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq",currency:"USD"},
    {issuer:"rchGBxcD1A1C2tdxF6papQYZ8kjRKMYcL",currency:"BTC"},
    {issuer:"rcA8X3TVMST1n3CJeAdGk1RdRCHii7N2h",currency:"ETH"},
  ].flatMap(asset=>[asset,asset]));
  assert.equal(sample.uniqueIssuerCount,3);
});

test("paced coverage distinguishes issuers from currencies", async()=>{
  const sample = await batch(hash,["GHUSD","GHEUR","GHUSDC","USDC"],async()=>book(12),1);
  assert.equal(sample.uniqueIssuerCount,3);
  assert.equal(sample.rows[0].asset.issuer,sample.rows[1].asset.issuer);
  assert.equal(sample.rows[2].asset.currency,"5553444300000000000000000000000000000000");
  assert.notEqual(sample.rows[2].asset.issuer,sample.rows[3].asset.issuer);
  await assert.rejects(batch(hash,[],fetch,-1),RangeError);
});
