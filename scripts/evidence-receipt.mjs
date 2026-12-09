import { createHash } from "node:crypto";
import { ACCOUNT_ROOT_CORROBORATED_SCHEMA } from "./xrpl-account-root-evidence.mjs";
import { TRUSTLINE_CORROBORATED_SCHEMA } from "./xrpl-trustline-evidence.mjs";
import { canonicalEvidence, verifyEvidenceReceipt, signAttestation, verifyAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";
export { canonicalEvidence, createEvidenceReceipt, verifyEvidenceReceipt, attestEvidenceReceipt, verifyEvidenceAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";

const CONTROLS_SCHEMA = "noshashi.control-attestation.research.v0";
function controlEvidenceDigest(receipt, controls) {
  if (!verifyEvidenceReceipt(receipt)) throw new Error("INVALID_EVIDENCE_RECEIPT");
  const tx = receipt.evidence;
  const source = controls?.evidence;
  const asset = tx.paymentAsset;
  const expectedSources = tx.evidenceSources.map(name => name.trim().toLowerCase()).sort();
  const pinned = [source?.destination, source?.issuer, source?.trustLine].every(observation =>
    observation?.status === "CORROBORATED" &&
    observation.ledgerHash === tx.ledgerHash && observation.ledgerIndex === tx.ledgerIndex &&
    Array.isArray(observation.evidenceSources) && observation.evidenceSources.length === 2 &&
    observation.evidenceSources.every(name => typeof name === "string") &&
    observation.evidenceSources.map(name => name.trim().toLowerCase()).sort()
      .every((name, index) => name === expectedSources[index]));
  if (controls?.schema !== "noshashi.xrpl.payment-controls.research.v0" ||
      controls.status !== "CORROBORATED" || controls.authorizationGranted !== false ||
      controls.ledgerHash !== tx.ledgerHash || controls.ledgerIndex !== tx.ledgerIndex ||
      tx.network !== "xrpl-mainnet" || tx.resultCode !== "tesSUCCESS" ||
      tx.disposition !== "SUCCESS" || !tx.paymentDestination || !asset || !pinned ||
      source.destination.account !== tx.paymentDestination || source.issuer.account !== asset.issuer ||
      source.destination.schema !== ACCOUNT_ROOT_CORROBORATED_SCHEMA ||
      source.issuer.schema !== ACCOUNT_ROOT_CORROBORATED_SCHEMA ||
      source.trustLine.schema !== TRUSTLINE_CORROBORATED_SCHEMA ||
      source.trustLine.holder !== tx.paymentDestination || source.trustLine.issuer !== asset.issuer ||
      source.trustLine.currency !== asset.currency) throw new Error("UNBOUND_CONTROL_EVIDENCE");
  const flagPairs = [
    [controls.requireDestinationTag, source.destination.requireDestinationTag],
    [controls.issuerGlobalFreeze, source.issuer.globalFreeze],
    [controls.issuerRequireAuth, source.issuer.requireAuth],
    [controls.trustLineFrozen, source.trustLine.trustLineFrozen],
    [controls.trustLineAuthorized, source.trustLine.trustLineAuthorized],
    [controls.issuerDeepFrozen, source.trustLine.issuerDeepFrozen],
    [controls.holderDeepFrozen, source.trustLine.holderDeepFrozen],
  ];
  if (flagPairs.some(([summary, observation]) =>
      typeof summary !== "boolean" || summary !== observation) ||
      typeof controls.issuerAuthorizationConditionMet !== "boolean" ||
      controls.issuerAuthorizationConditionMet !==
        (!controls.issuerRequireAuth || controls.trustLineAuthorized)) {
    throw new Error("INCONSISTENT_CONTROL_EVIDENCE");
  }
  return createHash("sha256").update(canonicalEvidence({transactionDigest:receipt.evidenceDigest, controls})).digest("hex");
}

export function attestControlEvidence(receipt, controls, privateKey) {
  return signAttestation(CONTROLS_SCHEMA, controlEvidenceDigest(receipt, controls), privateKey);
}

export function verifyControlEvidenceAttestation(receipt, controls, attestation, trustedPublicKey) {
  try {
    return verifyAttestation(CONTROLS_SCHEMA, controlEvidenceDigest(receipt, controls), attestation, trustedPublicKey);
  } catch { return false; }
}
