import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePinnedTrustLine,corroboratePinnedTrustLine} from "./xrpl-trustline-evidence.mjs";
const issuer="r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
const holder="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
const request={issuer,holder,currency:"USD",ledgerHash:"B".repeat(64)};
const observation=(flags,issuerIsLow=true,hash=request.ledgerHash)=>({
 result:{validated:true,ledger_index:100,ledger_hash:hash,node:{
 LedgerEntryType:"RippleState",Flags:flags,
 LowLimit:{issuer:issuerIsLow?issuer:holder,currency:"USD",value:"100"},
 HighLimit:{issuer:issuerIsLow?holder:issuer,currency:"USD",value:"100"},
 }}});
test("interprets issuer-side freeze and authorization on low side",()=>{
 const r=parsePinnedTrustLine(observation(0x00440000),request);
 assert.equal(r.status,"OBSERVED");
 assert.equal(r.trustLineFrozen,true);
 assert.equal(r.trustLineAuthorized,true);
});
test("interprets issuer-side flags on high side without mixing holder flags",()=>{
 const r=parsePinnedTrustLine(observation(0x00880000,false),request);
 assert.equal(r.status,"OBSERVED");
 assert.equal(r.trustLineFrozen,true);
 assert.equal(r.trustLineAuthorized,true);
 const holderOnly=parsePinnedTrustLine(observation(0x00440000,false),request);
 assert.equal(holderOnly.trustLineFrozen,false);
 assert.equal(holderOnly.trustLineAuthorized,false);
});
test("owner reserve on either side does not authorize a holder",()=>{
 for(const issuerIsLow of [true,false]){
  for(const flags of [0x00010000,0x00020000,0x00030000]){
   const result=parsePinnedTrustLine(observation(flags,issuerIsLow),request);
   assert.equal(result.status,"OBSERVED");
   assert.equal(result.trustLineAuthorized,false);
  }
 }
});
test("authorization disagreement with matching owner reserve fails closed",()=>{
 const lowReserve=observation(0x00010000);
 const lowReserveAndAuth=observation(0x00050000);
 const result=corroboratePinnedTrustLine(lowReserve,lowReserveAndAuth,request);
 assert.deepEqual(result.reasonCodes,["TRUSTLINE_PROVIDER_DISAGREEMENT"]);
 assert.equal(result.trustLineAuthorized,null);
});
test("invalid ledger, currency or account identity fail closed",()=>{
 assert.equal(parsePinnedTrustLine(observation(0,true,"C".repeat(64)),request).status,"UNKNOWN");
 const bad=observation(0);
 bad.result.node.LowLimit.currency="EUR";
 assert.deepEqual(parsePinnedTrustLine(bad,request).reasonCodes,["TRUSTLINE_IDENTITY_MISMATCH"]);
});
test("two-provider disagreement returns UNKNOWN",()=>{
 const r=corroboratePinnedTrustLine(observation(0x00400000),observation(0),request);
 assert.equal(r.status,"UNKNOWN");
 assert.deepEqual(r.reasonCodes,["TRUSTLINE_PROVIDER_DISAGREEMENT"]);
});
test("two agreeing pinned observations remain non-authorizing",()=>{
 const r=corroboratePinnedTrustLine(observation(0),observation(0),request);
 assert.equal(r.status,"CORROBORATED");
 assert.equal(r.trustLineFrozen,false);
 assert.equal(r.trustLineAuthorized,false);
 assert.equal(r.independentlyAuthenticated,false);
});

test("ledger_entry responses require a valid positive ledger index",()=>{
 const missing=observation(0);delete missing.result.ledger_index;
 assert.deepEqual(parsePinnedTrustLine(missing,request).reasonCodes,["LEDGER_INDEX_INVALID"]);
 const negative=observation(0);negative.result.ledger_index=-1;
 assert.deepEqual(parsePinnedTrustLine(negative,request).reasonCodes,["LEDGER_INDEX_INVALID"]);
});

test("matching ledger hash with contradictory ledger indices fails closed",()=>{
 const a=observation(0);
 const b=observation(0);
 b.result.ledger_index=101;
 const result=corroboratePinnedTrustLine(a,b,request);
 assert.equal(result.status,"UNKNOWN");
 assert.equal(result.ledgerIndex,null);
 assert.deepEqual(result.reasonCodes,["TRUSTLINE_LEDGER_INDEX_DISAGREEMENT"]);
 assert.equal(result.independentlyAuthenticated,false);
});
test("matching ledger indices are retained as provenance, not consensus proof",()=>{
 const result=corroboratePinnedTrustLine(observation(0),observation(0),request);
 assert.equal(result.ledgerIndex,100);
 assert.equal(result.independentlyAuthenticated,false);
});

test("distinguishes issuer and holder deep-freeze flags in both account orientations", () => {
 for (const issuerIsLow of [true, false]) {
  const low = parsePinnedTrustLine(observation(0x02000000, issuerIsLow), request);
  assert.equal(low.issuerDeepFrozen, issuerIsLow);
  assert.equal(low.holderDeepFrozen, !issuerIsLow);
  const high = parsePinnedTrustLine(observation(0x04000000, issuerIsLow), request);
  assert.equal(high.issuerDeepFrozen, !issuerIsLow);
  assert.equal(high.holderDeepFrozen, issuerIsLow);
 }
 const disagreement = corroboratePinnedTrustLine(observation(0x02000000), observation(0), request);
 assert.deepEqual(disagreement.reasonCodes, ["TRUSTLINE_PROVIDER_DISAGREEMENT"]);
 assert.equal(disagreement.issuerDeepFrozen, null);
});

test("corroboration requires the same low account and raw flags at the pinned ledger", () => {
 const baseline = observation(0);
 for (const conflicting of [observation(0, false), observation(0x00010000)]) {
  const result = corroboratePinnedTrustLine(baseline, conflicting, request);
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.reasonCodes, ["TRUSTLINE_PROVIDER_DISAGREEMENT"]);
  assert.equal(result.trustLineFrozen, null);
  assert.equal(result.trustLineAuthorized, null);
 }
});

test("a contradictory RPC envelope cannot corroborate validated controls",()=>{
 const good=observation(0);
 const result={...good.result,status:"success"};
 assert.equal(parsePinnedTrustLine(result,request).status,"OBSERVED");
 assert.equal(parsePinnedTrustLine({status:"success",result},request).status,"OBSERVED");
 for(const bad of [
  {error:"unavailable",result}, {status:"error",result},
  {result:{...result,error_code:17}}, {result:{...result,status:"pending"}},
  {...result,result:null}, {result:{...result,error:""}},
 ]){
  const pair=corroboratePinnedTrustLine(good,bad,request);
  assert.equal(pair.status,"UNKNOWN");
  assert.equal(pair.trustLineAuthorized,null);
 }
});

test("offline parsing rejects a wrapped ledger hash without throwing",()=>{
 const result=parsePinnedTrustLine(observation(0),{...request,ledgerHash:[request.ledgerHash]});
 assert.equal(result.status,"UNKNOWN");
 assert.equal(result.trustLineFrozen,null);
});

test("ambiguous RippleState objects cannot conceal freeze or authorization differences",()=>{
 const clean=observation(0x40000);
 const alias=observation(0x40000);
 alias.result.ledger_entry=alias.result.node;
 delete alias.result.node;
 assert.equal(corroboratePinnedTrustLine(clean,alias,request).status,"CORROBORATED");
 for(const node of [null,clean.result.node,observation(0x400000).result.node]){
   const mixed={result:{...alias.result,node}};
   const result=corroboratePinnedTrustLine(mixed,clean,request);
   assert.equal(result.status,"UNKNOWN");
   assert.equal(result.trustLineAuthorized,null);
   assert.equal(result.trustLineFrozen,null);
 }
});

test("RippleState object IDs agree within and across responses when supplied",()=>{
 const a=observation(0), b=observation(0);
 a.result.index="A".repeat(64);
 b.result.node.index="a".repeat(64);
 assert.equal(corroboratePinnedTrustLine(a,b,request).status,"CORROBORATED");
 for(const id of ["C".repeat(64),null,[a.result.index],"bad"]){
   b.result.node.index=id;
   assert.equal(corroboratePinnedTrustLine(a,b,request).status,"UNKNOWN");
 }
 a.result.node.index="D".repeat(64);
 assert.equal(parsePinnedTrustLine(a,request).status,"UNKNOWN");
});

test("a wrapper cannot supply a second RippleState",()=>{
 const mixed={...observation(0),node:observation(0x00440000).result.node};
 assert.equal(corroboratePinnedTrustLine(observation(0),mixed,request).status,"UNKNOWN");
});

test("RippleState cannot combine competing aliases or binary and JSON entries",()=>{
 const outer={...observation(0),ledger_entry:observation(0x00400000).result.node};
 const binary=observation(0);
 binary.result.node_binary="00";
 for(const mixed of [outer,binary])
  assert.equal(corroboratePinnedTrustLine(mixed,observation(0),request).status,"UNKNOWN");
});

test("matching zero-prefixed currency codes cannot establish authorization",()=>{
 for(const currency of ["0".repeat(40),"0000000000000000000000005553440000000000"]){
  const raw=observation(0x00040000);
  raw.result.node.LowLimit.currency=raw.result.node.HighLimit.currency=currency;
  const result=parsePinnedTrustLine(raw,{...request,currency});
  assert.equal(result.status,"UNKNOWN");
  assert.equal(result.trustLineAuthorized,null);
 }
});

test("nested RippleState conflicts cannot establish authorization",()=>{
 for(const extra of [{validated:false},{ledger_index:"100"},{ledger_hash:null},{status:"error"}]){
  const raw=observation(0x00040000);
  Object.assign(raw.result.node,extra);
  const result=corroboratePinnedTrustLine(raw,structuredClone(raw),request);
  assert.equal(result.status,"UNKNOWN");
  assert.equal(result.trustLineAuthorized,null);
 }
});

test("a supplied RippleState balance must identify the requested currency",()=>{
 const good=observation(0x40000);
 good.result.node.Balance={currency:"USD",value:"0"};
 for(const Balance of [null,[],{},0,"USD",{currency:"usd"},{currency:"EUR"},{currency:["USD"]}]){
  const bad=observation(0x40000);
  bad.result.node.Balance=Balance;
  assert.deepEqual(parsePinnedTrustLine(bad,request).reasonCodes,["TRUSTLINE_IDENTITY_MISMATCH"]);
  for(const other of [good,bad]){
   const result=corroboratePinnedTrustLine(other,bad,request);
   assert.deepEqual([result.status,result.trustLineFrozen,result.trustLineAuthorized],["UNKNOWN",null,null]);
  }
 }
 assert.equal(corroboratePinnedTrustLine(good,observation(0x40000),request).status,"CORROBORATED");
});

test("balance currency accepts equivalent hexadecimal bytes",()=>{
 const currency="AB".repeat(20), reply=observation(0);
 const node=reply.result.node;
 node.LowLimit.currency=node.HighLimit.currency=currency;
 node.Balance={currency:currency.toLowerCase(),value:"0"};
 assert.equal(parsePinnedTrustLine(reply,{...request,currency}).status,"OBSERVED");
});
