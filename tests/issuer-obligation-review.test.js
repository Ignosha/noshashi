import {describe,expect,it} from "vitest";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {reviewObligations,reviewCsv,runReview} from "../scripts/issuer-obligation-review.mjs";
import {ASSETS,STABLECOIN_SCHEMA} from "../api/_lib/stablecoin.js";
import {receiptFor} from "../api/_lib/asset-risk-receipt.js";
async function report(index,amount,asset=ASSETS.rlusd,closed_at="2026-12-25T12:00:00Z",hash=index.toString(16).padStart(64,"0")) {
  const r={schema:STABLECOIN_SCHEMA,network:"XRPL Mainnet",kind:"supply_log",asset,ledger:{index,hash,closed_at},source:"https://example.org/",supply_on_xrpl:amount,periods:[]};
  return {...r,receipt:{algorithm:"SHA-256",digest:await receiptFor(r)}};
}
describe("saved supply-log evidence review",()=>{
  it("checks exact high precision changes and creates CSV with ledger/receipt references",async()=>{
    const a=await report(32570,"10000000000000000000.1"), b=await report(32571,"10000000000000000000.2"), c=await report(32572,"10000000000000000000.199999999999999999");
    const out=await reviewObligations([a,b,c],"0.1");
    expect(out.changes.map(r=>[r.change,r.threshold_reached])).toEqual([["0.1",true],["-0.000000000000000001",false]]);
    expect(out.points[0].receipt_digest).toBe(a.receipt.digest);
    expect(reviewCsv(out)).toContain(a.receipt.digest);
    expect(reviewCsv(out)).toContain("not continuous");
  });
  it("rejects receipt tampering, mixed assets, duplicates and reversed cutoffs",async()=>{
    const a=await report(32570,"5"),b=await report(32571,"8"),other=await report(32571,"9",ASSETS.usdc);
    for(const pair of [[a,{...b,supply_on_xrpl:"9"}],[a,other],[a,a],[b,a],[a,await report(32571,"8",ASSETS.rlusd,"2026-12-24T12:00:00Z")]]) await expect(reviewObligations(pair,"1")).rejects.toThrow();
    await expect(reviewObligations([a,b],"0")).rejects.toThrow();
  });
  it("supports the local file CLI entry point and refuses invalid format",async()=>{
    const dir=await mkdtemp(join(tmpdir(),"obligations-"));
    try {
      const file=join(dir,"reports.json"); await writeFile(file,JSON.stringify([await report(32570,"1"),await report(32571,"2")]));
      expect(JSON.parse(await runReview([file,"1"])).changes[0].threshold_reached).toBe(true);
      expect(await runReview([file,"1","csv"])).toContain('"threshold_reached"');
      await expect(runReview([file,"1","html"])).rejects.toThrow();
    } finally { await rm(dir,{recursive:true}); }
  });
});
