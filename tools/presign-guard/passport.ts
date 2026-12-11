/** Signed assessment evidence; never a payment authorization. */
import { createHash, sign, verify, type KeyObject } from "node:crypto";
import { canonical, sha256, type Decision } from "./guard.ts";

const VERSION = "noshashi.protect.assessment/1";
const fingerprint = (key: KeyObject) => createHash("sha256").update(key.export({type:"spki",format:"der"})).digest("hex");
export type Passport = {
  version: typeof VERSION;
  keyId: string;
  receipt: Decision["receipt"];
  receiptHash: string;
  assessedAction: Decision["enforced"];
  authorizationGranted: false;
  signature: string;
};

export function issuePassport(decision: Decision, privateKey: KeyObject, publicKey: KeyObject): Passport {
  if (privateKey.type !== "private" || publicKey.type !== "public" || privateKey.asymmetricKeyType !== "ed25519" || publicKey.asymmetricKeyType !== "ed25519") throw new Error("Ed25519 key pair required");
  if (sha256(canonical(decision.receipt)) !== decision.receiptHash || decision.receipt.enforced !== decision.enforced) throw new Error("Inconsistent receipt");
  const payload: Omit<Passport, "signature"> = {version: VERSION, keyId: fingerprint(publicKey), receipt: decision.receipt, receiptHash: decision.receiptHash, assessedAction: decision.enforced, authorizationGranted: false};
  const signature = sign(null, Buffer.from(canonical(payload)), privateKey).toString("base64url");
  const passport = {...payload, signature};
  if (!verifyPassport(passport, publicKey)) throw new Error("Passport key mismatch");
  return passport;
}

/** Obtain the trusted public key independently. Verification proves integrity, not settlement or truth. */
export function verifyPassport(passport: Passport, trustedKey: KeyObject): boolean {
  try {
    if (trustedKey.type !== "public" || trustedKey.asymmetricKeyType !== "ed25519") return false;
    const {signature, ...payload} = passport;
    if (payload.version !== VERSION || payload.authorizationGranted !== false || payload.keyId !== fingerprint(trustedKey)
        || !["APPROVE","REJECT","RETRY"].includes(payload.assessedAction)
        || payload.receipt.enforced !== payload.assessedAction
        || sha256(canonical(payload.receipt)) !== payload.receiptHash
        || typeof signature !== "string" || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
    const bytes = Buffer.from(signature,"base64url");
    if (bytes.toString("base64url") !== signature) return false;
    return verify(null, Buffer.from(canonical(payload)), trustedKey, bytes);
  } catch { return false; }
}
