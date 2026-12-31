import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewInstitutionalCase } from "./institutional-case-review.mjs";
import { attestEvidenceReceipt, createEvidenceReceipt, verifyEvidenceAttestation, verifyEvidenceReceipt } from "./evidence-receipt.mjs";
const H="A".repeat(64), L="B".repeat(64), L2="C".repeat(64);
const report={schema:"noshashi.autopsy.v1",network:"xrpl-mainnet",hash:H,
 status:"VERIFIED_FACT",validated:true,ledgerIndex:100,ledgerHash:L,
 resultCode:"tesSUCCESS",disposition:"SUCCESS",reasonCodes:[],
 evidenceSources:["InFTF","Honeycluster"],provenance:"two-rpc-providers",simulated:false};
const approved={network:"xrpl-mainnet",transactionHash:H,ledgerIndex:99,ledgerHash:L2,
 destination:"rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY",
 destinationTagRequired:false,issuerGlobalFreeze:false,trustLineFrozen:false,
 trustLineAuthorized:true,policyVersion:"policy-1"};
const current={...approved,ledgerIndex:100,ledgerHash:L};
const input={hash:H,approved,current};
const lookup=async()=>report;
test("composes verified tx, unchanged drift and tamper-detectable receipt without GO",async()=>{
 const r=await reviewInstitutionalCase(input,{lookup});
 assert.equal(r.verdict,"HOLD");
 assert.equal(r.authorizationGranted,false);
 assert.equal(r.controlEvidenceAuthenticated,false);
 assert.equal(r.transaction.disposition,"SUCCESS");
 assert.equal(r.drift.verdict,"UNCHANGED");
 assert.equal(verifyEvidenceReceipt(r.receipt),true);
 assert.ok(r.reasonCodes.includes("CONTROL_SNAPSHOTS_NOT_AUTHENTICATED"));
});
test("material freeze drift keeps case on HOLD",async()=>{
 const r=await reviewInstitutionalCase({...input,current:{...current,issuerGlobalFreeze:true}},{lookup});
 assert.equal(r.verdict,"HOLD");
 assert.deepEqual(r.drift.reasonCodes,["MATERIAL_APPROVAL_DRIFT"]);
});
test("UNKNOWN tx evidence never creates receipt",async()=>{
 const r=await reviewInstitutionalCase(input,{lookup:async()=>({...report,status:"UNKNOWN",validated:false})});
 assert.equal(r.receipt,null);
 assert.deepEqual(r.reasonCodes,["TRANSACTION_EVIDENCE_UNVERIFIED"]);
});
test("lookup outage cannot grant approval",async()=>{
 const r=await reviewInstitutionalCase(input,{lookup:async()=>{throw Error("offline")}});
 assert.equal(r.receipt,null);
 assert.deepEqual(r.reasonCodes,["TRANSACTION_LOOKUP_UNAVAILABLE"]);
});
test("different hash and conflicting ledger are rejected",async()=>{
 const wrong=await reviewInstitutionalCase({...input,current:{...current,transactionHash:"D".repeat(64)}},{lookup});
 assert.deepEqual(wrong.reasonCodes,["CASE_TRANSACTION_IDENTITY_MISMATCH"]);
 const conflict=await reviewInstitutionalCase({...input,current:{...current,ledgerHash:"E".repeat(64)}},{lookup});
 assert.deepEqual(conflict.reasonCodes,["CASE_LEDGER_EVIDENCE_CONFLICT"]);
});
test("failed transaction gets receipt of failure but no approval",async()=>{
 const r=await reviewInstitutionalCase(input,{lookup:async()=>({...report,resultCode:"tecNO_DST",disposition:"FAILED",reasonCodes:["tecNO_DST"]})});
 assert.equal(r.verdict,"HOLD");
 assert.equal(verifyEvidenceReceipt(r.receipt),true);
 assert.ok(r.reasonCodes.includes("TRANSACTION_NOT_SUCCESSFUL"));
});
test("unrecognized case fields are rejected",async()=>{
 const r=await reviewInstitutionalCase({...input,override:true},{lookup});
 assert.deepEqual(r.reasonCodes,["INVALID_CASE_INPUT"]);
});

test("malformed snapshot hashes remain HOLD without a receipt",async()=>{
 for(const value of [123,{},[]]){
  for(const side of ["approved","current"]){
   const r=await reviewInstitutionalCase({...input,[side]:{...input[side],transactionHash:value}},{lookup});
   assert.equal(r.verdict,"HOLD");
   assert.equal(r.receipt,null);
   assert.deepEqual(r.reasonCodes,["CASE_TRANSACTION_IDENTITY_MISMATCH"]);
  }
  const r=await reviewInstitutionalCase({...input,current:{...current,ledgerHash:value}},{lookup});
  assert.equal(r.verdict,"HOLD");
  assert.equal(r.receipt,null);
  assert.deepEqual(r.reasonCodes,["CASE_LEDGER_EVIDENCE_CONFLICT"]);
 }
});

test("opt-in case attestation verifies only against the configured signer and evidence", async () => {
 const trusted = generateKeyPairSync("ed25519");
 const other = generateKeyPairSync("ed25519");
 const unsigned = await reviewInstitutionalCase(input, {lookup});
 assert.equal(unsigned.evidenceAttestation, undefined);
 const result = await reviewInstitutionalCase(input, {lookup, attestationKey:trusted.privateKey});
 const {receipt, evidenceAttestation} = JSON.parse(JSON.stringify(result));
 assert.equal(result.verdict, "HOLD");
 assert.equal(result.authorizationGranted, false);
 assert.equal(result.controlEvidenceAuthenticated, false);
 assert.equal(verifyEvidenceAttestation(receipt, evidenceAttestation, trusted.publicKey), true);
 assert.equal(verifyEvidenceAttestation(receipt, evidenceAttestation, other.publicKey), false);
 assert.equal(verifyEvidenceAttestation(receipt, attestEvidenceReceipt(receipt, other.privateKey), trusted.publicKey), false);
 const replacement = createEvidenceReceipt({...report, ledgerIndex:101});
 assert.equal(verifyEvidenceReceipt(replacement), true);
 assert.equal(verifyEvidenceAttestation(replacement, evidenceAttestation, trusted.publicKey), false);
 assert.equal(verifyEvidenceAttestation(receipt, {...evidenceAttestation, signature:"A".repeat(86)}, trusted.publicKey), false);
 assert.equal(verifyEvidenceAttestation(receipt, {...evidenceAttestation, keyId:"0".repeat(64)}, trusted.publicKey), false);
});

test("invalid attestation configuration fails closed without an unsigned fallback", async () => {
 const {publicKey} = generateKeyPairSync("ed25519");
 const result = await reviewInstitutionalCase(input, {lookup, attestationKey:publicKey});
 assert.equal(result.verdict, "HOLD");
 assert.equal(result.receipt, null);
 assert.equal(result.evidenceAttestation, undefined);
 assert.deepEqual(result.reasonCodes, ["EVIDENCE_ATTESTATION_UNAVAILABLE"]);
});


test("invalid snapshot schemas cannot produce unsigned or signed case receipts", async () => {
 const {privateKey} = generateKeyPairSync("ed25519");
 for (const side of ["approved", "current"]) {
  for (const changes of [{policyVersion:""}, {trustLineAuthorized:"true"}, {unexpected:true}]) {
   for (const attestationKey of [undefined, privateKey]) {
    const result = await reviewInstitutionalCase({...input,
     [side]:{...input[side], ...changes}}, {lookup, attestationKey});
    assert.deepEqual(result.reasonCodes, ["EVIDENCE_SCHEMA_INVALID"]);
    assert.equal(result.receipt, null);
    assert.equal(result.evidenceAttestation, undefined);
    assert.equal(result.authorizationGranted, false);
   }
  }
 }
});
test("observed payment destination binds both snapshots before signing", async () => {
 const {privateKey, publicKey} = generateKeyPairSync("ed25519");
 const observed = {...report, paymentDestination:current.destination,
   paymentDestinationTag:null,paymentAsset:null,deliveredAmount:{unit:"drops",value:"42"}};
 const different = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
 for (const sides of [["approved"], ["current"], ["approved", "current"]]) {
  const request = {...input};
  for (const side of sides) request[side] = {...input[side], destination:different};
  const result = await reviewInstitutionalCase(request,
   {lookup:async()=>observed, attestationKey:privateKey});
  assert.deepEqual(result.reasonCodes, ["CASE_PAYMENT_DESTINATION_MISMATCH"]);
  assert.equal(result.receipt, null);
  assert.equal(result.evidenceAttestation, undefined);
 }
 const matching = await reviewInstitutionalCase(input,
  {lookup:async()=>observed, attestationKey:privateKey});
 assert.equal(verifyEvidenceAttestation(matching.receipt, matching.evidenceAttestation, publicKey), true);
 assert.equal(matching.verdict, "HOLD");
});

test("case receipts require consistent finalized mainnet results", async () => {
  const {privateKey} = generateKeyPairSync("ed25519");
  for (const change of [
    {network:"xrpl-testnet"}, {network:undefined}, {resultCode:"tecNO_DST"},
    {disposition:"FAILED"}, {disposition:"UNKNOWN"}, {resultCode:["tesSUCCESS"]},
    {resultCode:"terRETRY", disposition:"FAILED"},
    {reasonCodes:["tecPATH_DRY"]}, {reasonCodes:undefined}, {reasonCodes:""},
    {resultCode:"tecNO_DST", disposition:"FAILED", reasonCodes:["tecPATH_DRY"]},
  ]) {
    const result = await reviewInstitutionalCase(input, {
      lookup:async()=>({...report,...change}), attestationKey:privateKey,
    });
    assert.deepEqual(result.reasonCodes, ["TRANSACTION_EVIDENCE_UNVERIFIED"]);
    assert.equal(result.receipt, null);
    assert.equal(result.evidenceAttestation, undefined);
    assert.equal(result.verdict, "HOLD");
  }
});

test("payment reconciliation requires exact delivery, issuer, recipient and tag", async () => {
 const asset={issuer:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59", currency:"USD"};
 const expectedPayment={asset,value:"92.7851455",destinationTag:0};
 const delivered={...report,paymentDestination:approved.destination,paymentDestinationTag:0,
   paymentAsset:asset,deliveredAmount:{unit:"issued",value:"92.7851455"}};
 const run=(change,expected=expectedPayment)=>reviewInstitutionalCase(
   {...input,expectedPayment:expected},{lookup:async()=>({...delivered,...change})});
 const match=await run({});
 assert.equal(match.paymentComparison,"MATCH");
 assert.equal(match.authorizationGranted,false);
 assert.equal(match.verdict,"HOLD");
 assert.ok(match.receipt);
 for(const change of [{paymentDestination:null},{paymentDestination:asset.issuer},
   {paymentDestinationTag:null},{paymentDestinationTag:undefined},
   {paymentAsset:{...asset,issuer:approved.destination}},
   {paymentAsset:{...asset,currency:"EUR"}},{deliveredAmount:null},
   {deliveredAmount:{unit:"issued",value:"92.785145500000001"}}]){
   const result=await run(change);
   assert.equal(result.receipt,null);
   assert.notEqual(result.paymentComparison,"MATCH");
 }
 for(const value of [0,"0","-1","1e2",["92.7851455"]]){
   assert.equal((await run({},{...expectedPayment,value})).receipt,null);
 }
 const xrp={asset:null,value:"9007199254740993",destinationTag:null};
 const native={paymentAsset:null,paymentDestinationTag:null,deliveredAmount:{unit:"drops",value:xrp.value}};
 assert.equal((await run(native,xrp)).paymentComparison,"MATCH");
 assert.equal((await run(native,{...xrp,value:"9007199254740992"})).receipt,null);
});

test("configured instruction verification cannot downgrade or change during lookup", async () => {
  const {createHash} = await import("node:crypto");
  const {canonicalEvidence, signAttestation} = await import("../supabase/functions/_shared/evidence-receipt.mjs");
  const {privateKey,publicKey} = generateKeyPairSync("ed25519");
  const expectedPayment = {asset:null,value:"42",destinationTag:0};
  const request = structuredClone({...input,expectedPayment});
  const digest = createHash("sha256").update(canonicalEvidence({hash:H,approved,expectedPayment})).digest("hex");
  const attestation = signAttestation("noshashi.payment-instruction.research.v0",digest,privateKey);
  const instructionTrust = {publicKey,attestation};
  let calls = 0;
  const read = async () => {
    calls++;
    request.expectedPayment.value = "99";
    return {...report,paymentDestination:approved.destination,paymentDestinationTag:0,
      paymentAsset:null,deliveredAmount:{unit:"drops",value:"42"}};
  };
  for (const [change,trust] of [
    [{hash:L},instructionTrust], [{approved:{...approved,policyVersion:"v2"}},instructionTrust],
    [{expectedPayment:{...expectedPayment,value:"99"}},instructionTrust],
    [{expectedPayment:{...expectedPayment,destinationTag:null}},instructionTrust],
    [{expectedPayment:undefined},instructionTrust], [{},null], [{},undefined],
    [{},{publicKey}], [{},{attestation,publicKey:generateKeyPairSync("ed25519").publicKey}],
  ]) {
    const result = await reviewInstitutionalCase({...request,...change},{lookup:read,instructionTrust:trust});
    assert.deepEqual(result.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
    assert.equal(result.receipt,null);
    assert.equal(result.authorizationGranted,false);
  }
  assert.equal(calls,0);
  const result = await reviewInstitutionalCase(request,{lookup:read,instructionTrust});
  assert.equal(result.instructionAuthenticated,true);
  assert.equal(result.paymentComparison,"MATCH");
  assert.equal(result.verdict,"HOLD");
  assert.equal(result.authorizationGranted,false);
});

test("maker and checker must be distinct principals with role-specific proofs", async () => {
  const {createHash} = await import("node:crypto");
  const {canonicalEvidence, signAttestation} = await import("../supabase/functions/_shared/evidence-receipt.mjs");
  const expectedPayment = {asset:null,value:"42",destinationTag:0};
  const request = {...input,expectedPayment};
  const digest = createHash("sha256").update(canonicalEvidence({hash:H,approved,expectedPayment})).digest("hex");
  const keys = generateKeyPairSync("ed25519");
  function proof(role, principalId, pair = generateKeyPairSync("ed25519"), hash = digest) {
    return {principalId,publicKey:pair.publicKey,
      attestation:signAttestation("noshashi.payment-instruction."+role+".research.v1",hash,pair.privateKey)};
  }
  const maker = proof("maker","alice",keys);
  const checker = proof("checker","bob");
  let calls = 0;
  const read = async () => {
    calls++;
    return {...report,paymentDestination:approved.destination,paymentDestinationTag:0,
      paymentAsset:null,deliveredAmount:{unit:"drops",value:"42"}};
  };
  for (const instructionTrust of [
    {maker}, {maker,checker:null}, {maker:checker,checker:maker},
    {maker,checker:proof("checker","alice")}, {maker,checker:proof("checker","bob",keys)},
    {maker,checker:proof("checker","bob",undefined,L)},
    {maker,checker:{...checker,principalId:" Alice "}},
  ]) {
    const rejected = await reviewInstitutionalCase(request,{lookup:read,instructionTrust});
    assert.deepEqual(rejected.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
    assert.equal(rejected.receipt,null);
  }
  assert.equal(calls,0);
  const result = await reviewInstitutionalCase(request,{lookup:read,instructionTrust:{maker,checker}});
  assert.equal(result.dualInstructionVerified,true);
  assert.equal(result.paymentComparison,"MATCH");
  assert.equal(result.authorizationGranted,false);
  assert.equal(result.verdict,"HOLD");
});

test("single-use review binds validity and tenant and claims one local marker", async t => {
  const {createHash} = await import("node:crypto");
  const {mkdtemp,rm} = await import("node:fs/promises");
  const {tmpdir} = await import("node:os");
  const {join} = await import("node:path");
  const {canonicalEvidence,signAttestation} = await import("../supabase/functions/_shared/evidence-receipt.mjs");
  const directory = await mkdtemp(join(tmpdir(),"review-"));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const expectedPayment={asset:null,value:"42",destinationTag:0};
  const request={...input,expectedPayment};
  const now=Date.now();
  const window={tenant:"desk-a",nonce:"a".repeat(32),issuedAt:now-1000,expiresAt:now+60000};
  function signed(validity) {
    const digest=createHash("sha256").update(canonicalEvidence({
      hash:H,approved,expectedPayment,validity,
    })).digest("hex");
    function role(principalId) {
      const {publicKey,privateKey}=generateKeyPairSync("ed25519");
      return {principalId,publicKey,attestation:signAttestation(
        "noshashi.payment-instruction."+principalId+".research.v1",digest,privateKey)};
    }
    return {maker:role("maker"),checker:role("checker"),validity,tenant:"desk-a",directory};
  }
  let calls=0;
  const run=instructionTrust=>reviewInstitutionalCase(request,{instructionTrust,lookup:async()=>{
    calls++;
    return {...report,paymentDestination:approved.destination,paymentDestinationTag:0,
      paymentAsset:null,deliveredAmount:{unit:"drops",value:"42"}};
  }});
  const trust=signed(window);
  for(const invalid of [signed({...window,expiresAt:now}),signed({...window,issuedAt:now+30000}),
      {...trust,tenant:"desk-b"},{...trust,directory:join(directory,"missing")},
      {...trust,validity:{...window,expiresAt:now+70000}}]){
    assert.equal((await run(invalid)).receipt,null);
  }
  assert.equal(calls,0);
  const results=await Promise.all([run(trust),run(trust)]);
  assert.equal(results.filter(r=>r.singleUseVerified===true && r.receipt).length,1);
  assert.equal((await run(signed(window))).receipt,null);
  assert.equal(calls,1);
});

test("shared claims require exact database confirmation and cannot fall back to files", async t => {
  const {createHash,randomBytes}=await import("node:crypto");
  const {canonicalEvidence,signAttestation}=await import("../supabase/functions/_shared/evidence-receipt.mjs");
  const expectedPayment={asset:null,value:"42",destinationTag:0};
  const now=Date.now();
  const validity={tenant:"desk-a",nonce:randomBytes(16).toString("hex"),issuedAt:now-1000,expiresAt:now+60000};
  const digest=createHash("sha256").update(canonicalEvidence({
    hash:H,approved,expectedPayment,validity,replayScope:"postgres-v1",
  })).digest("hex");
  function role(principalId) {
    const {publicKey,privateKey}=generateKeyPairSync("ed25519");
    return {principalId,publicKey,attestation:signAttestation(
      "noshashi.payment-instruction."+principalId+".research.v1",digest,privateKey)};
  }
  const trust={maker:role("maker"),checker:role("checker"),tenant:validity.tenant,validity};
  let calls=0;
  const run=storage=>reviewInstitutionalCase({...input,expectedPayment},{
    instructionTrust:{...trust,...storage},lookup:async()=>{
      calls++;
      return {...report,paymentDestination:approved.destination,paymentDestinationTag:0,
        paymentAsset:null,deliveredAmount:{unit:"drops",value:"42"}};
    }});
  for (const storage of [{directory:"/missing"}, {pool:null},
    {pool:{query:async()=>{throw Error("offline");}}},
    {pool:{query:async()=>({command:"INSERT",rowCount:1,rows:[{tenant:"other",nonce:validity.nonce}]})}}]) {
    assert.equal((await run(storage)).receipt,null);
  }
  assert.equal(calls,0);
  const password=process.env.NOSHASHI_DISPOSABLE_PG_PASSWORD;
  if (!password) {
    const pool={query:async()=>({command:"INSERT",rowCount:1,rows:[validity]})};
    assert.equal((await run({pool})).sharedClaimVerified,true);
    return;
  }
  const {Pool}=await import("pg");
  const pools=Array.from({length:4},()=>new Pool({host:"127.0.0.1",port:55487,
    database:"postgres",user:"desk-a",password,ssl:false,connectionTimeoutMillis:3000}));
  t.after(()=>Promise.all(pools.map(pool=>pool.end())));
  const results=await Promise.all(pools.map(pool=>run({pool})));
  assert.equal(results.filter(r=>r.sharedClaimVerified && r.receipt).length,1);
  assert.equal(results.filter(r=>r.receipt===null).length,3);
  assert.equal(calls,1);
});

test("later observations cannot hide a conflicting approval ledger or post-payment approval", async()=>{
 const later={...current,ledgerIndex:102,ledgerHash:"D".repeat(64)};
 for (const ledgerIndex of [100,101]) {
   const result=await reviewInstitutionalCase({...input,approved:{...approved,ledgerIndex},current:later},{lookup});
   assert.equal(result.verdict,"HOLD");
   assert.equal(result.receipt,null);
   assert.deepEqual(result.reasonCodes,["CASE_LEDGER_EVIDENCE_CONFLICT"]);
 }
 const same=await reviewInstitutionalCase({...input,approved:current,current:later},{lookup});
 assert.ok(same.receipt);
});

test("invalid delivery evidence cannot be matched or signed with or without instructions",async()=>{
 const {privateKey}=generateKeyPairSync("ed25519");
 const asset={issuer:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59",currency:"USD"};
 const deliveredAmount={unit:"issued",value:"1"};
 const payment={...report,paymentDestination:approved.destination,paymentDestinationTag:0,
   paymentAsset:asset,deliveredAmount};
 for(const patch of [
   {deliveredAmount:{unit:"issued",value:"1.0000000000000001"}},
   {deliveredAmount:{unit:"issued",value:"1"+"0".repeat(96)}},
   {deliveredAmount:{...deliveredAmount,mpt_issuance_id:"A".repeat(48)}},
   {paymentAsset:{...asset,mpt_issuance_id:"A".repeat(48)}},
   {paymentAsset:null,deliveredAmount:{unit:"drops",value:"100000000000000001"}},
   {paymentDestination:null},{deliveredAmount:null},
   {paymentDestination:null,paymentAsset:null,deliveredAmount:null,paymentDestinationTag:1},
   {resultCode:"tecNO_DST",disposition:"FAILED"}
 ]){
   const tx={...payment,...patch};
   const expectedPayment={asset:tx.paymentAsset===null?null:asset,value:tx.deliveredAmount?.value??"1",destinationTag:0};
   for(const request of [input,{...input,expectedPayment}]){
     const result=await reviewInstitutionalCase(request,{lookup:async()=>tx,attestationKey:privateKey});
     assert.equal(result.receipt,null);
     assert.equal(result.evidenceAttestation,undefined);
     assert.notEqual(result.paymentComparison,"MATCH");
     assert.equal(result.authorizationGranted,false);
   }
 }
});

test("receipt-only signing cannot match instructions edited during lookup", async () => {
  const {privateKey} = generateKeyPairSync("ed25519");
  const request = structuredClone({...input,expectedPayment:{asset:null,value:"42",destinationTag:0}});
  const pending = reviewInstitutionalCase(request, {
    attestationKey:privateKey,
    lookup:async()=>({...report,paymentDestination:approved.destination,paymentDestinationTag:0,
      paymentAsset:null,deliveredAmount:{unit:"drops",value:"99"}}),
  });
  request.expectedPayment.value = "99";
  const result = await pending;
  assert.deepEqual(result.reasonCodes, ["PAYMENT_INSTRUCTION_UNVERIFIED"]);
  assert.equal(result.receipt, null);
  assert.equal(result.evidenceAttestation, undefined);
  assert.equal(result.authorizationGranted, false);
});

test("an uncopyable review request holds before the lookup", async () => {
  let calls = 0;
  const result = await reviewInstitutionalCase({...input,current:{...current,policyVersion:()=>null}},
    {lookup:async()=>{calls++;return report}});
  assert.equal(calls, 0);
  assert.deepEqual(result.reasonCodes, ["INVALID_CASE_INPUT"]);
  assert.equal(result.receipt, null);
  assert.equal(result.verdict, "HOLD");
});
