import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync} from "node:crypto";
import {canonicalEvidence,signAttestation,createEvidenceReceipt,attestEvidenceReceipt} from "../supabase/functions/_shared/evidence-receipt.mjs";
import {verifyCasePaymentBatch,verifyCasePaymentArchive} from "./verify-case-payment-archive.mjs";

const delivery = {paymentAsset:null, paymentDestinationTag:null, deliveredAmount:{unit:"drops",value:"42"}};
const report = {
  schema:"noshashi.autopsy.v1", network:"xrpl-mainnet",
  hash:"A".repeat(64), status:"VERIFIED_FACT", validated:true,
  ledgerIndex:12345, ledgerHash:"B".repeat(64), resultCode:"tesSUCCESS",
  disposition:"SUCCESS", reasonCodes:[], evidenceSources:["InFTF","Honeycluster"],
  provenance:"two-rpc-providers",simulated:false,
};


const signer=generateKeyPairSync("ed25519"), reviewer=generateKeyPairSync("ed25519");
const pem=k=>k.publicKey.export({format:"pem",type:"spki"});
const keys=[pem(signer),pem(reviewer)];
function record(id,hash,organizationId="33333333-3333-4333-8333-333333333333"){
  const caseId="case-"+id, policyReceiptDigest="D".repeat(64);
  const source="r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59", destination="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
  const receipt=createEvidenceReceipt({...report,...delivery,hash,paymentSource:source,paymentDestination:destination});
  const attestation=attestEvidenceReceipt(receipt,signer.privateKey);
  const payload={source,caseId,organizationId,policyReceiptDigest,network:report.network,
    transactionHash:hash,destination,asset:null,value:"42",destinationTag:null};
  const instructionDigest=createHash("sha256").update(canonicalEvidence(payload)).digest("hex");
  const instructionAttestation=signAttestation("noshashi.case-payment-instruction.research.v2",instructionDigest,reviewer.privateKey);
  return {exception:{id,case_id:caseId,organization_id:organizationId,receipt_digest:policyReceiptDigest,
    subject:destination,evidence:{xrplPayment:{transactionHash:hash,receipt,attestation,instructionAttestation}}},
    audit:{action:"exception.xrpl_verified",entity_type:"policy_exception",entity_id:id,organization_id:organizationId,
      new_state:{policyReceiptDigest,transactionHash:hash,evidenceDigest:receipt.evidenceDigest,keyId:attestation.keyId,
        source,caseId,instructionDigest,instructionKeyId:instructionAttestation.keyId}}};
}
const first=record("one",report.hash), second=record("two","C".repeat(64));
const check=rows=>verifyCasePaymentBatch(rows,...keys);
test("distinct records return an aggregate only and never authorize",()=>{
  assert.deepEqual(check([first,second]),{status:"DISTINCT_VERIFIED_RECORDS_IN_EXPORT",count:2,authorizationGranted:false});
});
test("independently signed cases cannot reuse a payment in one export",()=>{
  const other=record("two",report.hash);
  assert.equal(verifyCasePaymentArchive(other,...keys).status,"SIGNATURES_AND_REFERENCES_MATCH");
  assert.equal(check([first,other]).status,"UNKNOWN");
});
test("reject malformed, mixed tenant, repeated exception and tampered exports",()=>{
  const altered=structuredClone(second);
  altered.audit.new_state.source="changed";
  const foreign=record("two","C".repeat(64),"44444444-4444-4444-8444-444444444444");
  for (const rows of [null,[],Array(1001),[first,null],[first,foreign],[first,altered],[first,record("one","C".repeat(64))]]) {
    assert.deepEqual(check(rows),{status:"UNKNOWN",authorizationGranted:false});
  }
});
