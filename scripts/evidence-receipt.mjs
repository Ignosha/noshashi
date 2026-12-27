import { createHash } from "node:crypto";
import { CONTROLS_SCHEMA, controlEvidencePayload } from "../supabase/functions/_shared/control-evidence-contract.mjs";
import { canonicalEvidence, verifyEvidenceReceipt, signAttestation, verifyAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";
export { canonicalEvidence, createEvidenceReceipt, verifyEvidenceReceipt, attestEvidenceReceipt, verifyEvidenceAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";

function controlEvidenceDigest(receipt, controls) {
  if (!verifyEvidenceReceipt(receipt)) throw new Error("INVALID_EVIDENCE_RECEIPT");
  return createHash("sha256").update(canonicalEvidence(controlEvidencePayload(receipt, controls))).digest("hex");
}

export function attestControlEvidence(receipt, controls, privateKey) {
  return signAttestation(CONTROLS_SCHEMA, controlEvidenceDigest(receipt, controls), privateKey);
}

export function verifyControlEvidenceAttestation(receipt, controls, attestation, trustedPublicKey) {
  try {
    return verifyAttestation(CONTROLS_SCHEMA, controlEvidenceDigest(receipt, controls), attestation, trustedPublicKey);
  } catch { return false; }
}
