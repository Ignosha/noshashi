import { createHash, createPublicKey } from "node:crypto";
import { canonicalEvidence, verifyAttestation, verifyEvidenceAttestation } from "./evidence-receipt.mjs";

// Keep in sync with the standalone pilot verifier.
// XRPL issued amounts have a 16-digit mantissa and exponent -96 through 80.
function validIssuedValue(value) {
  if (typeof value !== "string" || value.length > 180 || value === "0" ||
      !/^(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/.test(value)) return false;
  const [whole, fraction = ""] = value.split(".");
  const digits = (whole + fraction).replace(/^0+/, "");
  const wireExponent = digits.length - fraction.length - 16;
  return wireExponent >= -96 && wireExponent <= 80 && digits.replace(/0+$/, "").length <= 16;
}

export function hasDelivery(tx) {
  const {paymentDestinationTag:tag, paymentAsset:asset, deliveredAmount:amount} = tx;
  if (tag !== null && (!Number.isInteger(tag) || tag < 0 || tag > 0xffffffff)) return false;
  if (!amount || Array.isArray(amount) || Object.keys(amount).length !== 2 ||
      !Object.hasOwn(amount,"unit") || !Object.hasOwn(amount,"value")) return false;
  if (typeof amount?.value !== "string" || amount.value.length > 180) return false;
  if (asset === null) return amount.unit === "drops" && /^(?:[1-9]\d{0,16}|100000000000000000)$/.test(amount.value);
  return asset && !Array.isArray(asset) && Object.keys(asset).length === 2 &&
    Object.hasOwn(asset,"issuer") && Object.hasOwn(asset,"currency") &&
    amount.unit === "issued" && validIssuedValue(amount.value) &&
    typeof asset?.issuer === "string" && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(asset.issuer) &&
    typeof asset.currency === "string" && asset.currency !== "XRP" &&
    /^(?:[A-Za-z0-9]{3}|(?!00)[A-F0-9]{40})$/.test(asset.currency);
}

// Mirror the gateway's finalized result contract in the standalone verifier too.
export function consistentFinalResult({resultCode, disposition, reasonCodes}) {
  if (!Array.isArray(reasonCodes)) return false;
  if (resultCode === "tesSUCCESS") return disposition === "SUCCESS" && reasonCodes.length === 0;
  return typeof resultCode === "string" && /^tec[A-Za-z0-9_]+$/.test(resultCode) &&
    disposition === "FAILED" && reasonCodes.length === 1 && reasonCodes[0] === resultCode;
}

// Only the server supplies the PEM. The requester nominates the transaction
// and the independent reviewer decides whether it belongs with this verdict.
export function verifiedCasePayment(attachment, subject, publicKeyPem) {
  try {
    const { transactionHash, receipt, attestation } = attachment;
    const tx = receipt.evidence;
    if (typeof subject !== "string" || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(subject) ||
        !hasDelivery(tx) || tx.paymentDestination !== subject || tx.hash !== transactionHash ||
        tx.network !== "xrpl-mainnet" || tx.resultCode !== "tesSUCCESS" || !consistentFinalResult(tx) ||
        !publicKeyPem?.startsWith("-----BEGIN PUBLIC KEY-----") ||
        !verifyEvidenceAttestation(receipt, attestation, createPublicKey(publicKeyPem))) return null;
    return { transactionHash, evidenceDigest: receipt.evidenceDigest, keyId: attestation.keyId };
  } catch {
    return null;
  }
}

// Reconstruct the signed instruction from the verified delivery and stored
// policy context. Never trust a caller-provided comparison or signer.
export function reconcileCasePayment(row, evidencePem, instructionPem) {
  try {
    const {organization_id:organizationId, receipt_digest:policyReceiptDigest, subject} = row;
    if (typeof organizationId !== "string" ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(organizationId) ||
        typeof policyReceiptDigest !== "string" || !/^[A-F0-9]{64}$/.test(policyReceiptDigest) ||
        !instructionPem?.startsWith("-----BEGIN PUBLIC KEY-----")) return null;
    const attachment = row.evidence.xrplPayment;
    const verified = verifiedCasePayment(attachment, subject, evidencePem);
    if (!verified) return null;
    const key = createPublicKey(instructionPem);
    if (key.equals(createPublicKey(evidencePem))) return null;
    const tx = attachment.receipt.evidence;
    const caseId = row.case_id;
    const source = tx.paymentSource;
    if (typeof caseId !== "string" || !caseId.trim() || caseId !== caseId.trim() ||
        typeof source !== "string" || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(source)) return null;
    const payload = {source, caseId, organizationId, policyReceiptDigest, network:tx.network,
      transactionHash:tx.hash, destination:subject, destinationTag:tx.paymentDestinationTag,
      asset:tx.paymentAsset, value:tx.deliveredAmount.value};
    const digest = createHash("sha256").update(canonicalEvidence(payload)).digest("hex");
    return verifyAttestation("noshashi.case-payment-instruction.research.v2",
      digest, attachment.instructionAttestation, key) ?
      {...verified,source,caseId,instructionDigest:digest,instructionKeyId:attachment.instructionAttestation.keyId} : null;
  } catch {
    return null;
  }
}
