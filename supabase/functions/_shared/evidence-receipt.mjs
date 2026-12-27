/**
 * NOSHASHI Evidence Receipt research format.
 * SHA-256 detects changes to a locally constructed report, but DOES NOT
 * authenticate the author or prove the underlying ledger observation.
 */
import { createHash, createPublicKey, KeyObject, sign, timingSafeEqual, verify } from "node:crypto";
import { Buffer } from "node:buffer";
import { assertReceiptEligibility, canonicalEvidence } from "./control-evidence-contract.mjs";
export { canonicalEvidence } from "./control-evidence-contract.mjs";

export function createEvidenceReceipt(report) {
  assertReceiptEligibility(report);
  const evidence = JSON.parse(canonicalEvidence(report));
  const digest = createHash("sha256").update(canonicalEvidence(evidence)).digest("hex");
  return {
    schema:"noshashi.evidence-receipt.research.v0",
    evidence, digestAlgorithm:"sha256", evidenceDigest:digest,
    signed:false, independentlyAuthenticated:false,
    disclaimer:"Digest checks local integrity only; no signer authentication or ledger consensus proof.",
  };
}
export function verifyEvidenceReceipt(receipt) {
  try {
    if (!receipt || receipt.schema !== "noshashi.evidence-receipt.research.v0" ||
        receipt.digestAlgorithm !== "sha256" || receipt.signed !== false ||
        receipt.independentlyAuthenticated !== false ||
        typeof receipt.evidenceDigest !== "string" || !/^[0-9a-f]{64}$/.test(receipt.evidenceDigest)) return false;
    // Reapply the same evidence eligibility checks used during creation.
    const validated = createEvidenceReceipt(receipt.evidence);
    // Only the evidence is digested. Reject unauthenticated envelope extensions.
    const fields = Object.keys(validated);
    if (Array.isArray(receipt) || Object.keys(receipt).length !== fields.length ||
        !fields.every(field => Object.hasOwn(receipt, field)) ||
        receipt.disclaimer !== validated.disclaimer) return false;
    const digest = Buffer.from(validated.evidenceDigest,"hex");
    return timingSafeEqual(digest,Buffer.from(receipt.evidenceDigest,"hex"));
  } catch { return false; }
}

// Verifiers supply the expected public key from their own trust configuration.
const ATTESTATION_SCHEMA = "noshashi.evidence-attestation.research.v0";


function attestationKeyId(publicKey) {
  if (!(publicKey instanceof KeyObject) || publicKey.type !== "public" ||
      publicKey.asymmetricKeyType !== "ed25519") throw new Error("INVALID_ATTESTATION_PUBLIC_KEY");
  return createHash("sha256").update(publicKey.export({type:"spki", format:"der"})).digest("hex");
}

function attestationBytes(schema, keyId, evidenceDigest) {
  return Buffer.from(canonicalEvidence({
    schema, algorithm:"Ed25519", keyId, evidenceDigest,
  }));
}

export function signAttestation(schema, evidenceDigest, privateKey) {
  if (!(privateKey instanceof KeyObject) || privateKey.type !== "private" ||
      privateKey.asymmetricKeyType !== "ed25519") throw new Error("INVALID_ATTESTATION_PRIVATE_KEY");
  const keyId = attestationKeyId(createPublicKey(privateKey));
  const signature = sign(null, attestationBytes(schema, keyId, evidenceDigest), privateKey).toString("base64url");
  return {schema, algorithm:"Ed25519", keyId, signature};
}

export function verifyAttestation(schema, evidenceDigest, attestation, trustedPublicKey) {
  try {
    if (!attestation || Object.keys(attestation).sort().join(",") !== "algorithm,keyId,schema,signature" ||
        attestation.schema !== schema || attestation.algorithm !== "Ed25519" ||
        typeof attestation.signature !== "string" || !/^[A-Za-z0-9_-]{86}$/.test(attestation.signature)) return false;
    const keyId = attestationKeyId(trustedPublicKey);
    if (attestation.keyId !== keyId) return false;
    const signature = Buffer.from(attestation.signature, "base64url");
    return signature.toString("base64url") === attestation.signature &&
      verify(null, attestationBytes(schema, keyId, evidenceDigest), trustedPublicKey, signature);
  } catch { return false; }
}

export function attestEvidenceReceipt(receipt, privateKey) {
  if (!verifyEvidenceReceipt(receipt)) throw new Error("INVALID_EVIDENCE_RECEIPT");
  return signAttestation(ATTESTATION_SCHEMA, receipt.evidenceDigest, privateKey);
}

export function verifyEvidenceAttestation(receipt, attestation, trustedPublicKey) {
  return verifyEvidenceReceipt(receipt) &&
    verifyAttestation(ATTESTATION_SCHEMA, receipt.evidenceDigest, attestation, trustedPublicKey);
}
