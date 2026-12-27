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
import { auditLog, encryptedAuditLog, verifyAuditLog } from "../tools/presign-guard/server.ts";
import { inspectEncryptedAudit, migratePlaintextAudit } from "../tools/presign-guard/audit-chain.ts";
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

it("checks the external checkpoint on restart, including truncated and absent files", () => {
  const dir = mkdtempSync(join(tmpdir(), "protect-checkpoint-"));
  try {
    const path = join(dir, "audit.jsonl"), key = randomBytes(32), context = "institution/log-1";
    const keys = new Map([["active", key]]);
    const log = encryptedAuditLog(path, key, "active", context);
    log({ status: "FIRST" });
    const first = readFileSync(path, "utf8");
    log({ status: "SECOND" });
    const checkpoint = inspectEncryptedAudit(readFileSync(path, "utf8"), keys, context);
    expect(checkpoint.count).toBe(2);
    log({ status: "THIRD" });
    expect(inspectEncryptedAudit(readFileSync(path, "utf8"), keys, context, checkpoint).count).toBe(3);
    expect(() => encryptedAuditLog(path, key, "active", context, new Map(), { ...checkpoint, headHash: "f".repeat(64) })).toThrow();
    writeFileSync(path, first);
    expect(() => encryptedAuditLog(path, key, "active", context, new Map(), checkpoint)).toThrow();
    rmSync(path);
    expect(() => encryptedAuditLog(path, key, "active", context, new Map(), checkpoint)).toThrow();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it("migrates intact plaintext records without trusting a corrupted source chain", () => {
  const dir = mkdtempSync(join(tmpdir(), "protect-migration-"));
  try {
    const path = join(dir, "plaintext.jsonl");
    const log = auditLog(path);
    log({ status: "BEFORE" });
    log({ status: "AFTER" });
    const text = readFileSync(path, "utf8"), key = randomBytes(32);
    const migrated = migratePlaintextAudit(text, key, "active", "benchmark-audit");
    expect(migrated.text).not.toContain("BEFORE");
    expect(migrated.checkpoint).toMatchObject({ count: 2, headHash: JSON.parse(text.trim().split("\n")[1]).entryHash });
    expect(inspectEncryptedAudit(migrated.text, new Map([["active", key]]), "benchmark-audit", migrated.checkpoint))
      .toEqual(migrated.checkpoint);
    const tampered = text.replace("BEFORE", "EDITED");
    expect(verifyAuditLog(tampered)).toBe(1);
    expect(() => migratePlaintextAudit(tampered, key, "active", "benchmark-audit")).toThrow();
    writeFileSync(path, tampered);
    expect(() => auditLog(path)).toThrow();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

import { linkSync, renameSync, symlinkSync, truncateSync, utimesSync } from "node:fs";
it.each(["truncate", "replace", "rewrite", "link", "symlink", "stale-writer"])("stops the encrypted writer on %s", change => {
  const dir = mkdtempSync(join(tmpdir(), "protect-live-"));
  try {
    const path = join(dir, "audit"), backup = path + ".copy", key = randomBytes(32);
    const writer = () => encryptedAuditLog(path, key, "k1", "live");
    const append = writer();
    append({ status: "FIRST" });
    const bytes = readFileSync(path);
    if (change === "truncate") truncateSync(path, 0);
    if (change === "replace") { renameSync(path, backup); writeFileSync(path, bytes); }
    if (change === "rewrite") { writeFileSync(path, Buffer.alloc(bytes.length, 32)); utimesSync(path, 1, 1); }
    if (change === "link") linkSync(path, backup);
    if (change === "symlink") { renameSync(path, backup); symlinkSync(backup, path); }
    if (change === "stale-writer") writer()({ status: "SECOND" });
    const changed = readFileSync(path);
    expect(() => append({ status: "UNSAFE" })).toThrow();
    expect(append.healthy()).toBe(false);
    expect(readFileSync(path)).toEqual(changed);
    if (change === "link" || change === "symlink") expect(writer).toThrow();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
