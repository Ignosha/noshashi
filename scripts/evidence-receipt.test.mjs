import {createHash, generateKeyPairSync, sign} from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { attestControlEvidence, attestEvidenceReceipt, verifyControlEvidenceAttestation, verifyEvidenceAttestation, createEvidenceReceipt, verifyEvidenceReceipt, canonicalEvidence } from "./evidence-receipt.mjs";
const report = {
  schema:"noshashi.autopsy.v1", network:"xrpl-mainnet",
  hash:"A".repeat(64), status:"VERIFIED_FACT", validated:true,
  ledgerIndex:12345, ledgerHash:"B".repeat(64), resultCode:"tesSUCCESS",
  disposition:"SUCCESS", reasonCodes:[], evidenceSources:["InFTF","Honeycluster"],
  provenance:"two-rpc-providers",simulated:false,
};
test("stable digest survives JSON key order changes",()=>{
  const receipt=createEvidenceReceipt(report);
  assert.equal(receipt.signed,false);
  assert.equal(receipt.independentlyAuthenticated,false);
  assert.equal(verifyEvidenceReceipt(receipt),true);
  const reversed=Object.fromEntries(Object.entries(report).reverse());
  assert.equal(createEvidenceReceipt(reversed).evidenceDigest,receipt.evidenceDigest);
});
test("modification breaks digest verification",()=>{
  const receipt=createEvidenceReceipt(report);
  assert.equal(verifyEvidenceReceipt({...receipt,evidence:{...receipt.evidence,resultCode:"tecNO_DST"}}),false);
  assert.equal(verifyEvidenceReceipt({...receipt,evidenceDigest:"0".repeat(64)}),false);
});
test("UNKNOWN, simulated and unvalidated reports cannot be packaged as verified receipts",()=>{
  assert.throws(()=>createEvidenceReceipt({...report,status:"UNKNOWN"}),/INSUFFICIENT/);
  assert.throws(()=>createEvidenceReceipt({...report,simulated:true}),/INSUFFICIENT/);
  assert.throws(()=>createEvidenceReceipt({...report,validated:false}),/INSUFFICIENT/);
  assert.throws(()=>createEvidenceReceipt({...report,evidenceSources:["InFTF"]}),/INSUFFICIENT/);
});
test("rejects unsupported or oversized canonical values",()=>{
  assert.throws(()=>canonicalEvidence({f:()=>{}}),/UNSUPPORTED/);
  assert.throws(()=>canonicalEvidence({f:"x".repeat(20000)}),/TOO_LARGE/);
});

test("duplicate source labels and blank sources are rejected",()=>{
 for(const evidenceSources of [["InFTF"," inftf "],["InFTF"," "]]){
  assert.throws(()=>createEvidenceReceipt({...report,evidenceSources}),/INSUFFICIENT/);
 }
});
test("recomputed digest cannot make ineligible evidence pass verification",()=>{
 const receipt=createEvidenceReceipt(report);
 for(const changes of [{status:"UNKNOWN"},{simulated:true},{validated:false},{evidenceSources:["InFTF","InFTF"]}]){
  const evidence={...report,...changes};
  const evidenceDigest=createHash("sha256").update(canonicalEvidence(evidence)).digest("hex");
  assert.equal(verifyEvidenceReceipt({...receipt,evidence,evidenceDigest}),false);
 }
});

test("control attestation binds the pinned controls to one transaction receipt and signer", () => {
 const issuer = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
 const holder = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
 const transaction = {...report, paymentDestination:holder, paymentAsset:{issuer,currency:"USD"}};
 const receipt = createEvidenceReceipt(transaction);
 const pinned = {status:"CORROBORATED", ledgerHash:report.ledgerHash, ledgerIndex:report.ledgerIndex, evidenceSources:report.evidenceSources};
 const controls = {
  ...pinned, schema:"noshashi.xrpl.payment-controls.research.v0", authorizationGranted:false,
  requireDestinationTag:false, issuerGlobalFreeze:false, issuerRequireAuth:true,
  issuerDeepFrozen:true, holderDeepFrozen:false,
  trustLineFrozen:true, trustLineAuthorized:false, issuerAuthorizationConditionMet:false, evidence:{
   destination:{...pinned, account:holder, requireDestinationTag:false},
   issuer:{...pinned, account:issuer, globalFreeze:false, requireAuth:true},
   trustLine:{...pinned, schema:"noshashi.xrpl.trustline.corroborated.v1", holder, issuer, currency:"USD", trustLineFrozen:true, trustLineAuthorized:false, issuerDeepFrozen:true, holderDeepFrozen:false},
  },
 };
 const {publicKey, privateKey} = generateKeyPairSync("ed25519");
 const attestation = attestControlEvidence(receipt, controls, privateKey);
 for (const subject of ["destination", "issuer", "trustLine"]) {
  for (const evidenceSources of [undefined, ["InFTF"], ["InFTF", "InFTF"], ["InFTF", "Other"]]) {
   const altered = {...controls, evidence:{...controls.evidence,
    [subject]:{...controls.evidence[subject], evidenceSources}}};
   assert.throws(() => attestControlEvidence(receipt, altered, privateKey), /UNBOUND_CONTROL_EVIDENCE/);
   assert.equal(verifyControlEvidenceAttestation(receipt, altered, attestation, publicKey), false);
  }
 }

 for (const field of ["requireDestinationTag", "issuerGlobalFreeze", "issuerRequireAuth", "trustLineFrozen", "trustLineAuthorized", "issuerAuthorizationConditionMet", "issuerDeepFrozen", "holderDeepFrozen"]) {
  for (const value of [undefined, null, "false", !controls[field]]) {
   const altered = {...controls, [field]:value};
   assert.throws(() => attestControlEvidence(receipt, altered, privateKey), /INCONSISTENT_CONTROL_EVIDENCE/, field);
   assert.equal(verifyControlEvidenceAttestation(receipt, altered, attestation, publicKey), false);
  }
 }

 assert.equal(verifyControlEvidenceAttestation(receipt, controls, attestation, publicKey), true);
 for (const field of ["issuerDeepFrozen", "holderDeepFrozen"]) {
  for (const value of [undefined, null, "false", !controls[field]]) {
   const altered = {...controls, evidence:{...controls.evidence,
    trustLine:{...controls.evidence.trustLine, [field]:value}}};
   assert.throws(() => attestControlEvidence(receipt, altered, privateKey), /INCONSISTENT_CONTROL_EVIDENCE/);
  }
 }
 for (const issuerDeepFrozen of [true,false]) {
  for (const holderDeepFrozen of [true,false]) {
   const bound = {...controls, issuerDeepFrozen, holderDeepFrozen,
    evidence:{...controls.evidence, trustLine:{...controls.evidence.trustLine,
     issuerDeepFrozen, holderDeepFrozen}}};
   const signed = attestControlEvidence(receipt, bound, privateKey);
   assert.equal(verifyControlEvidenceAttestation(receipt, bound, signed, publicKey), true);
  }
 }
 // Even a mathematically valid signature cannot clear contradictory evidence.
 const contradictory = {...controls, issuerDeepFrozen:false};
 const contradictoryDigest = createHash("sha256").update(canonicalEvidence({
  transactionDigest:receipt.evidenceDigest, controls:contradictory,
 })).digest("hex");
 const contradictoryPayload = canonicalEvidence({schema:attestation.schema,
  algorithm:attestation.algorithm, keyId:attestation.keyId, evidenceDigest:contradictoryDigest});
 const contradictorySignature = sign(null, Buffer.from(contradictoryPayload), privateKey).toString("base64url");
 assert.equal(verifyControlEvidenceAttestation(receipt, contradictory,
  {...attestation, signature:contradictorySignature}, publicKey), false);

 const legacyControls = {
  ...controls,
  trustLineAuthorized:true,
  issuerAuthorizationConditionMet:true,
  evidence:{...controls.evidence,trustLine:{
   ...controls.evidence.trustLine,schema:"noshashi.xrpl.trustline.corroborated.v0",trustLineAuthorized:true,
  }},
 };
 const legacyDigest = createHash("sha256").update(canonicalEvidence({
  transactionDigest:receipt.evidenceDigest, controls:legacyControls,
 })).digest("hex");
 const legacyPayload = canonicalEvidence({
  schema:attestation.schema, algorithm:attestation.algorithm, keyId:attestation.keyId, evidenceDigest:legacyDigest,
 });
 const legacySignature = sign(null, Buffer.from(legacyPayload), privateKey).toString("base64url");
 const legacyAttestation = {...attestation, signature:legacySignature};
 assert.equal(verifyControlEvidenceAttestation(receipt, legacyControls, legacyAttestation, publicKey), false);
 assert.throws(() => attestControlEvidence(receipt, legacyControls, privateKey), /UNBOUND_CONTROL_EVIDENCE/);
 assert.equal(verifyControlEvidenceAttestation(receipt, {...controls, trustLineFrozen:false}, attestation, publicKey), false);
 assert.equal(verifyControlEvidenceAttestation(createEvidenceReceipt({...transaction, hash:"C".repeat(64)}), controls, attestation, publicKey), false);
 assert.equal(verifyControlEvidenceAttestation(receipt, controls, attestEvidenceReceipt(receipt, privateKey), publicKey), false);
 assert.equal(verifyEvidenceAttestation(receipt, attestation, publicKey), false);
 assert.throws(() => attestControlEvidence(receipt, {...controls, status:"PARTIAL_CORROBORATED"}, privateKey), /UNBOUND_CONTROL_EVIDENCE/);
 assert.throws(() => attestControlEvidence(receipt, {
  ...controls, evidence:{...controls.evidence, trustLine:{...controls.evidence.trustLine, currency:"EUR"}},
 }, privateKey), /UNBOUND_CONTROL_EVIDENCE/);
});


test("sparse arrays cannot collapse into different signed evidence", () => {
 assert.equal(canonicalEvidence([]), "[]");
 for (const sparse of [Array(1), Array(2), [, "present"]]) {
  assert.throws(() => canonicalEvidence(sparse), /UNSUPPORTED_EVIDENCE_VALUE/);
  assert.throws(() => createEvidenceReceipt({...report, diagnostics:sparse}), /UNSUPPORTED_EVIDENCE_VALUE/);
 }
 const receipt = createEvidenceReceipt({...report, diagnostics:[]});
 assert.equal(verifyEvidenceReceipt({...receipt,
  evidence:{...receipt.evidence, diagnostics:Array(1)}}), false);
 assert.equal(canonicalEvidence([null]), "[null]");
 assert.equal(verifyEvidenceReceipt(receipt), true);
});


test("case approval accepts only the trusted signature for the nominated successful payment", async () => {
  const { verifiedCasePayment } = await import("../supabase/functions/_shared/verified-case-payment.mjs");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({format:"pem", type:"spki"});
  const subject = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
  function attachment(overrides = {}) {
    const receipt = createEvidenceReceipt({...report, paymentDestination:subject, ...overrides});
    return {transactionHash:report.hash, receipt, attestation:attestEvidenceReceipt(receipt, privateKey)};
  }
  const valid = attachment();
  assert.deepEqual(verifiedCasePayment(valid, subject, pem), {
    transactionHash:report.hash, evidenceDigest:valid.receipt.evidenceDigest, keyId:valid.attestation.keyId,
  });
  for (const invalid of [attachment({network:"testnet"}), attachment({resultCode:"tecFAILED"}),
    attachment({paymentDestination:null}), {...valid, transactionHash:"C".repeat(64)},
    {...valid, receipt:{...valid.receipt, evidence:{...valid.receipt.evidence,ledgerIndex:1}}},
    {...valid, attestation:null}]) assert.equal(verifiedCasePayment(invalid, subject, pem), null);
  for (const key of [undefined, "invalid", generateKeyPairSync("ed25519").publicKey.export({format:"pem",type:"spki"})])
    assert.equal(verifiedCasePayment(valid, subject, key), null);
});

test("rotating case-review trust accepts only receipts signed by the selected key", async () => {
  const { verifiedCasePayment } = await import("../supabase/functions/_shared/verified-case-payment.mjs");
  const subject = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
  const receipt = createEvidenceReceipt({ ...report, paymentDestination: subject });
  function signer() {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    return {
      pem: publicKey.export({ type: "spki", format: "pem" }),
      attachment: { transactionHash: report.hash, receipt, attestation: attestEvidenceReceipt(receipt, privateKey) },
    };
  }
  const retired = signer();
  const replacement = signer();
  for (const [active, other] of [[retired, replacement], [replacement, retired]]) {
    const verified = verifiedCasePayment(active.attachment, subject, active.pem);
    assert.equal(verified?.keyId, active.attachment.attestation.keyId);
    assert.equal(verified?.evidenceDigest, receipt.evidenceDigest);
    assert.equal(verifiedCasePayment(other.attachment, subject, active.pem), null);
    assert.equal(verifiedCasePayment({
      ...other.attachment, attestation: { ...other.attachment.attestation, keyId: verified.keyId },
    }, subject, active.pem), null);
  }
  assert.equal(verifiedCasePayment(retired.attachment, subject, ""), null);
  assert.equal(verifiedCasePayment(replacement.attachment, subject, ""), null);
});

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
 const receipt = createEvidenceReceipt({ ...report, paymentDestination: destination });
 const attestation = attestEvidenceReceipt(receipt, privateKey);
 const row = { subject: otherDestination, evidence: { xrplPayment: {
  transactionHash: receipt.evidence.hash, receipt, attestation,
 } } };
 const calls = [];
 const originalFactory = globalThis.noshashiTestCreateClient;
 globalThis.noshashiTestCreateClient = (_url, key, options) => {
  if (key === env.SUPABASE_SERVICE_ROLE_KEY) {
   return { schema: () => ({ rpc: async (name, args) => {
    calls.push([name, args]);
    return { data: { ok: true }, error: null };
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
  const approved = await approve();
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).ok, true);
  assert.deepEqual(calls, [["approve_verified_case_payment", {
   p_exception: exceptionId, p_actor: reviewerId, p_note: null, p_expires_in_days: 30,
   p_verified: { transactionHash: receipt.evidence.hash, evidenceDigest: receipt.evidenceDigest, keyId: attestation.keyId },
  }]]);
 } finally {
  hooks.deregister();
  if (originalDeno === undefined) delete globalThis.Deno;
  else globalThis.Deno = originalDeno;
  if (originalFactory === undefined) delete globalThis.noshashiTestCreateClient;
  else globalThis.noshashiTestCreateClient = originalFactory;
 }
});
