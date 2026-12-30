import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { readTrustlines, shapeTrustlinePage } from "../api/_lib/routes/account-trustlines.js";
import route from "../api/_lib/routes/account-trustlines.js";
import { verifyTrustlineReceipt, readTrustlines as browserRead, coverageExplanation } from "../site/assets/account-trustlines-view.mjs";
import { receiptFor } from "../api/_lib/asset-risk-receipt.js";
const account="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B",peer="rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",source="https://rpc.ankr.com/xrp_mainnet",hash="A".repeat(64),index=1234;
const line={account:peer,currency:"USD",balance:"-1.000000000000001",freeze_peer:false,deep_freeze_peer:true};
const page=(over={})=>({validated:true,account,ledger_index:index,ledger_hash:hash,lines:[line],...over});
const pinned=(over={})=>({endpoint:source,result:{validated:true,ledger_index:index,ledger_hash:hash,account_data:{Account:peer,Flags:0x80400000},...over}});
it("preserves exact signed decimal and actual pinned peer flags without raw cursor",async()=>{
 const rpc=vi.fn(async cmd=>cmd==="account_lines"?{endpoint:source,result:page({marker:{secret:"not returned"}})}:pinned());
 const r=await readTrustlines(account,{rpc});
 expect(r).toMatchObject({account,source,coverage:"PARTIAL",rows_checked:1,rows_shown:1,additional_page_indicated:true,lines:[{peer,currency:"USD",balance:"-1.000000000000001",peer_freeze:false,peer_deep_freeze:true,peer_controls:{no_freeze:false,global_freeze:true,allow_clawback:true}}]});
 expect(JSON.stringify(r)).not.toContain("not returned");
 expect(rpc.mock.calls[0]).toEqual(["account_lines",{account,ledger_index:"validated",limit:200},2800,{maxBytes:1048576,singleProvider:true}]);
 expect(rpc.mock.calls[1][1]).toEqual({account:peer,ledger_index:index});
 expect(rpc.mock.calls[1][3]).toMatchObject({sourceOnly:source,singleProvider:true});
 const receipt={...r,receipt:{algorithm:"SHA-256",digest:await receiptFor(r)}};
 await expect(verifyTrustlineReceipt(receipt,account)).resolves.toEqual(receipt);
 const fetcher=vi.fn(async()=>({ok:true,json:async()=>receipt}));expect(await browserRead(account,fetcher)).toEqual(receipt);
 expect(fetcher.mock.calls[0][0]).toBe("/api/v1/account-trustlines?account="+account);
 expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:"omit",redirect:"error",cache:"no-store"});
 await expect(verifyTrustlineReceipt({...receipt,lines:[{...receipt.lines[0],balance:"0"}]},account)).rejects.toThrow(/hash/);
});
it.each([{validated:false},{account:peer},{ledger_index:undefined},{lines:undefined},{lines:[line,line]},{lines:[{...line,balance:"1e999"}]},{lines:[{...line,balance:0}]},{lines:[{...line,currency:"XRP"}]},{lines:[{...line,account:"bad"}]}])("refuses unbound/malformed pages",over=>{
 expect(shapeTrustlinePage(page(over),account,source)).toBeNull();
});
it("does not infer holdings from empty partial or complete trustline page",()=>{
 const complete=shapeTrustlinePage(page({lines:[]}),account,source);
 const partial=shapeTrustlinePage(page({lines:[],marker:"opaque"}),account,source);
 expect(complete.coverage).toBe("COMPLETE_TRUSTLINES");expect(coverageExplanation(complete)).toContain("does not cover XRP");
 expect(partial.coverage).toBe("PARTIAL");expect(coverageExplanation(partial)).toContain("holdings remain unknown");
});
it("leaves mismatched historical peer state unknown",async()=>{
 for(const bad of [pinned({ledger_index:index+1}),pinned({account_data:{Account:account,Flags:0}}),{...pinned(),endpoint:"https://xrplcluster.com"}]){
  const rpc=vi.fn(async cmd=>cmd==="account_lines"?{endpoint:source,result:page()}:bad);
  const r=await readTrustlines(account,{rpc});expect(r.lines[0].peer_controls).toBeNull();expect(r.peer_controls.verified).toBe(0);
 }
});
it("limits displayed rows and peer checks without claiming complete coverage",async()=>{
 const lines=Array.from({length:70},(_,i)=>({...line,currency:i.toString(16).padStart(40,"0").replace(/^0{40}$/,"1".repeat(40))}));
 const rpc=vi.fn(async cmd=>cmd==="account_lines"?{endpoint:source,result:page({lines})}:pinned());
 const r=await readTrustlines(account,{rpc});expect(r).toMatchObject({coverage:"PARTIAL",rows_checked:70,rows_shown:60,peer_controls:{attempted:1,verified:1,limit:4}});
 expect(r.lines).toHaveLength(60);expect(rpc).toHaveBeenCalledTimes(2);
});
it("rejects arbitrary parameters before provider reads",async()=>{
 for(const query of [{account,marker:"bad"},{account:"rBad"},{account,ledger_index:1234},{account,method:"account_lines"}]){
  const res={setHeader(){},status(n){this.code=n;return this},json(){}};await route({method:"GET",query,headers:{}},res);expect(res.code).toBe(400);
 }
});
it("workspace no longer uses direct public RPC",()=>{
 const js=readFileSync(new URL("../site/assets/workspace.js",import.meta.url),"utf8");expect(js).toContain("view.readTrustlines(");expect(js).not.toMatch(/rpc\(|xrplcluster\.com|xrpl\.ws|xrpl\.link/);expect(js).not.toContain("No token holdings");
});

it("never requests more than four distinct pinned peer reads or another source", async()=>{
 const peers=[peer,"rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE","ra9b6JX5aPVbdJhogDDddsRAcasWg7gzC3","rBNFYYfddmaZpW8CeS3b5f6d1tjNC8Vrv4","rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De"];
 const rpc=vi.fn(async(cmd,p)=>cmd==="account_lines"?{endpoint:source,result:page({lines:peers.map(account=>({...line,account}))})}:pinned({account_data:{Account:p.account,Flags:0}}));
 const r=await readTrustlines(account,{rpc});expect(r.peer_controls).toEqual({unique_peers:5,attempted:4,verified:4,limit:4});
 expect(r.lines[4].peer_controls).toBeNull();expect(rpc).toHaveBeenCalledTimes(5);
 expect(rpc.mock.calls.slice(1).every(c=>c[1].ledger_index===index&&c[3].sourceOnly===source)).toBe(true);
});
