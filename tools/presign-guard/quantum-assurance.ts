import { X509Certificate } from "node:crypto";
import { canonical, sha256 } from "./guard.ts";
import { verifyTrustedHybridEvidence, type HybridEvidenceProof, type TrustedHybridPair } from "./hybrid-passport.ts";

const SCHEMA = "noshashi.quantum-assurance.assessment/1";
const POLICY = "noshashi.quantum-assurance.inventory/1";
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const PUBLIC_CERT = /^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END CERTIFICATE-----\s*$/;
const purposes = ["signature", "key-establishment", "transport", "other"] as const;
type Purpose = typeof purposes[number];
type Finding = { code: string; priority: 1 | 2 | 3; remediation: string };

function fields(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(field => !allowed.includes(field))) throw new Error("Invalid inventory object");
  return value as Record<string, unknown>;
}

function opaqueId(value: unknown): string {
  if (typeof value !== "string" || !ID.test(value)) throw new Error("Invalid inventory identifier");
  return value;
}

function certificateObservation(value: unknown, asOf: Date) {
  if (value === undefined) return null;
  if (typeof value !== "string" || value.length > 24_000 || !PUBLIC_CERT.test(value)) {
    throw new Error("Supply one PEM public certificate");
  }
  const certificate = new X509Certificate(value);
  const key = certificate.publicKey;
  const notBefore = certificate.validFromDate.toISOString(), notAfter = certificate.validToDate.toISOString();
  return {
    provenance: "parsed_customer_supplied_certificate" as const,
    fingerprintSha256: certificate.fingerprint256.replaceAll(":", "").toLowerCase(),
    publicKeyType: key.asymmetricKeyType ?? "unknown",
    publicKeyBits: key.asymmetricKeyDetails?.modulusLength ?? null,
    curve: key.asymmetricKeyDetails?.namedCurve ?? null,
    notBefore, notAfter,
    timeValidity: asOf < certificate.validFromDate ? "NOT_YET_VALID" :
      asOf > certificate.validToDate ? "EXPIRED" : "WITHIN_CERTIFICATE_DATES",
  };
}

function assessAsset(input: unknown, asOf: Date) {
  const asset = fields(input, ["assetId", "purpose", "algorithm", "certificatePem", "tls", "dataLifetimeYears"]);
  if (typeof asset.purpose !== "string" || !purposes.includes(asset.purpose as Purpose)) throw new Error("Invalid purpose");
  const algorithm = asset.algorithm === undefined ? null : opaqueId(asset.algorithm).toLowerCase();
  const lifetime = asset.dataLifetimeYears;
  if (lifetime !== undefined && (typeof lifetime !== "number" || !Number.isInteger(lifetime) || lifetime < 0 || lifetime > 100)) {
    throw new Error("Invalid data lifetime");
  }
  const tls = asset.tls === undefined ? undefined : fields(asset.tls, ["minimumVersion", "keyExchangeGroups"]);
  const groups = tls?.keyExchangeGroups;
  const minimum = tls?.minimumVersion ?? null;
  if ((minimum !== null && (typeof minimum !== "string" || !["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"].includes(minimum))) ||
      (groups !== undefined && (!Array.isArray(groups) || groups.length > 20))) throw new Error("Invalid TLS declaration");
  const normalizedGroups = groups === undefined ? [] : [...new Set((groups as unknown[]).map(opaqueId))].sort();
  const observed = certificateObservation(asset.certificatePem, asOf);
  const findings: Finding[] = [];
  const add = (code: string, priority: Finding["priority"], remediation: string) => findings.push({ code, priority, remediation });
  const observedAlgorithm = observed?.publicKeyType ?? algorithm;
  if (observed && algorithm && observed.publicKeyType !== algorithm) {
    add("DECLARATION_DIFFERS_FROM_CERTIFICATE", 1, "Confirm which key uses the supplied certificate and correct the inventory.");
  }
  if (observed?.timeValidity && observed.timeValidity !== "WITHIN_CERTIFICATE_DATES") {
    add("CERTIFICATE_OUTSIDE_VALIDITY_DATES", 1, "Review certificate renewal and deployment dates.");
  }
  if (observedAlgorithm && ["rsa", "rsa-pss", "ec", "ecdsa", "ecdh", "ed25519", "ed448", "x25519", "x448"].includes(observedAlgorithm)) {
    add("CLASSICAL_PUBLIC_KEY_EXPOSURE", typeof lifetime === "number" && lifetime >= 5 ? 1 : 2,
      "Inventory dependent clients and intermediaries. Evaluate standardized post-quantum alternatives in an isolated environment.");
  } else if (!observedAlgorithm) {
    add("KEY_ALGORITHM_UNKNOWN", 2, "Supply a public certificate or a documented algorithm for this asset.");
  } else {
    add("ALGORITHM_DEPLOYMENT_UNVERIFIED", 3, "Validate the implementation, key custody and client compatibility before migrating.");
  }
  if (tls || asset.purpose === "transport") {
    if (minimum !== "TLSv1.3") add("TLS13_MINIMUM_UNCONFIRMED", 2, "Verify the minimum protocol on an authorized test environment.");
    if (normalizedGroups.length !== 1 || normalizedGroups[0] !== "X25519MLKEM768") {
      add("HYBRID_ONLY_CONFIGURATION_UNCONFIRMED", 2, "Confirm allowable groups and test classical-only rejection where required.");
    }
    add("NEGOTIATION_NOT_OBSERVED", 3, "Capture an authorized TLS handshake. A configuration declaration alone cannot establish negotiation.");
  }
  return {
    assetId: opaqueId(asset.assetId),
    asserted: { provenance: "customer_asserted" as const, purpose: asset.purpose as Purpose, algorithm,
      dataLifetimeYears: lifetime ?? null, tls: tls ? { minimumVersion: minimum, keyExchangeGroups: normalizedGroups } : null },
    observed,
    findings: findings.sort((a, b) => a.priority - b.priority),
  };
}

export function assessCryptoInventory(value: unknown, now: Date) {
  const input = fields(value, ["inventoryId", "assets"]);
  if (!Array.isArray(input.assets) || input.assets.length < 1 || input.assets.length > 100) throw new Error("Supply 1 to 100 inventory assets");
  const assets = input.assets.map(asset => assessAsset(asset, now)).sort((a, b) => a.assetId.localeCompare(b.assetId, "en"));
  if (new Set(assets.map(asset => asset.assetId)).size !== assets.length) throw new Error("Duplicate asset identifier");
  const report = {
    schema: SCHEMA, policyVersion: POLICY, evaluatedAt: now.toISOString(), inventoryId: opaqueId(input.inventoryId),
    readiness: "ASSESSMENT_ONLY" as const, authorizationGranted: false as const, assets,
  };
  return { ...report, receiptHash: sha256(canonical(report)) };
}

type SignedAssessment = ReturnType<typeof assessCryptoInventory> & { hybridEvidence: HybridEvidenceProof };

/** Comparison only accepts two authenticated snapshots with the same inventory and policy. */
export function compareCryptoAssessments(before: SignedAssessment, after: SignedAssessment, pairs: readonly TrustedHybridPair[], revoked: ReadonlySet<string>) {
  const { hybridEvidence: earlierProof, ...earlier } = before;
  const { hybridEvidence: laterProof, ...later } = after;
  if (earlier.schema !== SCHEMA || later.schema !== SCHEMA || earlier.policyVersion !== POLICY || later.policyVersion !== POLICY ||
      earlier.inventoryId !== later.inventoryId || earlier.evaluatedAt >= later.evaluatedAt ||
      !verifyTrustedHybridEvidence("quantum-assurance", earlier, earlierProof, pairs, revoked) ||
      !verifyTrustedHybridEvidence("quantum-assurance", later, laterProof, pairs, revoked)) throw new Error("Incomparable assessments");
  const prior = new Map(earlier.assets.map(asset => [asset.assetId, asset]));
  return {
    previousReceiptHash: earlier.receiptHash, currentReceiptHash: later.receiptHash,
    added: later.assets.filter(asset => !prior.has(asset.assetId)).map(asset => asset.assetId),
    changed: later.assets.filter(asset => prior.has(asset.assetId) && canonical(asset) !== canonical(prior.get(asset.assetId))).map(asset => asset.assetId),
    removed: earlier.assets.filter(asset => !later.assets.some(current => current.assetId === asset.assetId)).map(asset => asset.assetId),
  };
}
