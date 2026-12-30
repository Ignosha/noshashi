import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePinnedAccountRoot,corroboratePinnedAccountRoot} from "./xrpl-account-root-evidence.mjs";
const account="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY",ledgerHash="B".repeat(64);
const request={account,ledgerHash};
const response=(flags=0)=>({result:{validated:true,ledger_index:100,ledger_hash:ledgerHash,
 account_data:{LedgerEntryType:"AccountRoot",Account:account,Flags:flags}}});
test("extracts RequireDestTag only from pinned validated AccountRoot",()=>{
 assert.equal(parsePinnedAccountRoot(response(0x00020000),request).requireDestinationTag,true);
 assert.equal(parsePinnedAccountRoot(response(0),request).requireDestinationTag,false);
});
test("rejects latest/unvalidated/mismatched ledger responses",()=>{
 const unvalidated=response();
 unvalidated.result.validated=false;
 assert.equal(parsePinnedAccountRoot(unvalidated,request).status,"UNKNOWN");
 const mismatch=response();
 mismatch.result.ledger_hash="C".repeat(64);
 assert.deepEqual(parsePinnedAccountRoot(mismatch,request).reasonCodes,["PINNED_LEDGER_UNVERIFIED"]);
 const missing=response();delete missing.result.ledger_hash;
 assert.equal(parsePinnedAccountRoot(missing,request).status,"UNKNOWN");
});
test("rejects mismatched account and invalid flags",()=>{
 const wrong=response();wrong.result.account_data.Account="rWrong";
 assert.deepEqual(parsePinnedAccountRoot(wrong,request).reasonCodes,["ACCOUNT_ROOT_INVALID"]);
 assert.equal(parsePinnedAccountRoot(response(-1),request).status,"UNKNOWN");
 assert.equal(parsePinnedAccountRoot(response(0x100000000),request).status,"UNKNOWN");
});
test("two corroborating provider observations produce read-only evidence",()=>{
 const result=corroboratePinnedAccountRoot(response(0x00020000),response(0x00020000),request);
 assert.equal(result.status,"CORROBORATED");
 assert.equal(result.requireDestinationTag,true);
 assert.equal(result.independentlyAuthenticated,false);
});
test("disagreement and missing provider evidence remain UNKNOWN",()=>{
 assert.deepEqual(corroboratePinnedAccountRoot(response(0),response(0x00020000),request).reasonCodes,["ACCOUNT_ROOT_PROVIDER_DISAGREEMENT"]);
 assert.deepEqual(corroboratePinnedAccountRoot(response(),null,request).reasonCodes,["PINNED_ACCOUNT_EVIDENCE_UNAVAILABLE"]);
});

test("parses issuer global freeze flag and fails closed on provider disagreement",()=>{
 const frozen=corroboratePinnedAccountRoot(response(0x00400000),response(0x00400000),request);
 assert.equal(frozen.status,"CORROBORATED");
 assert.equal(frozen.globalFreeze,true);
 assert.equal(frozen.requireDestinationTag,false);
 const disagree=corroboratePinnedAccountRoot(response(0x00400000),response(0),request);
 assert.equal(disagree.status,"UNKNOWN");
 assert.deepEqual(disagree.reasonCodes,["ACCOUNT_ROOT_PROVIDER_DISAGREEMENT"]);
});

test("RequireAuth issuer policy flag must match both pinned providers",()=>{
 const a=corroboratePinnedAccountRoot(response(0x00040000),response(0x00040000),request);
 assert.equal(a.status,"CORROBORATED");
 assert.equal(a.requireAuth,true);
 const b=corroboratePinnedAccountRoot(response(0x00040000),response(0),request);
 assert.equal(b.status,"UNKNOWN");
 assert.deepEqual(b.reasonCodes,["ACCOUNT_ROOT_PROVIDER_DISAGREEMENT"]);
});

test("requires an explicit positive ledger index that agrees across providers", () => {
 const first = response();
 const other = response();
 other.result.ledger_index = 101;
 const conflict = corroboratePinnedAccountRoot(first, other, request);
 assert.deepEqual(conflict.reasonCodes, ["ACCOUNT_ROOT_LEDGER_INDEX_DISAGREEMENT"]);
 assert.equal(conflict.ledgerIndex, null);
 delete other.result.ledger_index;
 assert.deepEqual(parsePinnedAccountRoot(other, request).reasonCodes, ["LEDGER_INDEX_INVALID"]);
});

test("disagreement on any AccountRoot flag leaves control evidence unknown", () => {
 const result = corroboratePinnedAccountRoot(response(0), response(0x00800000), request);
 assert.equal(result.status, "UNKNOWN");
 assert.deepEqual(result.reasonCodes, ["ACCOUNT_ROOT_PROVIDER_DISAGREEMENT"]);
 assert.equal(result.globalFreeze, null);
 assert.equal(result.requireAuth, null);
});

test("a contradictory RPC envelope cannot corroborate validated controls",()=>{
 const good=response(0);
 const result={...good.result,status:"success"};
 assert.equal(parsePinnedAccountRoot(result,request).status,"OBSERVED");
 assert.equal(parsePinnedAccountRoot({status:"success",result},request).status,"OBSERVED");
 for(const bad of [
  {error:"unavailable",result}, {status:"error",result},
  {result:{...result,error_code:17}}, {result:{...result,status:"pending"}},
  {...result,result:null}, {result:{...result,error:""}},
 ]){
  const pair=corroboratePinnedAccountRoot(good,bad,request);
  assert.equal(pair.status,"UNKNOWN");
  assert.equal(pair.globalFreeze,null);
 }
});

test("matching issuer flags cannot override contradictory AccountRoot IDs",()=>{
 const a=response(),b=response();
 a.result.account_data.index="A".repeat(64);
 b.result.account_data.index="a".repeat(64);
 assert.equal(corroboratePinnedAccountRoot(a,b,request).status,"CORROBORATED");
 for(const id of ["C".repeat(64),null,1,[a.result.account_data.index]]){
   b.result.account_data.index=id;
   const result=corroboratePinnedAccountRoot(a,b,request);
   assert.equal(result.status,"UNKNOWN");
   assert.equal(result.globalFreeze,null);
   assert.equal(result.requireAuth,null);
 }
});

test("DepositAuth and clawback are read from their own bits and corroborated",()=>{
 const flags=bits=>{const raw=response();raw.result.account_data.Flags=bits;return raw;};
 for(const [bits,depositAuth,allowClawback] of [[0,false,false],[0x01000000,true,false],[0x80000000,false,true],[0x81000000,true,true]]){
  const r=corroboratePinnedAccountRoot(flags(bits),flags(bits),request);
  assert.equal(r.depositAuth,depositAuth);
  assert.equal(r.allowClawback,allowClawback);
 }
 const split=corroboratePinnedAccountRoot(flags(0x01000000),flags(0),request);
 assert.equal(split.status,"UNKNOWN");
 assert.equal(split.depositAuth,null);
});

test("a wrapper cannot supply a second issuer AccountRoot",()=>{
 const mixed={...response(),account_data:response(0x00400000).result.account_data};
 assert.equal(corroboratePinnedAccountRoot(mixed,response(),request).status,"UNKNOWN");
});

test("decoded account flags must agree with pinned AccountRoot bits when supplied",()=>{
 for(const [name,mask] of Object.entries({requireDestinationTag:0x00020000,
   requireAuthorization:0x00040000,globalFreeze:0x00400000,depositAuth:0x01000000,
   allowTrustLineClawback:0x80000000})){
  for(const enabled of [false,true]){
   const a=response(enabled?mask:0), b=response(enabled?mask:0);
   a.result.account_flags={[name]:enabled};
   assert.equal(corroboratePinnedAccountRoot(a,b,request).status,"CORROBORATED");
   for(const value of [!enabled,null,Number(enabled),String(enabled)]){
    a.result.account_flags[name]=value;
    const result=corroboratePinnedAccountRoot(a,b,request);
    assert.equal(result.status,"UNKNOWN");
    assert.equal(result.globalFreeze,null);
    assert.equal(result.requireAuth,null);
   }
  }
 }
 for(const account_flags of [null,[],false,"invalid"]){
  const a=response();
  a.result.account_flags=account_flags;
  assert.equal(parsePinnedAccountRoot(a,request).status,"UNKNOWN");
 }
 assert.equal(parsePinnedAccountRoot({...response(),account_flags:{globalFreeze:true}},request).status,"UNKNOWN");
});


test("nested AccountRoot conflicts cannot establish an unfrozen issuer",()=>{
 const observed=extra=>{
  const raw=response();
  Object.assign(raw.result.account_data,extra);
  return corroboratePinnedAccountRoot(raw,structuredClone(raw),request);
 };
 assert.equal(observed({ledger_hash:ledgerHash.toLowerCase(),ledger_index:100}).status,"CORROBORATED");
 for(const extra of [{validated:false},{ledger_index:101},{ledger_hash:"C".repeat(64)},{error:"notFound"}]){
  const result=observed(extra);
  assert.equal(result.status,"UNKNOWN");
  assert.equal(result.globalFreeze,null);
 }
});
