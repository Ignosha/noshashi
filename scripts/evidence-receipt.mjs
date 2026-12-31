import { createHash } from "node:crypto";
import { CONTROLS_SCHEMA, controlEvidencePayload } from "../supabase/functions/_shared/control-evidence-contract.mjs";
import { canonicalEvidence, verifyEvidenceReceipt, signAttestation, verifyAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";
export { canonicalEvidence, createEvidenceReceipt, verifyEvidenceReceipt, attestEvidenceReceipt, verifyEvidenceAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";

function observedByBoth(rows, providers) {
  if (!Array.isArray(rows) || rows.length !== 2) return false;
  const names = new Set();
  for (const row of rows) {
    if (row?.status !== "OBSERVED" || !Array.isArray(row.reasonCodes) || row.reasonCodes.length !== 0 ||
        typeof row.provider !== "string") return false;
    names.add(row.provider);
  }
  return names.size === 2 && providers.every(name => names.has(name));
}

function controlEvidenceDigest(receipt, controls) {
  if (!verifyEvidenceReceipt(receipt)) throw new Error("INVALID_EVIDENCE_RECEIPT");
  const payload = controlEvidencePayload(receipt, controls);
  const observations = [controls.evidence.destination, controls.evidence.issuer, controls.evidence.trustLine];
  // Older control attestations omit diagnostics on all three observations.
  const detailed = observations.some(row => row && Object.hasOwn(row, "providerDiagnostics"));
  const clean = row =>
    (!Object.hasOwn(row, "reasonCodes") || (Array.isArray(row.reasonCodes) && row.reasonCodes.length === 0)) &&
    (!Object.hasOwn(row, "sourceCount") || row.sourceCount === 2) &&
    (!Object.hasOwn(row, "independentlyAuthenticated") || row.independentlyAuthenticated === false);
  if (!clean(controls) || observations.some(row => !clean(row) ||
      (detailed && !observedByBoth(row.providerDiagnostics, receipt.evidence.evidenceSources))))
    throw new Error("UNBOUND_CONTROL_EVIDENCE");
  return createHash("sha256").update(canonicalEvidence(payload)).digest("hex");
}

export function attestControlEvidence(receipt, controls, privateKey) {
  return signAttestation(CONTROLS_SCHEMA, controlEvidenceDigest(receipt, controls), privateKey);
}

export function verifyControlEvidenceAttestation(receipt, controls, attestation, trustedPublicKey) {
  try {
    return verifyAttestation(CONTROLS_SCHEMA, controlEvidenceDigest(receipt, controls), attestation, trustedPublicKey);
  } catch { return false; }
}
