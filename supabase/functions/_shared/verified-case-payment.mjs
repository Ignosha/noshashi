import { createPublicKey } from "node:crypto";
import { verifyEvidenceAttestation } from "./evidence-receipt.mjs";

// Only the server supplies the PEM. The requester nominates the transaction
// and the independent reviewer decides whether it belongs with this verdict.
export function verifiedCasePayment(attachment, subject, publicKeyPem) {
  try {
    const { transactionHash, receipt, attestation } = attachment;
    const tx = receipt.evidence;
    if (typeof subject !== "string" || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(subject) ||
        tx.paymentDestination !== subject || tx.hash !== transactionHash ||
        tx.network !== "xrpl-mainnet" || tx.disposition !== "SUCCESS" || tx.resultCode !== "tesSUCCESS" ||
        !publicKeyPem?.startsWith("-----BEGIN PUBLIC KEY-----") ||
        !verifyEvidenceAttestation(receipt, attestation, createPublicKey(publicKeyPem))) return null;
    return { transactionHash, evidenceDigest: receipt.evidenceDigest, keyId: attestation.keyId };
  } catch {
    return null;
  }
}
