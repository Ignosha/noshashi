import { randomBytes } from "node:crypto";
import { describe,it,expect } from "vitest";
import { encryptEvidence,decryptEvidence } from "../tools/presign-guard/evidence-encryption.ts";
describe("encrypted evidence",()=>{
  const key=randomBytes(32), value={invoice:"private",amount:"1"};
  it("roundtrips and uses fresh nonces",()=>{
    const a=encryptEvidence(value,key,"k1","audit"),b=encryptEvidence(value,key,"k1","audit");
    expect(a.nonce).not.toBe(b.nonce);
    expect(JSON.stringify(a)).not.toContain("private");
    expect(decryptEvidence(a,key,"k1","audit")).toEqual(value);
  });
  it("rejects wrong context, key, key ID and tampering",()=>{
    const a=encryptEvidence(value,key,"k1","audit");
    expect(()=>decryptEvidence(a,key,"k1","other")).toThrow();
    expect(()=>decryptEvidence(a,randomBytes(32),"k1","audit")).toThrow();
    expect(()=>decryptEvidence(a,key,"k2","audit")).toThrow();
    expect(()=>decryptEvidence({...a,tag:(a.tag[0]==="A"?"B":"A")+a.tag.slice(1)},key,"k1","audit")).toThrow();
  });
});
