/** Versioned hybrid evidence signature. No transaction authorization. */
import { createHash, sign, verify, type KeyObject } from "node:crypto";
import { canonical, sha256, type Decision } from "./guard.ts";
const VERSION = "noshashi.protect.assessment/2";
const SUITE = "Ed25519+ML-DSA-65";
const fingerprint = (key: KeyObject) => createHash("sha256").update(key.export({type:"spki",format:"der"})).digest("hex");
export type HybridKeys = { ed25519: KeyObject; mlDsa65: KeyObject };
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
export function issueHybridPassport(decision:Decision, privateKeys:HybridKeys, publicKeys:HybridKeys):HybridPassport {
  if(!checkKeys(privateKeys,"private") || !checkKeys(publicKeys,"public")) throw new Error("Hybrid keys required");
  if(sha256(canonical(decision.receipt))!==decision.receiptHash || decision.receipt.enforced!==decision.enforced) throw new Error("Inconsistent receipt");
  const payload={version:VERSION,suite:SUITE,keyIds:{ed25519:fingerprint(publicKeys.ed25519),mlDsa65:fingerprint(publicKeys.mlDsa65)},receipt:decision.receipt,receiptHash:decision.receiptHash,assessedAction:decision.enforced,authorizationGranted:false as const};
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
    return verify(null,bytes,trustedKeys.ed25519,decode(signatures.ed25519,64)) &&
      verify(null,bytes,trustedKeys.mlDsa65,decode(signatures.mlDsa65,3309));
  } catch {return false;}
}

/** Trust policy supplied out of band by the institution. Revocation is conservative:
 * a revoked key invalidates all evidence under that key, regardless of receipt time.
 * A trusted external timestamp and historical policy are needed for archival exceptions.
 */
export type TrustedHybridPair = { keys: HybridKeys; status: "active" | "retired" | "revoked" };
export function verifyTrustedHybridPassport(passport: HybridPassport, pairs: readonly TrustedHybridPair[], revokedKeyIds: ReadonlySet<string>): boolean {
  try {
    if (revokedKeyIds.has(passport.keyIds.ed25519) || revokedKeyIds.has(passport.keyIds.mlDsa65)) return false;
    const matches = pairs.filter(pair => checkKeys(pair.keys,"public") &&
      fingerprint(pair.keys.ed25519) === passport.keyIds.ed25519 &&
      fingerprint(pair.keys.mlDsa65) === passport.keyIds.mlDsa65);
    if (matches.length !== 1 || !["active","retired"].includes(matches[0].status)) return false;
    return verifyHybridPassport(passport,matches[0].keys);
  } catch { return false; }
}
