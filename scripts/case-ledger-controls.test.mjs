import {test} from "node:test";
import { TRUSTLINE_CORROBORATED_SCHEMA } from "./xrpl-trustline-evidence.mjs";
import assert from "node:assert/strict";
import {lookupPinnedPaymentControls} from "./xrpl-payment-controls.mjs";
import {reviewCaseWithLedgerControls} from "./case-ledger-controls.mjs";
const L="B".repeat(64),H="A".repeat(64);
const destination="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
const issuer="r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
const control={destination,issuer,ledgerHash:L};
const lookup=async({account,ledgerHash})=>({
 schema:"noshashi.xrpl.account-root.corroborated.v0",
 status:"CORROBORATED",account,ledgerHash,ledgerIndex:100,requireDestinationTag:true,globalFreeze:false,requireAuth:false,
 depositAuth:false,allowClawback:false});
test("unknown AccountRoot formats cannot establish issuer or destination controls", async () => {
 for (const target of [issuer, destination]) {
  for (const schema of [undefined, "noshashi.xrpl.account-root.research.v0", "future"]) {
   const result = await lookupPinnedPaymentControls(control, {lookup: async request => {
    const observation = await lookup(request);
    return request.account === target ? {...observation, schema} : observation;
   }});
   assert.equal(result.status, "UNKNOWN");
   assert.equal(result.issuerGlobalFreeze, null);
   assert.equal(result.requireDestinationTag, null);
  }
 }
});
test("destination tag and issuer freeze come from distinct pinned AccountRoots",async()=>{
 const seen=[];
 const r=await lookupPinnedPaymentControls(control,{lookup:async request=>{
 seen.push(request);return lookup(request);}});
 assert.equal(r.status,"PARTIAL_CORROBORATED");
 assert.equal(r.requireDestinationTag,true);
 assert.equal(r.issuerGlobalFreeze,false);
 assert.equal(r.trustLineFrozen,null);
 assert.equal(r.trustLineAuthorized,null);
 assert.equal(r.authorizationGranted,false);
 assert.deepEqual(seen.map(x=>x.account).sort(),[destination,issuer].sort());
});
test("one unavailable account keeps all controls UNKNOWN",async()=>{
 const r=await lookupPinnedPaymentControls(control,{lookup:async request=>
 request.account===issuer?{status:"UNKNOWN"}:lookup(request)});
 assert.equal(r.status,"UNKNOWN");
 assert.equal(r.requireDestinationTag,null);
});
const tx={status:"VERIFIED_FACT",validated:true,simulated:false,provenance:"two-rpc-providers",ledgerHash:L,ledgerIndex:100};
const input={hash:H,issuer,current:{destination,destinationTagRequired:false,issuerGlobalFreeze:false}};
test("ledger claims are compared without granting approval",async()=>{
 const r=await reviewCaseWithLedgerControls(input,{
 review:async payload=>{
 assert.deepEqual(Object.keys(payload).sort(),["approved","current","hash"]);
 return {transaction:tx,verdict:"HOLD"};},
 controls:async()=>({status:"PARTIAL_CORROBORATED",ledgerHash:L,ledgerIndex:100,requireDestinationTag:true,issuerGlobalFreeze:false,issuerRequireAuth:false})});
 assert.equal(r.verdict,"HOLD");
 assert.equal(r.authorizationGranted,false);
 assert.ok(r.reasonCodes.includes("CONTROL_TRANSACTION_BINDING_UNVERIFIED"));
 assert.ok(r.reasonCodes.includes("CLAIMED_DESTINATION_TAG_CONFLICT"));
 assert.ok(r.reasonCodes.includes("TRUST_LINE_EVIDENCE_UNAVAILABLE"));
});
test("missing issuer and missing transaction evidence fail closed",async()=>{
 const noIssuer=await reviewCaseWithLedgerControls({...input,issuer:undefined},{
 review:async()=>({transaction:tx})});
 assert.deepEqual(noIssuer.reasonCodes,["ISSUER_OR_DESTINATION_MISSING"]);
 const noTx=await reviewCaseWithLedgerControls(input,{review:async()=>({transaction:null})});
 assert.deepEqual(noTx.reasonCodes,["TRANSACTION_EVIDENCE_UNVERIFIED"]);
});

test("rejects forged transaction and mismatched pinned controls",async()=>{
 const fake=await reviewCaseWithLedgerControls(input,{
  review:async()=>({transaction:{...tx,simulated:true}})});
 assert.deepEqual(fake.reasonCodes,["TRANSACTION_EVIDENCE_UNVERIFIED"]);
 const unpinned=await reviewCaseWithLedgerControls(input,{
  review:async()=>({transaction:tx}),
  controls:async()=>({status:"PARTIAL_CORROBORATED",ledgerHash:"C".repeat(64),
   requireDestinationTag:true,issuerGlobalFreeze:false})});
 assert.deepEqual(unpinned.reasonCodes,["CONTROL_EVIDENCE_UNAVAILABLE"]);
});

test("corroborated trustline evidence flags conflicts but never approves",async()=>{
 const withAsset={...input,currency:"USD",current:{...input.current,trustLineFrozen:false,trustLineAuthorized:true}};
 const r=await reviewCaseWithLedgerControls(withAsset,{
  review:async()=>({transaction:tx,verdict:"HOLD"}),
  controls:async()=>({status:"CORROBORATED",ledgerHash:L,ledgerIndex:100,
   destinationDepositAuth:false,issuerAllowClawback:false,
 requireDestinationTag:false,issuerGlobalFreeze:false,issuerRequireAuth:false,
   trustLineFrozen:true,trustLineAuthorized:true,issuerDeepFrozen:false,holderDeepFrozen:false,issuerAuthorizationConditionMet:true})});
 assert.equal(r.verdict,"HOLD");
 assert.equal(r.authorizationGranted,false);
 assert.ok(r.reasonCodes.includes("CLAIMED_TRUST_LINE_FREEZE_CONFLICT"));
 assert.ok(!r.reasonCodes.includes("CLAIMED_TRUST_LINE_AUTH_CONFLICT"));
});

test("complete pinned payment controls combine AccountRoot and trustline",async()=>{
 const withCurrency={...control,currency:"USD"};
 const r=await lookupPinnedPaymentControls(withCurrency,{
  lookup,
  trustLineLookup:async request=>({schema:TRUSTLINE_CORROBORATED_SCHEMA,status:"CORROBORATED",
   issuer:request.issuer,holder:request.holder,currency:request.currency,
   ledgerHash:request.ledgerHash,ledgerIndex:100,trustLineFrozen:true,trustLineAuthorized:false,issuerDeepFrozen:false,holderDeepFrozen:false})});
 assert.equal(r.status,"CORROBORATED");
 assert.equal(r.trustLineFrozen,true);
 assert.equal(r.trustLineAuthorized,false);
 assert.equal(r.issuerAuthorizationConditionMet,true);
 assert.equal(r.authorizationGranted,false);
});
test("missing pinned trustline response retains partial evidence and unknown flags",async()=>{
 const r=await lookupPinnedPaymentControls({...control,currency:"USD"},{
  lookup,trustLineLookup:async()=>({status:"UNKNOWN"})});
 assert.equal(r.status,"PARTIAL_CORROBORATED");
 assert.equal(r.trustLineFrozen,null);
 assert.deepEqual(r.reasonCodes,["TRUST_LINE_EVIDENCE_UNAVAILABLE"]);
});

test("missing issuer RequireAuth cannot produce complete control evidence",async()=>{
 const r=await lookupPinnedPaymentControls({...control,currency:"USD"},{
  lookup:async q=>({...await lookup(q),requireAuth:undefined}),
  trustLineLookup:async q=>({schema:TRUSTLINE_CORROBORATED_SCHEMA,status:"CORROBORATED",ledgerIndex:100,issuer:q.issuer,holder:q.holder,
   currency:q.currency,ledgerHash:q.ledgerHash,trustLineFrozen:false,trustLineAuthorized:true,issuerDeepFrozen:false,holderDeepFrozen:false})});
 assert.equal(r.status,"PARTIAL_CORROBORATED");
 assert.equal(r.issuerRequireAuth,null);
 assert.deepEqual(r.reasonCodes,["ISSUER_REQUIRE_AUTH_UNKNOWN"]);
});

test("RequireAuth enabled and unauthorised trustline fails issuer authorization condition",async()=>{
 const r=await lookupPinnedPaymentControls({...control,currency:"USD"},{
  lookup:async q=>({...await lookup(q),requireAuth:q.account===issuer}),
  trustLineLookup:async q=>({schema:TRUSTLINE_CORROBORATED_SCHEMA,status:"CORROBORATED",ledgerIndex:100,issuer:q.issuer,holder:q.holder,
   currency:q.currency,ledgerHash:q.ledgerHash,trustLineFrozen:false,trustLineAuthorized:false,issuerDeepFrozen:false,holderDeepFrozen:false})});
 assert.equal(r.status,"CORROBORATED");
 assert.equal(r.issuerRequireAuth,true);
 assert.equal(r.issuerAuthorizationConditionMet,false);
 assert.equal(r.authorizationGranted,false);
});

const completeControls={status:"CORROBORATED",ledgerHash:L,ledgerIndex:100,
 destinationDepositAuth:false,issuerAllowClawback:false,
 requireDestinationTag:false,issuerGlobalFreeze:false,issuerRequireAuth:true,
 trustLineFrozen:false,trustLineAuthorized:false,issuerDeepFrozen:false,holderDeepFrozen:false,issuerAuthorizationConditionMet:false};
test("complete control evidence requires every freeze and authorization flag",async()=>{
 for(const field of ["destinationDepositAuth","issuerAllowClawback","issuerRequireAuth","trustLineFrozen","trustLineAuthorized","issuerDeepFrozen","holderDeepFrozen","issuerAuthorizationConditionMet"]){
  for(const value of [undefined,null,"false",0]){
   const result=await reviewCaseWithLedgerControls(input,{
    review:async()=>({transaction:tx}),
    controls:async()=>({...completeControls,[field]:value})});
   assert.deepEqual(result.reasonCodes,["CONTROL_EVIDENCE_UNAVAILABLE"],`${field}: ${value}`);
   assert.equal(result.authorizationGranted,false);
  }
 }
});
test("inconsistent issuer authorization decisions fail closed",async()=>{
 for(const issuerRequireAuth of [true,false]){
  for(const trustLineAuthorized of [true,false]){
   const expected=!issuerRequireAuth||trustLineAuthorized;
   const result=await reviewCaseWithLedgerControls(input,{
    review:async()=>({transaction:tx}),
    controls:async()=>({...completeControls,issuerRequireAuth,trustLineAuthorized,
     issuerAuthorizationConditionMet:!expected})});
   assert.deepEqual(result.reasonCodes,["CONTROL_EVIDENCE_UNAVAILABLE"]);
  }
 }
});
test("valid unmet issuer authorization is explicitly reported",async()=>{
 const result=await reviewCaseWithLedgerControls(input,{
  review:async()=>({transaction:tx}),controls:async()=>completeControls});
 assert.ok(result.reasonCodes.includes("ISSUER_TRUST_LINE_AUTHORIZATION_REQUIRED"));
 assert.equal(result.verdict,"HOLD");
 assert.equal(result.authorizationGranted,false);
});

test("invalid issuer or destination never invokes upstream account lookups",async()=>{
 let called=0;
 const never=async()=>{called++;throw Error("must not call");};
 for(const bad of [
  {...control,issuer:destination},
  {...control,issuer:"not-an-address"},
  {...control,destination:"not-an-address"},
 ]){
  const r=await lookupPinnedPaymentControls(bad,{lookup:never,trustLineLookup:never});
  assert.equal(r.status,"UNKNOWN");
  assert.deepEqual(r.reasonCodes,["INVALID_CONTROL_REQUEST"]);
 }
 assert.equal(called,0);
});
test("missing case claim snapshot cannot crash read-only review",async()=>{
 const r=await reviewCaseWithLedgerControls({...input,current:undefined},{
  review:async()=>({transaction:tx}),
  controls:async()=>({...completeControls})});
 assert.deepEqual(r.reasonCodes,["ISSUER_OR_DESTINATION_MISSING"]);
 assert.equal(r.authorizationGranted,false);
});

test("known issuer global freeze remains visible with incomplete trustline evidence",async()=>{
 const result=await reviewCaseWithLedgerControls(input,{
  review:async()=>({transaction:tx}),
  controls:async()=>({status:"PARTIAL_CORROBORATED",ledgerHash:L,ledgerIndex:100,
   requireDestinationTag:true,issuerGlobalFreeze:true})});
 assert.ok(result.reasonCodes.includes("ISSUER_GLOBAL_FREEZE_ACTIVE"));
 assert.ok(result.reasonCodes.includes("TRUST_LINE_EVIDENCE_UNAVAILABLE"));
 assert.equal(result.verdict,"HOLD");
 assert.equal(result.authorizationGranted,false);
});

test("absent payment control requests return UNKNOWN without network calls",async()=>{
 for(const request of [undefined,null]){
  const r=await lookupPinnedPaymentControls(request,{lookup:()=>{throw Error("unexpected");}});
  assert.equal(r.status,"UNKNOWN");
  assert.deepEqual(r.reasonCodes,["INVALID_CONTROL_REQUEST"]);
 }
});
test("synchronous account provider failure returns UNKNOWN",async()=>{
 const r=await lookupPinnedPaymentControls(control,{lookup:()=>{throw Error("offline");}});
 assert.equal(r.status,"UNKNOWN");
 assert.deepEqual(r.reasonCodes,["PINNED_CONTROL_EVIDENCE_UNAVAILABLE"]);
});
test("malformed trustline currency evidence retains partial controls",async()=>{
 const r=await lookupPinnedPaymentControls({...control,currency:"USD"},{
  lookup,trustLineLookup:async q=>({schema:TRUSTLINE_CORROBORATED_SCHEMA,status:"CORROBORATED",ledgerIndex:100,issuer:q.issuer,holder:q.holder,
   currency:123,ledgerHash:q.ledgerHash,trustLineFrozen:false,trustLineAuthorized:true,issuerDeepFrozen:false,holderDeepFrozen:false})});
 assert.equal(r.status,"PARTIAL_CORROBORATED");
 assert.deepEqual(r.reasonCodes,["TRUST_LINE_EVIDENCE_UNAVAILABLE"]);
 assert.equal(r.authorizationGranted,false);
});

test("corroborated destination mismatch blocks control lookup",async()=>{
 let called=false;
 const r=await reviewCaseWithLedgerControls(input,{
  review:async()=>({transaction:{...tx,paymentDestination:issuer}}),
  controls:async()=>{called=true;throw Error("unexpected");}});
 assert.equal(called,false);
 assert.equal(r.verdict,"HOLD");
 assert.equal(r.authorizationGranted,false);
 assert.deepEqual(r.reasonCodes,["PAYMENT_DESTINATION_MISMATCH"]);
});

test("delivered asset mismatch prevents contextual control lookup",async()=>{
 let called=false;
 const r=await reviewCaseWithLedgerControls({...input,currency:"EUR"},{
  review:async()=>({transaction:{...tx,paymentDestination:destination,paymentAsset:{issuer,currency:"USD"}}}),
  controls:async()=>{called=true;throw Error("unexpected");}});
 assert.equal(called,false);
 assert.equal(r.authorizationGranted,false);
 assert.deepEqual(r.reasonCodes,["PAYMENT_ASSET_MISMATCH"]);
});

test("surfaces deep freezes on each side as pinned observations and keeps the case on HOLD", async () => {
 for (const issuerDeepFrozen of [true, false]) {
  const r = await reviewCaseWithLedgerControls({...input, currency:"USD"}, {
   review:async()=>({transaction:tx}),
   controls: request => lookupPinnedPaymentControls(request, {
    lookup,
    trustLineLookup:async q=>({
     ...q, schema:TRUSTLINE_CORROBORATED_SCHEMA, status:"CORROBORATED", ledgerIndex:100, trustLineFrozen:issuerDeepFrozen, trustLineAuthorized:true,
     issuerDeepFrozen, holderDeepFrozen:!issuerDeepFrozen,
    }),
   }),
  });
  assert.equal(r.controls.issuerDeepFrozen, issuerDeepFrozen);
  assert.equal(r.controls.holderDeepFrozen, !issuerDeepFrozen);
  assert.equal(r.reasonCodes.includes("ISSUER_TRUST_LINE_DEEP_FROZEN"), issuerDeepFrozen);
  assert.equal(r.reasonCodes.includes("HOLDER_TRUST_LINE_DEEP_FROZEN"), !issuerDeepFrozen);
  assert.equal(r.verdict, "HOLD");
  assert.equal(r.authorizationGranted, false);
 }
});

test("retains separate source evidence and fails closed when control ledger indices disagree", async () => {
 const r = await lookupPinnedPaymentControls({...control, currency:"USD"}, {
  lookup,
  trustLineLookup:async q=>({
   ...q, schema:TRUSTLINE_CORROBORATED_SCHEMA, status:"CORROBORATED", ledgerIndex:101, trustLineFrozen:true, trustLineAuthorized:true, issuerDeepFrozen:false, holderDeepFrozen:false,
   evidenceSources:["source-a", "source-b"],
  }),
 });
 assert.equal(r.status, "UNKNOWN");
 assert.equal(r.trustLineFrozen, null);
 assert.deepEqual(r.reasonCodes, ["CONTROL_LEDGER_INDEX_CONFLICT"]);
 assert.equal(r.evidence.destination.ledgerIndex, 100);
 assert.equal(r.evidence.issuer.ledgerIndex, 100);
 assert.deepEqual(r.evidence.trustLine.evidenceSources, ["source-a", "source-b"]);
});

test("requires control and transaction ledger indices to agree", async () => {
 const r = await reviewCaseWithLedgerControls(input, {
  review:async()=>({transaction:tx}),
  controls:async()=>({...completeControls, ledgerIndex:101}),
 });
 assert.deepEqual(r.reasonCodes, ["CONTROL_LEDGER_INDEX_CONFLICT"]);
 assert.equal(r.verdict, "HOLD");
});


test("legacy or missing trustline schema cannot corroborate payment controls", async () => {
 for (const schema of [undefined, null, "noshashi.xrpl.trustline.corroborated.v0", "unexpected"]) {
  const result = await lookupPinnedPaymentControls({...control, currency:"USD"}, {
   lookup,
   trustLineLookup:async q=>({...q, schema, status:"CORROBORATED", ledgerIndex:100,
    trustLineFrozen:false, trustLineAuthorized:true, issuerDeepFrozen:false, holderDeepFrozen:false}),
  });
  assert.equal(result.status, "PARTIAL_CORROBORATED");
  assert.equal(result.trustLineAuthorized, null);
  assert.equal(result.issuerAuthorizationConditionMet, null);
  assert.deepEqual(result.reasonCodes, ["TRUST_LINE_EVIDENCE_UNAVAILABLE"]);
  assert.equal(result.authorizationGranted, false);
 }
});


test("unknown deep-freeze evidence cannot become complete payment controls", async()=>{
 for(const field of ["issuerDeepFrozen","holderDeepFrozen"]){
  for(const value of [undefined,null,"false",0]){
   const result=await lookupPinnedPaymentControls({...control,currency:"USD"},{
    lookup,
    trustLineLookup:async q=>({...q,schema:TRUSTLINE_CORROBORATED_SCHEMA,
     status:"CORROBORATED",ledgerIndex:100,trustLineFrozen:false,
     trustLineAuthorized:true,issuerDeepFrozen:false,holderDeepFrozen:false,[field]:value}),
   });
   assert.equal(result.status,"PARTIAL_CORROBORATED",`${field}: ${value}`);
   assert.deepEqual(result.reasonCodes,["TRUST_LINE_EVIDENCE_UNAVAILABLE"]);
   assert.equal(result.issuerDeepFrozen,null);
   assert.equal(result.holderDeepFrozen,null);
   assert.equal(result.authorizationGranted,false);
  }
 }
});


test("blocking case failures survive composition without a control lookup", async()=>{
 for(const code of ["CASE_TRANSACTION_IDENTITY_MISMATCH","CASE_PAYMENT_DESTINATION_MISMATCH",
  "CASE_LEDGER_EVIDENCE_CONFLICT","EVIDENCE_SCHEMA_INVALID",
  "RECEIPT_EVIDENCE_INSUFFICIENT","EVIDENCE_ATTESTATION_UNAVAILABLE"]){
  let calls=0;
  const result=await reviewCaseWithLedgerControls(input,{
   review:async()=>({transaction:tx,receipt:null,reasonCodes:[code,code]}),
   controls:async()=>{calls++;return completeControls;},
  });
  assert.deepEqual(result.reasonCodes,[code]);
  assert.equal(calls,0);
  assert.equal(result.controls,null);
  assert.equal(result.verdict,"HOLD");
  assert.equal(result.authorizationGranted,false);
 }
});

test("rejected transactions and malformed pins never reach controls", async () => {
  for (const [transaction, code] of [
    [tx, "TRANSACTION_EVIDENCE_UNVERIFIED"],
    [tx, "TRANSACTION_NOT_SUCCESSFUL"],
    [{...tx, ledgerHash:[L]}, null],
  ]) {
    let called = false;
    const result = await reviewCaseWithLedgerControls(input, {
      review:async()=>({transaction, reasonCodes:code ? [code] : []}),
      controls:async()=>{called=true;},
    });
    assert.equal(called, false);
    assert.equal(result.verdict, "HOLD");
    assert.equal(result.authorizationGranted, false);
    assert.equal(result.controlAttestation, undefined);
    assert.deepEqual(result.reasonCodes, [code ?? "TRANSACTION_EVIDENCE_UNVERIFIED"]);
  }
});

test("payment instruction failures stop before controls", async () => {
 const expectedPayment={asset:null,value:"123",destinationTag:null};
 let called=false;
 const result=await reviewCaseWithLedgerControls({...input,expectedPayment},{
   review:async payload=>{
     assert.deepEqual(payload.expectedPayment,expectedPayment);
     return {transaction:tx,reasonCodes:["PAYMENT_INSTRUCTION_UNVERIFIED"]};
   },
   controls:async()=>{called=true;},
 });
 assert.deepEqual(result.reasonCodes,["PAYMENT_INSTRUCTION_UNVERIFIED"]);
 assert.equal(called,false);
 assert.equal(result.authorizationGranted,false);
});

test("missing configured instruction proof stops the composed review", async () => {
 const result=await reviewCaseWithLedgerControls({...input,expectedPayment:{asset:null,value:"42",destinationTag:0}},
   {instructionTrust:{},controls:async()=>assert.fail("no controls")});
 assert.deepEqual(result.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
 assert.equal(result.controls,null);
 assert.equal(result.authorizationGranted,false);
});

test("legacy review cannot satisfy configured instruction verification", async () => {
 const result=await reviewCaseWithLedgerControls(input,{
   instructionTrust:{},review:async()=>({transaction:tx,paymentComparison:"MATCH"}),
 });
 assert.deepEqual(result.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
 assert.equal(result.controls,null);
});

test("a single verified instruction cannot satisfy a two-role review", async () => {
 const result=await reviewCaseWithLedgerControls(input,{
   instructionTrust:{maker:{},checker:{}},
   review:async()=>({transaction:tx,instructionAuthenticated:true,paymentComparison:"MATCH"}),
   controls:async()=>assert.fail("controls must not run"),
 });
 assert.deepEqual(result.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
 assert.equal(result.controls,null);
});

test("two signatures alone cannot satisfy single-use mode", async () => {
 const result=await reviewCaseWithLedgerControls(input,{
   instructionTrust:{maker:{},checker:{},validity:{}},
   review:async()=>({transaction:tx,instructionAuthenticated:true,dualInstructionVerified:true,paymentComparison:"MATCH"}),
   controls:async()=>assert.fail("controls must not run"),
 });
 assert.deepEqual(result.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
 assert.equal(result.controls,null);
});

test("deposit authorization and clawback are reported, and missing evidence is not clear",async()=>{
 const review=async()=>({transaction:tx,verdict:"HOLD"});
 const codes=async extra=>(await reviewCaseWithLedgerControls(input,{review,controls:request=>
  lookupPinnedPaymentControls(request,{lookup:async r=>({...await lookup(r),...extra})})})).reasonCodes;
 const on=await codes({depositAuth:true,allowClawback:true});
 assert.ok(on.includes("DESTINATION_DEPOSIT_AUTH_ENABLED")&&on.includes("ISSUER_CLAWBACK_ENABLED"));
 const off=await codes({depositAuth:false,allowClawback:false});
 assert.ok(!off.some(code=>/DEPOSIT_AUTH|CLAWBACK/.test(code)));
 const missing=await codes({depositAuth:undefined,allowClawback:undefined});
 assert.ok(missing.includes("DESTINATION_DEPOSIT_AUTH_UNKNOWN")&&missing.includes("ISSUER_CLAWBACK_UNKNOWN"));
});

test("incomplete account settings retain pinned freeze warnings without complete evidence",async()=>{
 for(const value of [undefined,null,0,"false"]){
  for(const missing of ["destination","issuer","both"]){
   const result=await reviewCaseWithLedgerControls({...input,currency:"USD"},{
    review:async()=>({transaction:tx}),
    controls:request=>lookupPinnedPaymentControls(request,{
     lookup:async q=>{
      const root=await lookup(q);
      if(q.account===issuer) root.requireAuth=true;
      if(q.account===destination&&missing!=="issuer") root.depositAuth=value;
      if(q.account===issuer&&missing!=="destination") root.allowClawback=value;
      return root;
     },
     trustLineLookup:async q=>({...q,schema:TRUSTLINE_CORROBORATED_SCHEMA,
      status:"CORROBORATED",ledgerIndex:100,trustLineFrozen:true,
      trustLineAuthorized:false,issuerDeepFrozen:false,holderDeepFrozen:false}),
    }),
   });
   const expected=[];
   if(missing!=="issuer") expected.push("DESTINATION_DEPOSIT_AUTH_UNKNOWN");
   if(missing!=="destination") expected.push("ISSUER_CLAWBACK_UNKNOWN");
   assert.equal(result.controls.status,"PARTIAL_CORROBORATED");
   assert.deepEqual(result.controls.reasonCodes,expected);
   for(const code of expected) assert.ok(result.reasonCodes.includes(code));
   assert.ok(result.reasonCodes.includes("ISSUER_TRUST_LINE_FROZEN"));
   assert.ok(result.reasonCodes.includes("ISSUER_TRUST_LINE_AUTHORIZATION_REQUIRED"));
   assert.ok(!result.reasonCodes.includes("TRUST_LINE_EVIDENCE_UNAVAILABLE"));
   assert.equal(result.verdict,"HOLD");
   assert.equal(result.authorizationGranted,false);
  }
 }
});
