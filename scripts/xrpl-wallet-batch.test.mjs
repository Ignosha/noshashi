import test from "node:test";
import assert from "node:assert/strict";
import {walletBatch} from "./xrpl-wallet-batch.mjs";
const hash="A".repeat(64);
const mock=(change={})=>async(url,options)=>{
  const {account,ledger_hash}=JSON.parse(options.body).params[0];
  const account_data={Account:account,LedgerEntryType:"AccountRoot",Flags:0,Balance:"9007199254740993"};
  return Response.json({result:{ledger_hash,validated:true,ledger_index:1,account_data,
    ...(url.includes("tatum")?change:{})}});
};
test("shared wallet counted once, preserving integer drops",async()=>{
  const r=await walletBatch(hash,["USD","EUR","BTC"],mock());
  assert.equal(r.uniqueAccounts.length,2);
  assert.equal(r.rows[0].balanceDrops,"9007199254740993");
  assert.equal(r.authorizationGranted,false);
});
test("missing and inconsistent wallet evidence never counts",async()=>{
  for(const change of [{validated:false},{ledger_index:2},{account_data:null},{ledger_hash:"B".repeat(64)}]){
    const r=await walletBatch(hash,["ETH","invalid"],mock(change));
    assert.equal(r.status,"UNKNOWN");
    assert.deepEqual(r.uniqueAccounts,[]);
  }
});
test("conflicting amounts and mixed ledger heights cannot increase coverage",async()=>{
  for(const amount of ["9007199254740992",123,"01","-1",null]){
    const report=await walletBatch(hash,["USD"],async(url,options)=>{
      const raw=await (await mock()(url,options)).json();
      if(url.includes("tatum")) raw.result.account_data.Balance=amount;
      return Response.json(raw);
    });
    assert.equal(report.rows[0].balanceDrops,null);
    assert.equal(report.status,"UNKNOWN");
  }
  let calls=0;
  const mixed=await walletBatch(hash,["USD","BTC"],async(url,options)=>{
    const raw=await (await mock()(url,options)).json();
    if (++calls>2) raw.result.ledger_index=2;
    return Response.json(raw);
  });
  assert.deepEqual(mixed.uniqueAccounts,[]);
  assert.equal(mixed.status,"UNKNOWN");
});
