import { describe, it, expect, vi, afterEach } from "vitest";
import { createLedgerSummaryReader, parseValidatedSummary, isFreshSummary, summaryResponse } from "../api/_lib/ledger-summary.js";
const KEY = "synthetic_TEST_credential_never_real";
const ENV = { NOSHASHI_COMMERCIAL_LEDGER_REQUIRED: "true", NOSHASHI_ANKR_RPC_KEY: KEY };
const START = 1_798_600_000_000;
const hash = "a".repeat(64);
const fixture = (now = START, index = 109339000, n = 2) => ({result:{
  validated:true,ledger_index:index,ledger:{ledger_index:String(index),close_time:String(Math.floor((now-946684800000)/1000)-4),transactions:Array(n).fill(hash)},
  echoed_url:"https://rpc.ankr.com/xrp_mainnet/"+KEY,
}});
const response = data => Response.json(data);
afterEach(()=>vi.restoreAllMocks());

describe("bounded server-derived sample",()=>{
  it("returns only validated aggregate facts",()=>{
    const data=parseValidatedSummary(fixture(),START);
    expect(data).toEqual({schema:"noshashi-ledger-summary-v1",network:"XRPL",status:"sampled",source:"Ankr XRPL",ledgerIndex:109339000,transactionCount:2,closedAt:START-4000,sampledAt:START});
    expect(JSON.stringify(data)).not.toContain(KEY);
    expect(JSON.stringify(data)).not.toContain(hash);
    expect(isFreshSummary(data,START+20_000)).toBe(true);
    expect(isFreshSummary(data,START+20_001)).toBe(false);
  });
  it("labels the configured archive honestly, with no Ankr summary fallback", async()=>{
    const endpoint="https://s1.xrpl.stream/e/xm_live_mock_only_12345678901234567890";
    const env={...ENV,NOSHASHI_XRPL_STREAM_ENABLED:"true",NOSHASHI_XRPL_STREAM_ENDPOINT:endpoint};
    const f=vi.fn(async(url)=>{expect(url).toBe(endpoint);return response(fixture());});
    const read=createLedgerSummaryReader({fetcher:f,now:()=>START});
    const r=await read(env);
    expect(r.source).toBe("XRPL Stream");
    expect(isFreshSummary(r,START,"XRPL Stream")).toBe(true);
    expect(isFreshSummary(r,START)).toBe(false);
    expect((await read({...env,NOSHASHI_XRPL_STREAM_ENDPOINT:""})).status).toBe("unavailable");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("rejects unvalidated, mismatched, missing, bad transaction or expanded data",()=>{
    for(const change of [
      d=>delete d.result.validated,d=>d.result.validated=false,d=>d.result.ledger.closed=false,
      d=>d.result.ledger_index=12,d=>d.result.ledger.ledger_index="abc",d=>d.result.ledger.close_time=null,
      d=>delete d.result.ledger.transactions,d=>d.result.ledger.transactions=[{hash}],d=>d.result.ledger.transactions=["bad"],
      d=>d.result.ledger.transactions=Array(12001).fill(hash),d=>d.result.error="lgrNotFound",
    ]) {const d=fixture();change(d);expect(parseValidatedSummary(d,START)).toBeNull();}
    expect(parseValidatedSummary(fixture(START-100_000),START)).toBeNull();
    expect(parseValidatedSummary(fixture(START+60_000),START)).toBeNull();
    expect(parseValidatedSummary(fixture(START,109339000,0),START)?.transactionCount).toBe(0);
  });
  it("uses one authorized fetch, canonical fixed RPC, singleflight and bounded caching",async()=>{
    let now=START;
    const fetcher=vi.fn(async(url,init)=>{
      expect(url).toBe("https://rpc.ankr.com/xrp_mainnet/"+KEY);
      expect(init.redirect).toBe("manual");
      expect(JSON.parse(init.body)).toEqual({jsonrpc:"2.0",id:1,method:"ledger",params:[{ledger_index:"validated",transactions:true,expand:false}]});
      return response(fixture(now,109339000+(now>START?10:0)));
    });
    const read=createLedgerSummaryReader({fetcher,now:()=>now});
    for(const e of [{},{NOSHASHI_COMMERCIAL_LEDGER_REQUIRED:"true"},{NOSHASHI_ANKR_RPC_KEY:KEY}]) expect((await read(e)).status).toBe("unavailable");
    expect(fetcher).not.toHaveBeenCalled();
    const vals=await Promise.all([read(ENV),read(ENV),read(ENV)]);
    expect(vals.map(v=>v.status)).toEqual(["sampled","sampled","sampled"]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    now+=15_000;expect((await read(ENV)).ledgerIndex).toBe(109339000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    now+=6_000;expect((await read(ENV)).ledgerIndex).toBe(109339010);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("fails closed on redirect, upstream error, large body, and no fallback",async()=>{
    for(const bad of [new Response("",{status:302,headers:{location:"https://not-authorized.invalid"}}),
      new Response(KEY,{status:429}),new Response("x",{headers:{"content-length":"1500000"}}),
      response({result:{validated:false,foo:KEY}})]){
      let now=START;
      const fetcher=vi.fn(async()=>bad);
      const read=createLedgerSummaryReader({fetcher,now:()=>now});
      const result=await read(ENV);
      expect(result.status).toBe("unavailable");expect(JSON.stringify(result)).not.toContain(KEY);
      await read(ENV);now+=15_000;await read(ENV);
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });
  it("refuses regression and conflicts rather than showing stale last data",async()=>{
    let now=START;
    const fetcher=vi.fn().mockImplementationOnce(async()=>response(fixture(now,109339000))).mockImplementationOnce(async()=>response(fixture(now,109338999))).mockImplementationOnce(async()=>response(fixture(now,109339000,3)));
    const read=createLedgerSummaryReader({fetcher,now:()=>now});
    expect((await read(ENV)).status).toBe("sampled");
    now+=21_000;expect((await read(ENV)).status).toBe("unavailable");
    now+=21_000;expect((await read(ENV)).status).toBe("unavailable");
  });
  it("rejects non-GET, caller-supplied params, cross-site and unconfigured deployment before provider access",async()=>{
    const read=vi.fn();
    expect((await summaryResponse(new Request("https://noshashi.app/api/ledger-summary",{method:"POST"}),ENV,{read})).status).toBe(405);
    expect((await summaryResponse(new Request("https://noshashi.app/api/ledger-summary?method=account_info"),ENV,{read})).status).toBe(400);
    expect((await summaryResponse(new Request("https://noshashi.app/api/ledger-summary",{headers:{"Sec-Fetch-Site":"cross-site"}}),ENV,{read})).status).toBe(400);
    expect((await summaryResponse(new Request("https://noshashi.app/api/ledger-summary"),{},{read})).status).toBe(503);
    expect(read).not.toHaveBeenCalled();
  });
  it("uses a fixed cache key and shortens freshness on cache hit",async()=>{
    vi.spyOn(Date,"now").mockReturnValue(START);
    const saved=new Map();
    const cache={put:vi.fn(async(k,r)=>{saved.set(k.url,r.clone())}),match:vi.fn(async k=>saved.get(k.url)?.clone())};
    const read=vi.fn(async()=>parseValidatedSummary(fixture(),START));
    const request=new Request("https://noshashi.app/api/ledger-summary",{headers:{Cookie:"ignore=1",Authorization:"ignore"}});
    const r=await summaryResponse(request,ENV,{read,cache});expect(r.status).toBe(200);
    expect(cache.put.mock.calls[0][0].url).toBe("https://noshashi.app/api/ledger-summary");
    expect(cache.put.mock.calls[0][0].headers.has("Cookie")).toBe(false);
    vi.spyOn(Date,"now").mockReturnValue(START+15_000);
    const hit=await summaryResponse(request,ENV,{read,cache});
    expect(hit.headers.get("cache-control")).toContain("max-age=5");expect(read).toHaveBeenCalledTimes(1);
  });
  it("backs off shared failures but never caches them externally",async()=>{
    vi.spyOn(Date,"now").mockReturnValue(START);let stored;
    const cache={put:async(k,r)=>{stored=r.clone()},match:async()=>stored?.clone()};
    const read=vi.fn(async()=>({status:"unavailable"}));
    const req=new Request("https://noshashi.app/api/ledger-summary");
    const one=await summaryResponse(req,ENV,{read,cache});expect(one.status).toBe(503);expect(one.headers.get("Cache-Control")).toBe("no-store");
    const two=await summaryResponse(req,ENV,{read,cache});expect(two.status).toBe(503);expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("commercial site bundle guard",()=>{
  it("the scoped garden, desk and console assets contain no direct public ledger socket targets",async()=>{
    const { readFileSync } = await import("node:fs");
    for(const name of ["garden-field.js","intelligence.js","ledger-samples.mjs","console.js","desk-visuals.js"]){
      const source=readFileSync(new URL("../site/assets/"+name,import.meta.url),"utf8");
      expect(source,name).not.toMatch(/(?:wss:\/\/|https:\/\/)(?:xrplcluster\.com|s[12]\.ripple\.com)/);
    }
    const homepage=readFileSync(new URL("../templates/home.html",import.meta.url),"utf8");
    expect(homepage).toContain("Validated ledger sample /");
  });
});
