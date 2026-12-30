/**
 * NOSHASHI read-only institutional case-review research composition.
 * Never treats customer-provided control snapshots as authenticated evidence.
 */
import { open } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { createHash } from "node:crypto";
import { canonicalEvidence, verifyAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";
import { hasDelivery } from "../supabase/functions/_shared/verified-case-payment.mjs";
import { corroborateAutopsy } from "./autopsy-gateway.mjs";
import { evaluateApprovalDrift } from "./approval-drift.mjs";
import { attestEvidenceReceipt, createEvidenceReceipt } from "./evidence-receipt.mjs";

import { normalizeIssuedCurrency } from "./xrpl-trustline-evidence.mjs";

function exactFields(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
}

export function matchesDelivery(expected, tx, approved, current) {
  if (!exactFields(expected, ["asset","value","destinationTag"]) ||
      tx.disposition !== "SUCCESS" || tx.paymentDestination !== approved.destination ||
      !hasDelivery(tx) ||
      tx.deliveredAmount?.value !== expected.value) return false;
  const {asset,value,destinationTag:tag} = expected;
  if (tag !== tx.paymentDestinationTag || (tag === null ?
      approved.destinationTagRequired !== false || current.destinationTagRequired !== false :
      !Number.isInteger(tag) || tag < 0 || tag > 0xffffffff)) return false;
  if (asset === null) return tx.paymentAsset === null;
  return exactFields(asset, ["issuer","currency"]) && tx.paymentAsset !== null &&
    asset.issuer === tx.paymentAsset.issuer &&
    normalizeIssuedCurrency(asset.currency) === tx.paymentAsset.currency;
}

function verifyRole(role, signer, digest) {
  return exactFields(signer, ["principalId","publicKey","attestation"]) &&
    typeof signer.principalId === "string" && /^[a-z0-9][a-z0-9_-]{0,127}$/.test(signer.principalId) &&
    verifyAttestation("noshashi.payment-instruction." + role + ".research.v1",
      digest, signer.attestation, signer.publicKey);
}

function activeWindow(validity) {
  const now = Date.now();
  return Number.isSafeInteger(now) && validity.issuedAt <= now && now < validity.expiresAt;
}

// Use a trusted autocommit pool. A transaction-bound client could roll back
// the reservation after we had already issued evidence.
async function claimShared(pool, validity) {
  const {tenant, nonce, issuedAt, expiresAt} = validity;
  const result = await pool.query(`
    INSERT INTO noshashi_review.instruction_claim (tenant, nonce)
    SELECT $1, $2
    WHERE statement_timestamp() >= to_timestamp($3::bigint / 1000.0)
      AND statement_timestamp() < to_timestamp($4::bigint / 1000.0)
    ON CONFLICT (tenant, nonce) DO NOTHING
    RETURNING tenant, nonce`, [tenant, nonce, issuedAt, expiresAt]);
  return result?.command === "INSERT" && result.rowCount === 1 &&
    Array.isArray(result.rows) && result.rows.length === 1 &&
    result.rows[0]?.tenant === tenant && result.rows[0]?.nonce === nonce;
}

async function claimOnce(validity, directory) {
  const id = createHash("sha256").update(validity.tenant + ":" + validity.nonce).digest("hex");
  // Reserve before lookup. Never release on failure or an ambiguous outcome.
  const marker = await open(join(directory, id + ".used"), "wx", 0o600);
  await marker.close();
}

export async function reviewInstitutionalCase(input, options = {}) {
  const { lookup = corroborateAutopsy, attestationKey } = options;
  const authenticate = Object.hasOwn(options, "instructionTrust");
  const base = {
    schema:"noshashi.case-review.research.v0", verdict:"HOLD",
    authorizationGranted:false, transaction:null, drift:null, receipt:null,
    reasonCodes:[], controlEvidenceAuthenticated:false, simulated:false,
  };
  // Snapshot before any asynchronous lookup, including reviews without instruction trust.
  // Signed requests still use the stricter canonical evidence encoding below.
  if (!authenticate) {
    try {
      input = structuredClone(input);
    } catch {
      return {...base,reasonCodes:["INVALID_CASE_INPUT"]};
    }
  }
  const compare = input != null && Object.hasOwn(input,"expectedPayment");
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      !exactFields(input, compare ? ["approved","current","expectedPayment","hash"] : ["approved","current","hash"]) ||
      typeof input.hash !== "string" || !/^[a-fA-F0-9]{64}$/.test(input.hash)) {
    return {...base,reasonCodes:["INVALID_CASE_INPUT"]};
  }
  let dual = false;
  let validity;
  let shared = false;
  if (authenticate) {
    const rejected = {...base,reasonCodes:["INSTRUCTION_ATTESTATION_UNVERIFIED"]};
    try {
      // Evaluate the same immutable-by-isolation data that the caller signed.
      input = JSON.parse(canonicalEvidence(input));
      const {hash, approved, expectedPayment} = input;
      const trust = options.instructionTrust;
      if (!compare || !expectedPayment) return rejected;
      const payload = {hash, approved, expectedPayment};
      shared = exactFields(trust, ["maker","checker","validity","tenant","pool"]);
      if (shared || exactFields(trust, ["maker","checker","validity","tenant","directory"])) {
        validity = JSON.parse(canonicalEvidence(trust.validity));
        if (!exactFields(validity, ["tenant","nonce","issuedAt","expiresAt"]) ||
            typeof validity.tenant !== "string" || !/^[a-z0-9_-]{1,64}$/.test(validity.tenant) ||
            validity.tenant !== trust.tenant || (!shared && !isAbsolute(trust.directory)) ||
            typeof validity.nonce !== "string" || !/^[0-9a-f]{32}$/.test(validity.nonce) ||
            !Number.isSafeInteger(validity.issuedAt) || !Number.isSafeInteger(validity.expiresAt) ||
            validity.expiresAt - validity.issuedAt > 300000 || !activeWindow(validity)) return rejected;
        payload.validity = validity;
        if (shared) payload.replayScope = "postgres-v1";
      }
      const digest = createHash("sha256").update(canonicalEvidence(payload)).digest("hex");
      if (validity || exactFields(trust, ["maker","checker"])) {
        const {maker,checker} = trust;
        if (!verifyRole("maker",maker,digest) || !verifyRole("checker",checker,digest) ||
            maker.principalId === checker.principalId ||
            maker.publicKey.equals(checker.publicKey)) return rejected;
        if (shared) {
          if (!await claimShared(trust.pool, validity) || !activeWindow(validity)) return rejected;
        } else if (validity) await claimOnce(validity, trust.directory);
        dual = true;
      } else if (!exactFields(trust, ["publicKey","attestation"]) ||
          !verifyAttestation("noshashi.payment-instruction.research.v0", digest,
            trust.attestation, trust.publicKey)) return rejected;
    } catch { return rejected; }
  }
  let transaction;
  try {
    transaction = await lookup(input.hash.toUpperCase());
  } catch {
    return {...base,reasonCodes:["TRANSACTION_LOOKUP_UNAVAILABLE"]};
  }
  if (!transaction || transaction.schema !== "noshashi.autopsy.v1" ||
      transaction.network !== "xrpl-mainnet" ||
      typeof transaction.resultCode !== "string" ||
      !/^(tesSUCCESS|tec[A-Za-z0-9_]+)$/.test(transaction.resultCode) ||
      transaction.disposition !== (transaction.resultCode === "tesSUCCESS" ? "SUCCESS" : "FAILED") ||
      transaction.hash !== input.hash.toUpperCase() ||
      transaction.status !== "VERIFIED_FACT" ||
      transaction.validated !== true || transaction.simulated !== false ||
      transaction.provenance !== "two-rpc-providers") {
    return {...base,transaction:transaction ?? null,reasonCodes:["TRANSACTION_EVIDENCE_UNVERIFIED"]};
  }
  const drift = evaluateApprovalDrift(input.approved,input.current);
  if (typeof input.approved?.transactionHash !== "string" ||
      typeof input.current?.transactionHash !== "string" ||
      input.approved.transactionHash.toUpperCase() !== transaction.hash ||
      input.current.transactionHash.toUpperCase() !== transaction.hash) {
    return {...base,transaction,drift,reasonCodes:["CASE_TRANSACTION_IDENTITY_MISMATCH"]};
  }
  if (typeof transaction.paymentDestination === "string" &&
      (input.approved.destination !== transaction.paymentDestination ||
       input.current.destination !== transaction.paymentDestination)) {
    return {...base,transaction,drift,reasonCodes:["CASE_PAYMENT_DESTINATION_MISMATCH"]};
  }
  // A host lookup may bypass the gateway. Validate before signing even
  // when the caller requested only a receipt, without a comparison.
  const {paymentDestination, paymentSource, paymentDestinationTag, deliveredAmount, paymentAsset} = transaction;
  const hasRecipient = paymentDestination != null;
  const hasAmount = deliveredAmount != null || paymentAsset != null;
  const successfulPayment = hasRecipient && transaction.disposition === "SUCCESS";
  if ((!hasRecipient && (paymentSource != null || paymentDestinationTag != null)) ||
      (hasRecipient && (typeof paymentDestination !== "string" ||
        !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(paymentDestination))) ||
      (successfulPayment ? !hasDelivery(transaction) : hasAmount)) {
    return {...base,transaction,drift,reasonCodes:["TRANSACTION_EVIDENCE_UNVERIFIED"]};
  }
  // The current observation must be pinned to the transaction's validated
  // ledger or a later ledger. No externally supplied snapshot is trusted as
  // authenticated by this prototype.
  if (!Number.isSafeInteger(input.current?.ledgerIndex) ||
      input.current.ledgerIndex < transaction.ledgerIndex ||
      (input.current.ledgerIndex === transaction.ledgerIndex &&
       (typeof input.current.ledgerHash !== "string" || input.current.ledgerHash.toUpperCase() !== transaction.ledgerHash))) {
    return {...base,transaction,drift,reasonCodes:["CASE_LEDGER_EVIDENCE_CONFLICT"]};
  }
  if (drift.reasonCodes.includes("EVIDENCE_SCHEMA_INVALID")) {
    return {...base,transaction,drift,reasonCodes:["EVIDENCE_SCHEMA_INVALID"]};
  }
  if (input.approved.ledgerIndex > transaction.ledgerIndex ||
      (input.approved.ledgerIndex === transaction.ledgerIndex &&
       input.approved.ledgerHash.toUpperCase() !== transaction.ledgerHash)) {
    return {...base,transaction,drift,reasonCodes:["CASE_LEDGER_EVIDENCE_CONFLICT"]};
  }
  if (compare && !matchesDelivery(input.expectedPayment, transaction, input.approved, input.current)) {
    return {...base,transaction,drift,reasonCodes:["PAYMENT_INSTRUCTION_UNVERIFIED"]};
  }
  if (validity && !activeWindow(validity))
    return {...base,reasonCodes:["INSTRUCTION_ATTESTATION_UNVERIFIED"]};
  let receipt;
  try {
    receipt = createEvidenceReceipt(transaction);
  } catch {
    return {...base,transaction,drift,reasonCodes:["RECEIPT_EVIDENCE_INSUFFICIENT"]};
  }
  let evidenceAttestation;
  if (attestationKey !== undefined) {
    try {
      evidenceAttestation = attestEvidenceReceipt(receipt, attestationKey);
    } catch {
      return {...base,transaction,drift,reasonCodes:["EVIDENCE_ATTESTATION_UNAVAILABLE"]};
    }
  }
  const reasonCodes = [...drift.reasonCodes];
  if (transaction.disposition !== "SUCCESS") reasonCodes.push("TRANSACTION_NOT_SUCCESSFUL");
  // The output never grants a GO; external policy snapshots are not verified
  // and approval drift does not establish institutional signing authority.
  if (drift.verdict === "UNCHANGED" && transaction.disposition === "SUCCESS")
    reasonCodes.push("CONTROL_SNAPSHOTS_NOT_AUTHENTICATED");
  return {...base,transaction,drift,receipt,reasonCodes,
    ...(shared ? {sharedClaimVerified:true} : {}),
    ...(validity ? {singleUseVerified:true} : {}),
    ...(dual ? {dualInstructionVerified:true} : {}),
    ...(authenticate ? {instructionAuthenticated:true} : {}),
    ...(compare ? {paymentComparison:"MATCH"} : {}),...(evidenceAttestation ? {evidenceAttestation} : {})};
}
