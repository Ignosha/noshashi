import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalEvidence, signAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";
import { createHash, generateKeyPairSync } from "node:crypto";
import { createEvidenceReceipt, attestEvidenceReceipt } from "./evidence-receipt.mjs";

const delivery = {paymentAsset:null, paymentDestinationTag:null, deliveredAmount:{unit:"drops",value:"42"}};
const report = {
  schema:"noshashi.autopsy.v1", network:"xrpl-mainnet",
  hash:"A".repeat(64), status:"VERIFIED_FACT", validated:true,
  ledgerIndex:12345, ledgerHash:"B".repeat(64), resultCode:"tesSUCCESS",
  disposition:"SUCCESS", reasonCodes:[], evidenceSources:["InFTF","Honeycluster"],
  provenance:"two-rpc-providers",simulated:false,
};

test("authenticated approval checks the evidence on the selected exception", async (t) => {
 const { registerHooks } = await import("node:module");
 const env = {
  SUPABASE_URL: "https://example.invalid",
  SUPABASE_ANON_KEY: "anon-test",
  SUPABASE_SERVICE_ROLE_KEY: "service-test",
 };
 let handler;
 t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected network access"));
 const originalDeno = globalThis.Deno;
 globalThis.Deno = { env: { get: name => env[name] }, serve: callback => { handler = callback; } };
 const reviewerId = "11111111-1111-4111-8111-111111111111";
 const exceptionId = "22222222-2222-4222-8222-222222222222";
 const destination = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
 const otherDestination = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
 const { publicKey, privateKey } = generateKeyPairSync("ed25519");
 env.NOSHASHI_EVIDENCE_PUBLIC_KEY_PEM = publicKey.export({ format: "pem", type: "spki" });
 const source = otherDestination, caseId = "case-payment-test";
 const receipt = createEvidenceReceipt({ ...report, ...delivery, paymentSource:source, paymentDestination: destination });
 const attestation = attestEvidenceReceipt(receipt, privateKey);
 const instructionKey = generateKeyPairSync("ed25519");
 const organizationId = "33333333-3333-4333-8333-333333333333";
 const policyReceiptDigest = "D".repeat(64);
 env.NOSHASHI_INSTRUCTION_PUBLIC_KEY_PEM = instructionKey.publicKey.export({format:"pem",type:"spki"});
 const proof = (change={},key=instructionKey.privateKey) => {
  const payload = {source,caseId,organizationId,policyReceiptDigest,network:"xrpl-mainnet",transactionHash:report.hash,
   destination,asset:null,value:"42",destinationTag:null,...change};
  return signAttestation("noshashi.case-payment-instruction.research.v2",
   createHash("sha256").update(canonicalEvidence(payload)).digest("hex"),key);
 };
 const row = { case_id:caseId, organization_id:organizationId,receipt_digest:policyReceiptDigest,subject: otherDestination, evidence: { xrplPayment: {
  transactionHash: receipt.evidence.hash, receipt, attestation, instructionAttestation:proof(),
 } } };
 const calls = [];
 let decision = { ok: false, code: "XRPL_RECEIPT_UNVERIFIED" };
 const originalFactory = globalThis.noshashiTestCreateClient;
 globalThis.noshashiTestCreateClient = (_url, key, options) => {
  if (key === env.SUPABASE_SERVICE_ROLE_KEY) {
   return { schema: () => ({ rpc: async (name, args) => {
    calls.push([name, args]);
    return { data: decision, error: null };
   } }) };
  }
  assert.equal(key, env.SUPABASE_ANON_KEY);
  assert.equal(options.global.headers.Authorization, "Bearer test-reviewer");
  return {
   auth: {
    getUser: async () => ({ data: { user: { id: reviewerId } }, error: null }),
    mfa: { getAuthenticatorAssuranceLevel: async () => ({
     data: { currentLevel: "aal2", nextLevel: "aal2" }, error: null,
    }) },
   },
   schema: () => ({ from: () => ({ select: () => ({ eq: (field, id) => {
    assert.equal(field, "id");
    assert.equal(id, exceptionId);
    return { maybeSingle: async () => ({ data: row, error: null }) };
   } }) }) }),
  };
 };
 const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "jsr:@supabase/functions-js/edge-runtime.d.ts")
   return { url: "data:text/javascript,export%20{}", shortCircuit: true };
  if (specifier === "npm:@supabase/supabase-js@2")
   return { url: "data:text/javascript,export%20const%20createClient%20%3D%20globalThis.noshashiTestCreateClient", shortCircuit: true };
  return next(specifier, context);
 } });
 try {
  await import("../supabase/functions/noshashi-exception-decide/index.ts");
  const approve = () => handler(new Request("https://example.invalid/decide", {
   method: "POST",
   headers: { Authorization: "Bearer test-reviewer" },
   body: JSON.stringify({ exceptionId, decision: "approve" }),
  }));
  const refused = await approve();
  assert.equal(refused.status, 422);
  assert.equal((await refused.json()).code, "XRPL_RECEIPT_UNVERIFIED");
  assert.deepEqual(calls, []);

  row.subject = destination;
  const saved = row.evidence.xrplPayment;
  for (const instructionAttestation of [null,proof({source:destination}),proof({caseId:"another"}),proof({value:"43"}),proof({destinationTag:0}),
    proof({destination:otherDestination}),proof({organizationId:reviewerId}),
    proof({policyReceiptDigest:report.hash}),proof({transactionHash:policyReceiptDigest}),
    proof({asset:{issuer:otherDestination,currency:"USD"}}),proof({},privateKey)]) {
    row.evidence.xrplPayment = {...saved,instructionAttestation};
    assert.equal((await approve()).status,422);
    assert.deepEqual(calls,[]);
  }
  for(const invalid of [null,"", "other-case"]){
    row.case_id=invalid;
    row.evidence.xrplPayment=saved;
    assert.equal((await approve()).status,422);
    assert.deepEqual(calls,[]);
  }
  row.case_id=caseId;
  const pinned = env.NOSHASHI_INSTRUCTION_PUBLIC_KEY_PEM;
  for (const key of [undefined,env.NOSHASHI_EVIDENCE_PUBLIC_KEY_PEM]) {
    env.NOSHASHI_INSTRUCTION_PUBLIC_KEY_PEM = key;
    row.evidence.xrplPayment = {...saved,instructionAttestation:proof({},privateKey)};
    assert.equal((await approve()).status,422);
    assert.deepEqual(calls,[]);
  }
  env.NOSHASHI_INSTRUCTION_PUBLIC_KEY_PEM = pinned;
  const issued = {issuer:otherDestination,currency:"USD"};
  const issuedReceipt = createEvidenceReceipt({...report,paymentSource:source,paymentDestination:destination,
    paymentAsset:issued,paymentDestinationTag:0,deliveredAmount:{unit:"issued",value:"42"}});
  const issuedCase = {...saved,receipt:issuedReceipt,attestation:attestEvidenceReceipt(issuedReceipt,privateKey)};
  for (const asset of [{...issued,issuer:destination},{...issued,currency:"EUR"}]) {
    row.evidence.xrplPayment = {...issuedCase,instructionAttestation:proof({asset,destinationTag:0})};
    assert.equal((await approve()).status,422);
    assert.deepEqual(calls,[]);
  }
  row.evidence.xrplPayment = {...issuedCase,instructionAttestation:proof({asset:issued,destinationTag:0})};
  await approve();
  assert.equal(calls.length,1);
  calls.length=0;
  const incomplete = createEvidenceReceipt({...report,paymentDestination:destination});
  row.evidence.xrplPayment = {...saved,receipt:incomplete,attestation:attestEvidenceReceipt(incomplete,privateKey)};
  assert.equal((await approve()).status,422);
  assert.deepEqual(calls,[]);
  row.evidence.xrplPayment = saved;
  const mismatchedDigest = await approve();
  assert.equal(mismatchedDigest.status, 422);
  assert.equal((await mismatchedDigest.json()).code, "XRPL_RECEIPT_UNVERIFIED");
  assert.equal(calls.length, 1);
  calls.length = 0;

  decision = { ok: true };
  const approved = await approve();
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).ok, true);
  const {instructionDigest}=calls[0][1].p_verified;
  assert.match(instructionDigest,/^[a-f0-9]{64}$/);
  assert.deepEqual(calls, [["approve_verified_case_payment", {
   p_exception: exceptionId, p_actor: reviewerId, p_note: null, p_expires_in_days: 30,
   p_verified: { source,caseId,instructionDigest,instructionKeyId:saved.instructionAttestation.keyId, transactionHash: receipt.evidence.hash, evidenceDigest: receipt.evidenceDigest, keyId: attestation.keyId },
  }]]);
  const {verifyCasePaymentArchive}=await import("./verify-case-payment-archive.mjs");
  const bundle={exception:{...row,id:exceptionId},audit:{action:"exception.xrpl_verified",
    entity_type:"policy_exception",entity_id:exceptionId,organization_id:organizationId,
    new_state:{...calls[0][1].p_verified,policyReceiptDigest}}};
  const verify=b=>verifyCasePaymentArchive(b,env.NOSHASHI_EVIDENCE_PUBLIC_KEY_PEM,pinned);
  assert.equal(verify(bundle).status,"SIGNATURES_AND_REFERENCES_MATCH");
  assert.equal(verify(bundle).authorizationGranted,false);
  for (const key of Object.keys(bundle.audit.new_state)){
    const copy=structuredClone(bundle);
    delete copy.audit.new_state[key];
    assert.equal(verify(copy).status,"UNKNOWN");
  }
  const modified=structuredClone(bundle);
  modified.exception.evidence.xrplPayment.receipt.evidence.paymentSource=destination;
  assert.equal(verify(modified).status,"UNKNOWN");
 } finally {
  hooks.deregister();
  if (originalDeno === undefined) delete globalThis.Deno;
  else globalThis.Deno = originalDeno;
  if (originalFactory === undefined) delete globalThis.noshashiTestCreateClient;
  else globalThis.noshashiTestCreateClient = originalFactory;
 }
});
