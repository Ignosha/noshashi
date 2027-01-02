import { isDeepStrictEqual } from "node:util";
import { controlEvidencePayload } from "../supabase/functions/_shared/control-evidence-contract.mjs";
import { attestControlEvidence, verifyEvidenceReceipt } from "./evidence-receipt.mjs";
import { normalizeIssuedCurrency } from "./xrpl-trustline-evidence.mjs";
import { reviewInstitutionalCase } from "./institutional-case-review.mjs";
import { lookupPinnedPaymentControls } from "./xrpl-payment-controls.mjs";
/**
 * Composes verified transaction report with pinned read-only control evidence.
 * Does not authenticate customer approval snapshots, trustlines, or sign funds.
 */
export async function reviewCaseWithLedgerControls(input,options={}){
  const {
    review=reviewInstitutionalCase,controls=lookupPinnedPaymentControls,attestationKey
  } = options;
  const authenticate = Object.hasOwn(options,"instructionTrust");
  const dual = authenticate && options.instructionTrust != null &&
    ["maker","checker"].some(role => Object.hasOwn(options.instructionTrust,role));
  const shared = authenticate && Object.hasOwn(options.instructionTrust ?? {},"pool");
  const singleUse = dual && Object.hasOwn(options.instructionTrust,"validity");
  const base={schema:"noshashi.case-ledger-controls.research.v0",
    verdict:"HOLD",authorizationGranted:false,controls:null,caseReview:null,
    reasonCodes:[],controlEvidenceAuthenticated:false};
  let caseReview;
  try{
    // Keep the original binding separate from both caller and reviewer.
    input=structuredClone(input);
    const submitted=structuredClone({hash:input?.hash,approved:input?.approved,current:input?.current,
      ...(input && Object.hasOwn(input,"expectedPayment") ? {expectedPayment:input.expectedPayment} : {})});
    caseReview=structuredClone(await review(submitted, {attestationKey,
      ...(authenticate ? {instructionTrust:options.instructionTrust} : {})}));
  }catch{
    return {...base,reasonCodes:["CASE_REVIEW_UNAVAILABLE"]};
  }
  if(caseReview?.reasonCodes?.includes("INSTRUCTION_ATTESTATION_UNVERIFIED"))
    return {...base,caseReview,reasonCodes:["INSTRUCTION_ATTESTATION_UNVERIFIED"]};
  if(!caseReview||caseReview.transaction?.status!=="VERIFIED_FACT"||
     caseReview.transaction.validated!==true||
     caseReview.transaction.simulated!==false||
     caseReview.transaction.provenance!=="two-rpc-providers"||
     typeof caseReview.transaction.ledgerHash!=="string"||
     !/^[A-F0-9]{64}$/i.test(caseReview.transaction.ledgerHash??"")||
     !Number.isSafeInteger(caseReview.transaction.ledgerIndex)||
     caseReview.transaction.ledgerIndex<=0)
    return {...base,caseReview,reasonCodes:["TRANSACTION_EVIDENCE_UNVERIFIED"]};
  // Preserve upstream identity, snapshot, and receipt failures before fetching
  // additional controls. A verified transaction alone does not validate a case.
  const blockingCaseCodes=new Set([
    "TRANSACTION_EVIDENCE_UNVERIFIED","TRANSACTION_NOT_SUCCESSFUL","PAYMENT_INSTRUCTION_UNVERIFIED",
    "CASE_TRANSACTION_IDENTITY_MISMATCH","CASE_PAYMENT_DESTINATION_MISMATCH",
    "CASE_LEDGER_EVIDENCE_CONFLICT","EVIDENCE_SCHEMA_INVALID",
    "RECEIPT_EVIDENCE_INSUFFICIENT","EVIDENCE_ATTESTATION_UNAVAILABLE",
  ]);
  const caseFailures=Array.isArray(caseReview.reasonCodes)?
    caseReview.reasonCodes.filter(code=>blockingCaseCodes.has(code)):[];
  if(caseFailures.length)
    return {...base,caseReview,reasonCodes:[...new Set(caseFailures)]};
  if (authenticate && ((shared &&
      caseReview.sharedClaimVerified !== true) || (singleUse && caseReview.singleUseVerified !== true) ||
      (dual && caseReview.dualInstructionVerified !== true) ||
      caseReview.instructionAuthenticated !== true ||
      caseReview.paymentComparison !== "MATCH"))
    return {...base,reasonCodes:["INSTRUCTION_ATTESTATION_UNVERIFIED"]};
  const destination=input?.current?.destination;
  const issuer=input?.issuer;
  const currency=input?.currency;
  // Issuer must be explicit; never infer the issuer from a Payment's sender.
  if(typeof issuer!=="string"||typeof destination!=="string")
    return {...base,caseReview,reasonCodes:["ISSUER_OR_DESTINATION_MISSING"]};
  const verifiedDestination=caseReview.transaction.paymentDestination;
  if(typeof verifiedDestination==="string"&&verifiedDestination!==destination)
    return {...base,caseReview,reasonCodes:["PAYMENT_DESTINATION_MISMATCH"]};
  const asset=caseReview.transaction.paymentAsset;
  if(asset&&(asset.issuer!==issuer||!normalizeIssuedCurrency(asset.currency)||normalizeIssuedCurrency(asset.currency)!==normalizeIssuedCurrency(currency)))
    return {...base,caseReview,reasonCodes:["PAYMENT_ASSET_MISMATCH"]};
  let controlEvidence;
  try{controlEvidence=structuredClone(await controls({issuer,destination,
    ledgerHash:caseReview.transaction.ledgerHash,currency}));}
  catch{return {...base,caseReview,reasonCodes:["CONTROL_LOOKUP_UNAVAILABLE"]};}
  if(!["PARTIAL_CORROBORATED","CORROBORATED"].includes(controlEvidence?.status)||
     controlEvidence.ledgerHash!==caseReview.transaction.ledgerHash||
     typeof controlEvidence.requireDestinationTag!=="boolean"||
     typeof controlEvidence.issuerGlobalFreeze!=="boolean")
    return {...base,caseReview,controls:controlEvidence??null,
      reasonCodes:["CONTROL_EVIDENCE_UNAVAILABLE"]};
  if(controlEvidence.ledgerIndex!==caseReview.transaction.ledgerIndex)
    return {...base,caseReview,controls:controlEvidence,reasonCodes:["CONTROL_LEDGER_INDEX_CONFLICT"]};
  // A transaction-bound review needs the same evidence with or without a signing key.
  // Archive verification permits older records without diagnostics. Fresh reviews do not.
  if(controlEvidence.status==="CORROBORATED"&&asset&&verifiedDestination===destination){
    const unavailable={...base,caseReview,reasonCodes:["CONTROL_EVIDENCE_UNAVAILABLE"]};
    try {
      const {receipt,transaction}=caseReview;
      if(!verifyEvidenceReceipt(receipt)||!isDeepStrictEqual(receipt.evidence,transaction)||
         typeof input.hash!=="string"||transaction.hash!==input.hash.toUpperCase()||
         !["destination","issuer","trustLine"].every(name=>
           Array.isArray(controlEvidence.evidence?.[name]?.providerDiagnostics)))
        return unavailable;
      controlEvidencePayload(receipt,controlEvidence);
    } catch {
      return unavailable;
    }
  }
  // Complete evidence must include an explicit, internally consistent
  // authorization decision. Missing flags must never look like cleared controls.
  if(controlEvidence.status==="CORROBORATED"&&(
     typeof controlEvidence.destinationDepositAuth!=="boolean"||
     typeof controlEvidence.issuerAllowClawback!=="boolean"||
     typeof controlEvidence.issuerRequireAuth!=="boolean"||
     typeof controlEvidence.trustLineFrozen!=="boolean"||
     typeof controlEvidence.trustLineAuthorized!=="boolean"||
     typeof controlEvidence.issuerDeepFrozen!=="boolean"||
     typeof controlEvidence.holderDeepFrozen!=="boolean"||
     typeof controlEvidence.issuerAuthorizationConditionMet!=="boolean"||
     controlEvidence.issuerAuthorizationConditionMet!==
       (!controlEvidence.issuerRequireAuth||controlEvidence.trustLineAuthorized)))
    return {...base,caseReview,controls:controlEvidence,
      reasonCodes:["CONTROL_EVIDENCE_UNAVAILABLE"]};
  const claims=input?.current??{};
  // Only matching corroborated destination and delivered asset establish contextual binding.
  // Explicit caller-supplied controls are contextual research, not transaction-bound proof.
  const codes=["APPROVAL_SNAPSHOT_UNAUTHENTICATED"];
  if(!asset||verifiedDestination!==destination)codes.push("CONTROL_TRANSACTION_BINDING_UNVERIFIED");
  if(verifiedDestination!==destination)codes.push("PAYMENT_DESTINATION_UNVERIFIED");
  // Account settings may be missing even when the pinned line was observed.
  if(controlEvidence.status!=="CORROBORATED"){
    if(controlEvidence.evidence?.trustLine?.status!=="CORROBORATED" ||
       typeof controlEvidence.trustLineFrozen!=="boolean" ||
       typeof controlEvidence.trustLineAuthorized!=="boolean")
      codes.push("TRUST_LINE_EVIDENCE_UNAVAILABLE");
    if(typeof controlEvidence.issuerRequireAuth!=="boolean")codes.push("ISSUER_REQUIRE_AUTH_UNKNOWN");
  }
  if(claims.destinationTagRequired!==controlEvidence.requireDestinationTag)
    codes.push("CLAIMED_DESTINATION_TAG_CONFLICT");
  if(claims.issuerGlobalFreeze!==controlEvidence.issuerGlobalFreeze)
    codes.push("CLAIMED_ISSUER_FREEZE_CONFLICT");
  if(controlEvidence.issuerGlobalFreeze===true)
    codes.push("ISSUER_GLOBAL_FREEZE_ACTIVE");
  // Flags describe the settings at the payment ledger. They do not show whether
  // the sender was preauthorized or whether a clawback has happened.
  if(controlEvidence.destinationDepositAuth!==false)
    codes.push(controlEvidence.destinationDepositAuth===true?
      "DESTINATION_DEPOSIT_AUTH_ENABLED":"DESTINATION_DEPOSIT_AUTH_UNKNOWN");
  if(controlEvidence.issuerAllowClawback!==false)
    codes.push(controlEvidence.issuerAllowClawback===true?
      "ISSUER_CLAWBACK_ENABLED":"ISSUER_CLAWBACK_UNKNOWN");
  if(controlEvidence.issuerDeepFrozen===true)codes.push("ISSUER_TRUST_LINE_DEEP_FROZEN");
  if(controlEvidence.holderDeepFrozen===true)codes.push("HOLDER_TRUST_LINE_DEEP_FROZEN");
  if(controlEvidence.issuerAuthorizationConditionMet===false)
    codes.push("ISSUER_TRUST_LINE_AUTHORIZATION_REQUIRED");
  if(controlEvidence.trustLineFrozen===true)
    codes.push("ISSUER_TRUST_LINE_FROZEN");
  if(controlEvidence.status==="CORROBORATED"){
    if(claims.trustLineFrozen!==controlEvidence.trustLineFrozen)
      codes.push("CLAIMED_TRUST_LINE_FREEZE_CONFLICT");
    if(claims.trustLineAuthorized!==controlEvidence.trustLineAuthorized)
      codes.push("CLAIMED_TRUST_LINE_AUTH_CONFLICT");
  }
  if(attestationKey!==undefined&&controlEvidence.status==="CORROBORATED"&&asset&&verifiedDestination===destination){
    try {
      const controlAttestation=attestControlEvidence(caseReview.receipt,controlEvidence,attestationKey);
      return {...base,caseReview,controls:controlEvidence,reasonCodes:codes,controlAttestation};
    } catch {
      codes.push("CONTROL_ATTESTATION_UNAVAILABLE");
    }
  }
  return {...base,caseReview,controls:controlEvidence,reasonCodes:codes};
}
