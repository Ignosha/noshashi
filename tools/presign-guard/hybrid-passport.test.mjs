import { generateKeyPairSync } from "node:crypto";
import { describe,expect,it } from "vitest";
import { canonical,sha256 } from "./guard.ts";
import { issueHybridPassport,verifyHybridPassport,verifyTrustedHybridPassport } from "./hybrid-passport.ts";
describe("hybrid passport on PQ-capable runtime",()=>{
  it("requires both genuine signatures and rejects downgrade, tamper and untrusted keys",()=>{
    const a=generateKeyPairSync("ed25519"), b=generateKeyPairSync("ml-dsa-65"), other=generateKeyPairSync("ml-dsa-65");
    const priv={ed25519:a.privateKey,mlDsa65:b.privateKey}, pub={ed25519:a.publicKey,mlDsa65:b.publicKey};
    const receipt={enforced:"REJECT",mode:"observe"};
    const d={receipt,receiptHash:sha256(canonical(receipt)),enforced:"REJECT",action:"APPROVE",findings:[]};
    const p=issueHybridPassport(d,priv,pub);
    expect(verifyHybridPassport(JSON.parse(JSON.stringify(p)),pub)).toBe(true);
    expect(verifyHybridPassport({...p,version:"noshashi.protect.assessment/1"},pub)).toBe(false);
    expect(verifyHybridPassport({...p,signatures:{ed25519:p.signatures.ed25519}},pub)).toBe(false);
    expect(verifyHybridPassport({...p,authorizationGranted:true},pub)).toBe(false);
    expect(verifyHybridPassport(p,{...pub,mlDsa65:other.publicKey})).toBe(false);
    const changed={...receipt,mode:"enforce"};
    expect(verifyHybridPassport({...p,receipt:changed,receiptHash:sha256(canonical(changed))},pub)).toBe(false);
  });
});

it("enforces explicit trust and revocation policies",()=>{
  const a=generateKeyPairSync("ed25519"),b=generateKeyPairSync("ml-dsa-65");
  const priv={ed25519:a.privateKey,mlDsa65:b.privateKey},pub={ed25519:a.publicKey,mlDsa65:b.publicKey};
  const receipt={enforced:"REJECT",mode:"observe"};
  const p=issueHybridPassport({receipt,receiptHash:sha256(canonical(receipt)),enforced:"REJECT",action:"APPROVE",findings:[]},priv,pub);
  const active={keys:pub,status:"active"};
  expect(verifyTrustedHybridPassport(p,[active],new Set())).toBe(true);
  expect(verifyTrustedHybridPassport(p,[{...active,status:"retired"}],new Set())).toBe(true);
  expect(verifyTrustedHybridPassport(p,[{...active,status:"revoked"}],new Set())).toBe(false);
  expect(verifyTrustedHybridPassport(p,[active],new Set([p.keyIds.mlDsa65]))).toBe(false);
  expect(verifyTrustedHybridPassport(p,[active,active],new Set())).toBe(false);
  expect(verifyTrustedHybridPassport(p,[],new Set())).toBe(false);
});
