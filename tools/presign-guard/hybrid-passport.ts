/** Versioned hybrid evidence signature. No transaction authorization. */
import { createHash, sign, verify, type KeyObject } from "node:crypto";
import { canonical, sha256, type Decision } from "./guard.ts";
const VERSION = "noshashi.protect.assessment/2";
const SUITE = "Ed25519+ML-DSA-65";
const fingerprint = (key: KeyObject) => createHash("sha256").update(key.export({type:"spki",format:"der"})).digest("hex");
export type HybridKeys = { ed25519: KeyObject; mlDsa65: KeyObject };
type HybridSignatures = { ed25519: string; mlDsa65: string };
type KeyIds = { ed25519: string; mlDsa65: string };
const keyIds = (keys: HybridKeys): KeyIds => ({
  ed25519: fingerprint(keys.ed25519),
  mlDsa65: fingerprint(keys.mlDsa65),
});
function checkKeys(keys: HybridKeys, type: "private"|"public") {
  return keys.ed25519.type === type && keys.mlDsa65.type === type &&
    keys.ed25519.asymmetricKeyType === "ed25519" && String(keys.mlDsa65.asymmetricKeyType) === "ml-dsa-65";
}
export type HybridPassport = {
  version: typeof VERSION; suite: typeof SUITE;
  keyIds: {ed25519:string;mlDsa65:string};
  receipt: Decision["receipt"]; receiptHash:string; assessedAction:Decision["enforced"];
  authorizationGranted:false; signatures:{ed25519:string;mlDsa65:string};
};
function decode(s: unknown, length: number): Buffer {
  if (typeof s !== "string" || s.length !== Math.ceil(length*8/6) || !/^[A-Za-z0-9_-]+$/.test(s)) throw new Error("Invalid signature");
  const b=Buffer.from(s,"base64url");
  if(b.length!==length || b.toString("base64url")!==s) throw new Error("Invalid signature");
  return b;
}
function passportPayload(decision: Decision, publicKeys: HybridKeys): Omit<HybridPassport, "signatures"> {
  if (!checkKeys(publicKeys, "public")) throw new Error("Hybrid verification keys required");
  if(sha256(canonical(decision.receipt))!==decision.receiptHash || decision.receipt.enforced!==decision.enforced) throw new Error("Inconsistent receipt");
  return {
    version: VERSION, suite: SUITE, keyIds: keyIds(publicKeys), receipt: decision.receipt,
    receiptHash: decision.receiptHash, assessedAction: decision.enforced, authorizationGranted: false,
  };
}

export function issueHybridPassport(decision:Decision, privateKeys:HybridKeys, publicKeys:HybridKeys):HybridPassport {
  if (!checkKeys(privateKeys, "private")) throw new Error("Hybrid signing keys required");
  const payload = passportPayload(decision, publicKeys);
  const bytes=Buffer.from(canonical(payload));
  const passport={...payload,signatures:{ed25519:sign(null,bytes,privateKeys.ed25519).toString("base64url"),mlDsa65:sign(null,bytes,privateKeys.mlDsa65).toString("base64url")}};
  if(!verifyHybridPassport(passport,publicKeys)) throw new Error("Hybrid evidence signing failed");
  return passport;
}
/** Strict v2 verifier: never falls back to classical-only evidence. */
export function verifyHybridPassport(passport:HybridPassport, trustedKeys:HybridKeys):boolean {
  try {
    if(!checkKeys(trustedKeys,"public")) return false;
    const {signatures,...payload}=passport;
    if(payload.version!==VERSION || payload.suite!==SUITE || payload.authorizationGranted!==false ||
      payload.keyIds.ed25519!==fingerprint(trustedKeys.ed25519) || payload.keyIds.mlDsa65!==fingerprint(trustedKeys.mlDsa65) ||
      !["APPROVE","REJECT","RETRY"].includes(payload.assessedAction) || payload.receipt.enforced!==payload.assessedAction ||
      sha256(canonical(payload.receipt))!==payload.receiptHash) return false;
    const bytes=Buffer.from(canonical(payload));
    return verifyBoth(bytes, signatures, trustedKeys);
  } catch {return false;}
}

/** Trust policy supplied out of band by the institution. Revocation is conservative:
 * a revoked key invalidates all evidence under that key, regardless of receipt time.
 * A trusted external timestamp and historical policy are needed for archival exceptions.
 */
export type TrustedHybridPair = { keys: HybridKeys; status: "active" | "retired" | "revoked" };
function trustedPair(ids: KeyIds, pairs: readonly TrustedHybridPair[], revoked: ReadonlySet<string>) {
  if (revoked.has(ids.ed25519) || revoked.has(ids.mlDsa65)) return undefined;
  const matches = pairs.filter(pair => checkKeys(pair.keys, "public") &&
    fingerprint(pair.keys.ed25519) === ids.ed25519 && fingerprint(pair.keys.mlDsa65) === ids.mlDsa65);
  return matches.length === 1 && ["active", "retired"].includes(matches[0].status) ? matches[0].keys : undefined;
}

export function verifyTrustedHybridPassport(passport: HybridPassport, pairs: readonly TrustedHybridPair[], revokedKeyIds: ReadonlySet<string>): boolean {
  try {
    const keys = trustedPair(passport.keyIds, pairs, revokedKeyIds);
    return !!keys && verifyHybridPassport(passport, keys);
  } catch { return false; }
}

function verifyBoth(bytes: Buffer, signatures: HybridSignatures, keys: HybridKeys): boolean {
  if (Object.keys(signatures).length !== 2) return false;
  return verify(null, bytes, keys.ed25519, decode(signatures.ed25519, 64)) &&
    verify(null, bytes, keys.mlDsa65, decode(signatures.mlDsa65, 3309));
}

const EVIDENCE_VERSION = "noshashi.protect.hybrid-evidence/1";
export type EvidencePurpose = "provider-credit-observation" | "xrpl-payment-intent" | "beneficiary-binding" | "settlement-reconciliation" | "stellar-settlement-reconciliation" | "stellar-preflight" | "quantum-assurance" | "audit-checkpoint" | "audit-checkpoint-extension";
export type HybridEvidenceProof = {
  version: typeof EVIDENCE_VERSION;
  suite: typeof SUITE;
  purpose: EvidencePurpose;
  keyIds: KeyIds;
  signatures: HybridSignatures;
};

/** Provider adapters receive only a domain-bound digest. Return the raw signatures for both algorithms. */
export type HybridEvidenceSigner = {
  publicKeys: HybridKeys;
  signDigest(digest: Buffer, purpose: EvidencePurpose): Promise<{ ed25519: Buffer; mlDsa65: Buffer }>;
  signPassport?(payload: Buffer): Promise<{ ed25519: Buffer; mlDsa65: Buffer }>;
};

export function localHybridEvidenceSigner(privateKeys: HybridKeys, publicKeys: HybridKeys): HybridEvidenceSigner {
  if (!checkKeys(privateKeys, "private") || !checkKeys(publicKeys, "public")) throw new Error("Hybrid keys required");
  const signPair = async (input: Buffer) => ({ ed25519: sign(null, input, privateKeys.ed25519), mlDsa65: sign(null, input, privateKeys.mlDsa65) });
  return { publicKeys, signDigest: signPair, signPassport: signPair };
}

export async function issueHybridPassportWithSigner(decision: Decision, signer: HybridEvidenceSigner): Promise<HybridPassport> {
  if (!signer.signPassport) throw new Error("Hybrid passport provider unavailable");
  const payload = passportPayload(decision, signer.publicKeys);
  const raw = await signer.signPassport(Buffer.from(canonical(payload)));
  const passport = { ...payload, signatures: { ed25519: raw.ed25519.toString("base64url"), mlDsa65: raw.mlDsa65.toString("base64url") } };
  if (!verifyHybridPassport(passport, signer.publicKeys)) throw new Error("Hybrid passport signing failed");
  return passport;
}

function evidenceDigest(header: Omit<HybridEvidenceProof, "signatures">, evidence: unknown): Buffer {
  return createHash("sha512").update(canonical({ header, evidence })).digest();
}

export async function signHybridEvidence(
  purpose: EvidencePurpose, evidence: unknown, signer: HybridEvidenceSigner,
): Promise<HybridEvidenceProof> {
  if (!checkKeys(signer.publicKeys, "public")) throw new Error("Hybrid verification keys required");
  const header: Omit<HybridEvidenceProof, "signatures"> = {
    version: EVIDENCE_VERSION, suite: SUITE, purpose, keyIds: keyIds(signer.publicKeys),
  };
  const raw = await signer.signDigest(evidenceDigest(header, evidence), purpose);
  const proof = { ...header, signatures: { ed25519: raw.ed25519.toString("base64url"), mlDsa65: raw.mlDsa65.toString("base64url") } };
  if (!verifyHybridEvidence(purpose, evidence, proof, signer.publicKeys)) throw new Error("Hybrid evidence signing failed");
  return proof;
}

export function verifyHybridEvidence(purpose: EvidencePurpose, evidence: unknown, proof: HybridEvidenceProof, keys: HybridKeys): boolean {
  try {
    if (!checkKeys(keys, "public")) return false;
    const { signatures, ...header } = proof;
    if (header.version !== EVIDENCE_VERSION || header.suite !== SUITE || header.purpose !== purpose ||
        canonical(header.keyIds) !== canonical(keyIds(keys))) return false;
    return verifyBoth(evidenceDigest(header, evidence), signatures, keys);
  } catch { return false; }
}

export function verifyTrustedHybridEvidence(
  purpose: EvidencePurpose, evidence: unknown, proof: HybridEvidenceProof,
  pairs: readonly TrustedHybridPair[], revokedKeyIds: ReadonlySet<string>,
): boolean {
  try {
    const keys = trustedPair(proof.keyIds, pairs, revokedKeyIds);
    return !!keys && verifyHybridEvidence(purpose, evidence, proof, keys);
  } catch { return false; }
}
