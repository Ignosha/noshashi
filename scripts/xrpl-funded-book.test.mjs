import test from "node:test";
import assert from "node:assert/strict";
import { fundedBook } from "./xrpl-funded-book.mjs";

const hash = "A".repeat(64);
const maker = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
const token = {issuer:"rMkEuRii9w9uBMQDnWV5AA43gvYZR9JxVK",
  currency:"4555524F50000000000000000000000000000000",value:"6000"};
const first = {Account:maker,index:"B".repeat(64),LedgerEntryType:"Offer",
  TakerGets:"100",TakerPays:token,owner_funds:"200"};
const second = {...first,index:"C".repeat(64)};
delete second.owner_funds;
function run(offers, change = {}) {
  let n = 0;
  return fundedBook("EUROP",hash,async (url,opts)=>{
    const {method,params:[p]} = JSON.parse(opts.body);
    assert.equal(method,"book_offers");
    assert.equal(p.ledger_hash,hash);
    assert.equal(p.taker_pays.issuer,token.issuer);
    assert.deepEqual(p.taker_gets,{currency:"XRP"});
    return Response.json({result:{validated:true,ledger_index:7,ledger_hash:hash,
      offers,...(++n === 2 ? change : {})}});
  });
}
test("prorates the last offer in whole drops and groups repeated makers",async()=>{
  const r=await run([first,second]);
  assert.equal(r.estimatedDrops,"166");
  assert.equal(r.hhi,10000);
  assert.equal(r.fundedMakers,1);
  assert.equal(r.authorizationGranted,false);
});
test("partial funding can leave the sample short",async()=>{
  const r=await run([first,{...second,taker_gets_funded:"50",
    taker_pays_funded:{...token,value:"3000"}}]);
  assert.equal(r.covered,false);
  assert.equal(r.depthTokens,"9000.0");
  assert.equal(r.estimatedDrops,null);
});
test("invalid funding, asset or identity suppresses the full result",async()=>{
  for(const bad of [first,{...second,TakerGets:"101"},{...second,taker_gets_funded:"1"},
    {...second,owner_funds:"200"},{...second,TakerPays:{...token,issuer:maker}}])
    assert.equal((await run([first,bad])).status,"UNKNOWN");
});
test("requires both providers to validate the same ordered sample",async()=>{
  for(const change of [{validated:false},{ledger_index:8},{ledger_hash:"D".repeat(64)},
    {offers:[second,first]},{offers:[first]}])
    assert.equal((await run([first,second],change)).status,"UNKNOWN");
});
test("bounded scientific notation remains exact without rounding tiny values",async()=>{
  const report = await run([{...first,TakerPays:{...token,value:"2000000000000000e-3"}}]);
  assert.equal(report.depthTokens,"2000000000000.0");
  assert.equal((await run([{...first,TakerPays:{...token,value:"1e-25"}}])).status,"UNKNOWN");
});
test("extreme prices cannot inflate depth within one percent of best",async()=>{
  const r = await run([first,{...second,TakerPays:{...token,value:"2000000000000000e-3"}}]);
  assert.equal(r.depthWithinOnePercentTokens,"6000.0");
  assert.equal(r.depthTokens,"2000000006000.0");
});
