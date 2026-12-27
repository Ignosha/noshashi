import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replayArchive, verifyReport } from "../scripts/replay-book-report.mjs";
import { evidenceCsv } from "../api/_lib/report-export.js";
const issuer="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const fixture=JSON.parse(readFileSync(new URL("../src/lib/desk/__tests__/fixtures/book-usd-bitstamp-107312802.json",import.meta.url),"utf8"));
const snapshot=(i,time,patch={})=>({source:"retained fixture — test only",reply:{currency:"USD",issuer,ledger_index:107312802+i,ledger_hash:i.toString(16).padStart(64,"A"),close_time:time,levels_requested:100,offers_read:{bids:fixture.bids.length,asks:fixture.asks.length},bids:fixture.bids,asks:fixture.asks,...patch}});
const manifest=snapshots=>({currency:"USD",issuer,from:"2026-01-02T00:00:00Z",to:"2026-01-02T00:15:00Z",cadence_minutes:5,snapshots});
const sha=v=>createHash("sha256").update(v).digest("hex").toUpperCase();
const a=()=>snapshot(1,"2026-01-02T00:00:04Z");
const c=()=>snapshot(3,"2026-01-02T00:10:04Z");
describe("Offline historical depth replay (#113)",()=>{
 it("reports missing intervals without interpolation; replays retained raw depth and deduplicates",()=>{
   const input=manifest([c(),a(),a()]);
   const r=replayArchive(input);
   expect(r.coverage).toEqual({expected_buckets:3,observed_buckets:2,missing_buckets:1,unique_snapshots:2});
   expect(r.buckets.map(x=>x.status)).toEqual(["SUPPLIED_OBSERVATION","NOT_OBSERVED","SUPPLIED_OBSERVATION"]);
   expect(r.buckets[1].observations).toEqual([]);
   const obs=r.buckets[0].observations[0];
   expect(obs.snapshot_sha256).toBe(sha(JSON.stringify(a().reply)));
   expect(obs.price_levels.asks.length).toBeGreaterThan(0);
   expect(obs.fillable.ask).toBeLessThanOrEqual(obs.quoted.ask);
   expect(replayArchive(input)).toEqual(r);
 });
 it("represents an observed empty raw book separately from absent evidence",()=>{
   const zero=snapshot(1,"2026-01-02T00:00:04Z",{bids:[],asks:[],offers_read:{bids:0,asks:0}});
   const r=replayArchive(manifest([zero]));
   expect(r.buckets[0].observations[0]).toMatchObject({quoted:{bid:0,ask:0},fillable:{bid:0,ask:0},fillable_ratio:{bid:null,ask:null}});
   expect(r.buckets[1].observations.length).toBe(0);
 });
 it("rejects wrong asset, wrong count, missing history provenance and malformed amounts",()=>{
  for(const patch of [{issuer:"bad"},{ledger_hash:"bad"},{offers_read:{bids:0,asks:0}},{bids:[{...fixture.bids[0],TakerPays:{currency:"EUR",issuer,value:"5"}}],offers_read:{bids:1,asks:fixture.asks.length}}]) expect(()=>replayArchive(manifest([snapshot(1,"2026-01-02T00:00:04Z",patch)]))).toThrow();
 });
 it("rejects conflicting same-ledger data and reversed times; does not silently skip out-of-window rows",()=>{
  expect(()=>replayArchive(manifest([a(),snapshot(1,"2026-01-02T00:00:05Z")]))).toThrow(/Conflicting/);
  expect(()=>replayArchive(manifest([a(),snapshot(2,"2026-01-02T00:00:03Z")]))).toThrow(/close times conflict/);
  expect(()=>replayArchive(manifest([snapshot(1,"2026-01-02T00:15:00Z")]))).toThrow(/outside/);
  expect(()=>replayArchive({...manifest([]),from:"2026-02-30T00:00:00Z"})).toThrow();
 });
});
describe("Offline report fingerprint and reproducible CSV (#85)",()=>{
 const sources=[{kind:"issuer",subject:issuer,request:"/api/authority",error:"Missing ledger"}];
 it("checks builder's sources fingerprint—not the JSON wrapper—and reproduces exactly the existing CSV",()=>{
   const digest=sha(JSON.stringify(sources));
   const file=JSON.stringify({prepared_for:"Fixture",sources,sources_sha256:digest},null,2);
   expect(sha(file)).not.toBe(digest);
   const result=verifyReport(file,digest);
   expect(result).toMatchObject({verdict:"EVIDENCE_DIGEST_MATCH",fingerprint_scope:"JSON.stringify(sources)-only",failed_source_count:1});
   expect(result.csv).toBe(evidenceCsv({sources,sources_sha256:digest}));
   expect(()=>verifyReport(file.replace("Missing ledger","Altered"),digest)).toThrow();
   expect(()=>verifyReport(file,sha("different"))).toThrow();
 });
 it("checks exact issued-evidence array bytes and rejects reformatted files",()=>{
   const file=JSON.stringify(sources);
   const digest=sha(file);
   expect(verifyReport(Buffer.from(file),digest).fingerprint_scope).toBe("exact-delivered-file-bytes");
   expect(()=>verifyReport(JSON.stringify(sources,null,2),digest)).toThrow();
 });
 it("checks actual local CLI entry point and fails to overwrite existing output",()=>{
  const dir=mkdtempSync(join(tmpdir(),"book-report-"));
  try {
   const input=join(dir,"input.json"), output=join(dir,"out.json"), csv=join(dir,"out.csv");
   writeFileSync(input,JSON.stringify(manifest([a()])));
   execFileSync(process.execPath,["scripts/replay-book-report.mjs","archive",input,output]);
   expect(JSON.parse(readFileSync(output,"utf8")).coverage.observed_buckets).toBe(1);
   expect(()=>execFileSync(process.execPath,["scripts/replay-book-report.mjs","archive",input,output],{stdio:"pipe"})).toThrow();
   const file=JSON.stringify(sources); writeFileSync(input,file);
   const result=JSON.parse(execFileSync(process.execPath,["scripts/replay-book-report.mjs","report",input,sha(file),csv]));
   expect(result.verdict).toBe("EVIDENCE_DIGEST_MATCH");
   expect(readFileSync(csv,"utf8")).toContain("NOT_READ");
  } finally {rmSync(dir,{recursive:true,force:true});}
 });
});
