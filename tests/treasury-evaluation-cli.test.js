import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cli = "packages/cli/bin/noshashi-treasury-evaluation.mjs";
const fixture = () => JSON.parse(readFileSync("tests/fixtures/treasury-evaluation-synthetic.json", "utf8"));
function run(input, duplicateOutput=false) {
  const dir=mkdtempSync(join(tmpdir(),"treasury-eval-test-"));
  try {
    const path=join(dir,"in.json"), out=join(dir,"out.json");
    writeFileSync(path,JSON.stringify(input));
    const invoke=()=>spawnSync(process.execPath,[cli,"--input",path,"--output",out],{encoding:"utf8",timeout:5000});
    const result=invoke();
    if(result.status!==0) return {status:result.status,error:result.stderr};
    const data=JSON.parse(readFileSync(out,"utf8"));
    return {status:result.status,data,repeatStatus:duplicateOutput?invoke().status:null};
  } finally {rmSync(dir,{recursive:true,force:true});}
}
describe("offline treasury evaluation CLI",()=>{
  it("computes scoped amounts and refuses to sum unlike assets, quoted phantom depth or below-floor bids",()=>{
    const r=run(fixture(),true);
    expect(r.status).toBe(0);expect(r.repeatStatus).not.toBe(0);
    const [usd,eur]=r.data.assets;
    expect(usd.reference_mark_xrp_floor_8dp).toBe("50");
    expect(usd.book).toMatchObject({filled_units:"60",unfilled_units:"40",gross_xrp_floor_8dp:"29.8"});
    expect(usd.concentration).toMatchObject({hhi_0_10000_floor:"5800",top_1_bps_floor:"7000",top_5_bps_floor:"10000",top_10_bps_floor:"10000"});
    expect(usd.reserve).toMatchObject({state:"CALLER_ASSERTED_NOMINAL_COMPARISON",nominal_ratio_bps_floor:"7500"});
    expect(eur.position_units).toBe("30");expect(eur.reference_mark_xrp_floor_8dp).toBeNull();
    expect(r.data).not.toHaveProperty("portfolio_score");
    expect(r.data.limitations.join(" ")).toMatch(/not proof of actual reserves/);
  });
  it.each(["frozen","shared_funding_unknown","partial","overcount","wrong_unit","wrong_liability_reference"])("does not claim usable evidence for %s",mode=>{
    const x=fixture(),a=x.assets[0];
    if(mode==="frozen")a.book.frozen=true;
    if(mode==="shared_funding_unknown")a.book.shared_funding_deduplicated=false;
    if(mode==="partial")a.holders.complete=false;
    if(mode==="overcount")a.holders.rows[0].units="80";
    if(mode==="wrong_unit")a.reserve.denomination="EUR";
    if(mode==="wrong_liability_reference")a.reserve.liability_evidence_id="different";
    const r=run(x);expect(r.status).toBe(0);
    const key=mode==="frozen"||mode==="shared_funding_unknown"?"book":mode==="partial"||mode==="overcount"?"concentration":"reserve";
    expect(r.data.assets[0][key].state).toBe("INSUFFICIENT_EVIDENCE");
  });
  it.each(["duplicate_asset","duplicate_holder","duplicate_offer","mismatched_cutoff","invalid_amount","unfunded_overstatement","bad_issuer"])("rejects malformed or ambiguous input: %s",mode=>{
    const x=fixture(),a=x.assets[0];
    if(mode==="duplicate_asset")x.assets.push(a);
    if(mode==="duplicate_holder")a.holders.rows.push(a.holders.rows[0]);
    if(mode==="duplicate_offer")a.book.bids.push(a.book.bids[0]);
    if(mode==="mismatched_cutoff")a.position.as_of="2026-12-24T00:00:00.000Z";
    if(mode==="invalid_amount")a.position.units="NaN";
    if(mode==="unfunded_overstatement")a.book.bids[0].funded_units="1001";
    if(mode==="bad_issuer")a.asset.issuer="rFake";
    expect(run(x).status).not.toBe(0);
  });
});
