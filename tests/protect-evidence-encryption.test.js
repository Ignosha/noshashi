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

import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encryptedAuditLog } from "../tools/presign-guard/server.ts";
describe("encrypted audit persistence",()=>{
  it("reopens an encrypted chain and detects deleted middle records and wrong keys",()=>{
    const dir=mkdtempSync(join(tmpdir(),"protect-encrypted-"));
    try {
      const path=join(dir,"audit.jsonl"), key=randomBytes(32);
      const log=encryptedAuditLog(path,key,"k1","institution-audit");
      log({invoice:"private-reference"});log({status:"MATCHED"});
      encryptedAuditLog(path,key,"k1","institution-audit")({status:"REVIEW"});
      const raw=readFileSync(path,"utf8");
      expect(raw).not.toContain("private-reference");
      expect(raw.trim().split("\n")).toHaveLength(3);
      expect(()=>encryptedAuditLog(path,randomBytes(32),"k1","institution-audit")).toThrow();
      const lines=raw.trim().split("\n");
      writeFileSync(path,[lines[0],lines[2]].join("\n")+"\n");
      expect(()=>encryptedAuditLog(path,key,"k1","institution-audit")).toThrow();
    } finally {rmSync(dir,{recursive:true,force:true});}
  });
});

it("rotates active encryption keys while preserving historical evidence",()=>{
  const dir=mkdtempSync(join(tmpdir(),"protect-rotate-"));
  try {
    const path=join(dir,"audit.jsonl"),old=randomBytes(32),next=randomBytes(32);
    encryptedAuditLog(path,old,"old","audit")({status:"FIRST"});
    const history=new Map([["old",old]]);
    encryptedAuditLog(path,next,"next","audit",history)({status:"SECOND"});
    const records=readFileSync(path,"utf8").trim().split("\n").map(JSON.parse);
    expect(records.map(r=>r.keyId)).toEqual(["old","next"]);
    expect(()=>encryptedAuditLog(path,next,"next","audit",history)).not.toThrow();
    expect(()=>encryptedAuditLog(path,next,"next","audit")).toThrow();
    expect(()=>encryptedAuditLog(path,next,"next","audit",new Map([["next",old]]))).toThrow();
  } finally {rmSync(dir,{recursive:true,force:true});}
});
