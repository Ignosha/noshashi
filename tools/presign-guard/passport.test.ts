import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonical, sha256, type Decision } from "./guard.ts";
import { issuePassport, verifyPassport } from "./passport.ts";

const keys = generateKeyPairSync("ed25519");
const other = generateKeyPairSync("ed25519");
function decision(): Decision {
  const receipt = { enforced: "REJECT", action: "APPROVE", mode: "observe", signingHash: "a".repeat(64) };
  return { action: "APPROVE", enforced: "REJECT", findings: [], receipt, receiptHash: sha256(canonical(receipt)) };
}
describe("Protection Passport", () => {
  it("verifies a serialized receipt with a trusted key and preserves enforced action", () => {
    const p = issuePassport(decision(), keys.privateKey, keys.publicKey);
    expect(p).toMatchObject({ assessedAction:"REJECT", authorizationGranted:false });
    expect(verifyPassport(JSON.parse(JSON.stringify(p)), keys.publicKey)).toBe(true);
  });
  it("rejects changed receipt even if its digest is recomputed", () => {
    const p = issuePassport(decision(), keys.privateKey, keys.publicKey);
    const receipt = {...p.receipt, signingHash:"b".repeat(64)};
    expect(verifyPassport({...p,receipt,receiptHash:sha256(canonical(receipt))}, keys.publicKey)).toBe(false);
  });
  it("rejects untrusted key and modified signature", () => {
    const p = issuePassport(decision(), keys.privateKey, keys.publicKey);
    expect(verifyPassport(p, other.publicKey)).toBe(false);
    expect(verifyPassport({...p,signature:(p.signature[0]==="A"?"B":"A")+p.signature.slice(1)}, keys.publicKey)).toBe(false);
  });
  it("rejects inconsistent receipts and mismatched signing keys", () => {
    expect(()=>issuePassport({...decision(),receiptHash:"0".repeat(64)},keys.privateKey,keys.publicKey)).toThrow();
    expect(()=>issuePassport(decision(),keys.privateKey,other.publicKey)).toThrow();
  });
});
