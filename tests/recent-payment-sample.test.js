import { afterEach, expect, it, vi } from "vitest";
import { createRecentPaymentReader, paymentReceipt } from "../api/_lib/routes/payment-evidence.js";
import { receiptFor } from "../api/_lib/asset-risk-receipt.js";
import { readRecentPayment, sampleExplanation } from "../site/assets/payment-receipt-view.mjs";
const account="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B", source="https://rpc.ankr.com/xrp_mainnet";
const hashes=["A","B","C","D","E","F","1","2"].map(c=>c.repeat(64)), ledgerHash="9".repeat(64);
const now=Date.now(), current=()=>now, header=(extra={})=>({endpoint:source,result:{validated:true,ledger_index:1234,ledger:{ledger_index:"1234",ledger_hash:ledgerHash,close_time:Math.floor(now/1000)-946684800,transactions:hashes,...extra}}});
const tx=(hash,extra={})=>({endpoint:source,result:{hash,validated:true,ledger_index:1234,TransactionType:"Payment",Account:account,Destination:account,Amount:"1000000",Flags:0,meta:{TransactionResult:"tesSUCCESS",delivered_amount:"999999"},...extra}});
afterEach(()=>vi.unstubAllEnvs());
it("samples one non-expanded ledger and stops at first successful usable payment from exact source",async()=>{
 const rpc=vi.fn(async(method,p)=>method==="ledger"?header():tx(p.transaction,p.transaction===hashes[0]?{TransactionType:"OfferCreate"}:{}));
 const reader=createRecentPaymentReader({rpc,now:current});const result=await reader();
 expect(result.status).toBe(200);expect(result.body).toMatchObject({transaction_hash:hashes[1],ledger_index:1234,status:"DELIVERED",sampling:{ledger_index:1234,ledger_hash:ledgerHash,checked_hashes:2,unavailable_hashes:0,total_hashes:8,limit:5}});
 expect(rpc.mock.calls[0]).toEqual(["ledger",{ledger_index:"validated",transactions:true,expand:false},1800,{maxBytes:1048576,singleProvider:true}]);
 for(const call of rpc.mock.calls.slice(1)){expect(call[0]).toBe("tx");expect(call[3]).toEqual({maxBytes:1048576,singleProvider:true,sourceOnly:source});}
 expect(rpc).toHaveBeenCalledTimes(3);expect(await reader()).toEqual(result);expect(rpc).toHaveBeenCalledTimes(3);
 expect(JSON.stringify(result.body)).not.toContain(hashes[0]);
 const receipt={...result.body,receipt:{algorithm:"SHA-256",digest:await receiptFor(result.body)}};
 const fetcher=vi.fn(async()=>({ok:true,json:async()=>receipt}));expect(await readRecentPayment(fetcher)).toEqual(receipt);expect(fetcher.mock.calls[0][0]).toBe("/api/v1/payment-receipt?sample=recent");expect(sampleExplanation(receipt)).toContain("checked 2 of 8");
});
it("caps total reads and does not treat bounded misses as absence",async()=>{
 const rpc=vi.fn(async(method,p)=>method==="ledger"?header():tx(p.transaction,{TransactionType:"OfferCreate"}));
 const result=await createRecentPaymentReader({rpc,now:current})();
 expect(rpc).toHaveBeenCalledTimes(6);expect(result).toMatchObject({status:503,body:{status:"UNRESOLVED",code:"NO_SAMPLE_IN_CHECKED_SCOPE",sampling:{total_hashes:8,checked_hashes:5,unavailable_hashes:0}}});
});
it("wrong source, wrong hash/index, history failures and missing metadata are incomplete, not nonexistence",async()=>{
 const rpc=vi.fn(async(method,p)=>{
  if(method==="ledger")return header();
  if(p.transaction===hashes[0])return {...tx(p.transaction),endpoint:"https://xrplcluster.com"};
  if(p.transaction===hashes[1])return tx(hashes[7]);
  if(p.transaction===hashes[2])return tx(p.transaction,{ledger_index:999});
  if(p.transaction===hashes[3])throw Object.assign(new Error("private upstream"),{code:"txnNotFound"});
  return tx(p.transaction,{meta:{}});
 });
 const result=await createRecentPaymentReader({rpc,now:current})();
 expect(result).toMatchObject({status:503,body:{status:"UNRESOLVED",code:"INCOMPLETE_READ",sampling:{checked_hashes:5,unavailable_hashes:5}}});
 expect(JSON.stringify(result)).not.toContain("private upstream");
});
it.each([{transactions:[hashes[0],hashes[0]]},{transactions:[{hash:hashes[0]}]},{close_time:1},{ledger_index:999},{ledger_hash:"no"}])("refuses malformed, stale or expanded ledger before tx reads",async(extra)=>{
 const rpc=vi.fn(async()=>header(extra));expect((await createRecentPaymentReader({rpc,now:current})()).body.code).toBe("INCOMPLETE_READ");expect(rpc).toHaveBeenCalledTimes(1);
});
it("deduplicates concurrent sample requests and backoffs on upstream error",async()=>{
 let release;
 const rpc=vi.fn(()=>new Promise((resolve,reject)=>{release=()=>reject(new Error("offline"));}));
 const reader=createRecentPaymentReader({rpc,now:current});const a=reader(),b=reader();release();
 expect(await a).toEqual(await b);await reader();expect(rpc).toHaveBeenCalledOnce();
});
it("refuses sample combined with hash, arbitrary RPC, duplicate query, unknown sample mode",async()=>{
 for(const query of [{hash:hashes[0],sample:"recent"},{sample:"recent",method:"account_lines"},{sample:"anything"}]){
  const res={setHeader(){},status(n){this.code=n;return this},json(){}};
  await paymentReceipt({method:"GET",query,headers:{}},res);expect(res.code).toBe(400);
 }
 const res={setHeader(){},status(n){this.code=n;return this},json(){}};
 await paymentReceipt({method:"GET",url:"/api/v1/payment-receipt?sample=recent&sample=recent",headers:{}},res);expect(res.code).toBe(400);
});

it("enforces the per-instance sample start budget before any provider call",async()=>{
 const rpc=vi.fn();const reader=createRecentPaymentReader({rpc,now:current,allowStart:()=>({ok:false,retryAfter:20})});
 expect(await reader()).toMatchObject({status:429,retryAfter:20});expect(rpc).not.toHaveBeenCalled();
});
