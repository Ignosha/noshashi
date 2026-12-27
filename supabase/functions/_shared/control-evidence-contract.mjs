export const ACCOUNT_ROOT_CORROBORATED_SCHEMA = "noshashi.xrpl.account-root.corroborated.v0";
export const TRUSTLINE_CORROBORATED_SCHEMA = "noshashi.xrpl.trustline.corroborated.v1";

const HEX64 = /^[0-9A-F]{64}$/;
const MAX = 16_384;
function stable(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("UNSAFE_NUMBER");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "["+Array.from(value, stable).join(",")+"]";
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return "{"+Object.keys(value).sort().map(k => JSON.stringify(k)+":"+stable(value[k])).join(",")+"}";
  }
  throw new Error("UNSUPPORTED_EVIDENCE_VALUE");
}
export function canonicalEvidence(value) {
  const encoded = stable(value);
  if (new TextEncoder().encode(encoded).length > MAX) throw new Error("EVIDENCE_TOO_LARGE");
  return encoded;
}
export function assertReceiptEligibility(report) {
  if (!report || report.schema !== "noshashi.autopsy.v1" ||
      report.status !== "VERIFIED_FACT" || report.validated !== true ||
      report.simulated !== false || typeof report.hash !== "string" ||
      !HEX64.test(report.hash) || typeof report.ledgerHash !== "string" ||
      !HEX64.test(report.ledgerHash) || !Number.isSafeInteger(report.ledgerIndex) ||
      report.ledgerIndex <= 0 || report.provenance !== "two-rpc-providers" ||
      !Array.isArray(report.evidenceSources) || report.evidenceSources.length !== 2 ||
      report.evidenceSources.some(s=>typeof s !== "string" || !s.trim()) ||
      new Set(report.evidenceSources.map(s=>s.trim().toLowerCase())).size !== 2) {
    throw new Error("INSUFFICIENT_VERIFIED_EVIDENCE");
  }
}

export const CONTROLS_SCHEMA = "noshashi.control-attestation.research.v0";
export function controlEvidencePayload(receipt, controls) {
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
  // Archives signed before these settings were recorded have neither side.
  for (const [summary, observation, name, field] of [
    [controls, source.destination, "destinationDepositAuth", "depositAuth"],
    [controls, source.issuer, "issuerAllowClawback", "allowClawback"],
  ]) if (Object.hasOwn(summary, name) || Object.hasOwn(observation, field))
    flagPairs.push([summary[name], observation[field]]);
  if (flagPairs.some(([summary, observation]) =>
      typeof summary !== "boolean" || summary !== observation) ||
      typeof controls.issuerAuthorizationConditionMet !== "boolean" ||
      controls.issuerAuthorizationConditionMet !==
        (!controls.issuerRequireAuth || controls.trustLineAuthorized)) {
    throw new Error("INCONSISTENT_CONTROL_EVIDENCE");
  }
  return {transactionDigest:receipt.evidenceDigest, controls};
}
