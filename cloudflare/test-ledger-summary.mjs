import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require=createRequire(process.env.MINIFLARE_PACKAGE_JSON??import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
const key="test_only_generated_credential_not_a_real_key";
const origin="https://www.noshashi.app";
let calls=[],checks=0;
async function run(bindings,fn,{valid=true,stale=false}={}){
  const opts=convertV4MiniflareOptions({workers:[{
    name:"summary-contract",modules:true,scriptPath:fileURLToPath(new URL("./worker.bundle.mjs",import.meta.url)),compatibilityDate:"2026-12-17",compatibilityFlags:["nodejs_compat"],
    bindings:{PRODUCTION_READY:"true",CHECKOUT_ENABLED:"false",...bindings},
    assets:{directory:fileURLToPath(new URL("../site",import.meta.url)),binding:"ASSETS",run_worker_first:true,assetConfig:{html_handling:"auto-trailing-slash",not_found_handling:"none"}},
    outboundService:async req=>{
      const u=new URL(req.url);assert.equal(u.origin,"https://rpc.ankr.com");assert.equal(u.pathname,"/xrp_mainnet/"+key);
      const body=await req.json();assert.deepEqual(body,{jsonrpc:"2.0",id:1,method:"ledger",params:[{ledger_index:"validated",transactions:true,expand:false}]});
      calls.push(body.method);
      return Response.json({result:{validated:valid,ledger_index:109339000,ledger:{ledger_index:"109339000",close_time:Math.floor((Date.now()-946684800000)/1000)-(stale?200:3),transactions:["a".repeat(64)]},echoed_url:req.url}});
    }
  }]});opts.workers[0].config.assets.hasUserWorker=true;opts.workers[0].config.assets.htmlHandling="auto-trailing-slash";opts.workers[0].config.assets.notFoundHandling="none";
  const mf=new Miniflare(opts);
  try { await fn((path,init={})=>mf.dispatchFetch(origin+path,{redirect:"manual",...init})); }
  finally{await mf.dispose()}
}
const configured={NOSHASHI_COMMERCIAL_LEDGER_REQUIRED:"true",NOSHASHI_ANKR_RPC_KEY:key};
await run({},async get=>{
  const r=await get("/api/ledger-summary");assert.equal(r.status,503);assert.equal((await r.json()).status,"unavailable");checks+=2;
  assert.equal((await get("/api/create-checkout-session")).status,503);checks++;
});
assert.equal(calls.length,0);checks++;
await run(configured,async get=>{
  assert.equal((await get("/api/ledger-summary?method=submit")).status,400);checks++;
  assert.equal((await get("/api/ledger-summary",{method:"POST"})).status,405);checks++;
  assert.equal((await get("/api/ledger-summary",{headers:{"Sec-Fetch-Site":"cross-site"}})).status,400);checks++;
  assert.equal(calls.length,0);checks++;
  const rs=await Promise.all([get("/api/ledger-summary"),get("/api/ledger-summary"),get("/api/ledger-summary")]);
  for(const r of rs){assert.equal(r.status,200);const d=await r.json();assert.equal(d.ledgerIndex,109339000);assert.equal(d.transactionCount,1);assert.equal(d.status,"sampled");assert.doesNotMatch(JSON.stringify(d),new RegExp(key));assert.doesNotMatch(JSON.stringify(d),/a{64}/);checks+=6;}
  assert.equal(calls.length,1);checks++;
  const another=await get("/api/ledger-summary");assert.equal(another.status,200);assert.equal(calls.length,1);checks+=2;
  const module=await get("/assets/ledger-samples.mjs");assert.equal(module.status,200);assert.match(module.headers.get("content-type"),/javascript/);assert.match(await module.text(),/\/api\/ledger-summary/);checks+=3;
  const home=await get("/");assert.equal(home.status,200);assert.doesNotMatch(home.headers.get("content-security-policy"),/xrplcluster\.com|s1\.ripple\.com|s2\.ripple\.com/);checks+=2;
  assert.equal((await get("/api/create-checkout-session")).status,503);checks++;
});
for(const flags of [{valid:false},{stale:true}])await run(configured,async get=>{
  const r=await get("/api/ledger-summary");assert.equal(r.status,503);assert.equal(r.headers.get("cache-control"),"no-store");assert.equal((await r.json()).status,"unavailable");checks+=3;
},flags);
assert.equal(calls.length,3);checks++;
console.log(JSON.stringify({checks,mockProviderCalls:calls.length,realOutbound:false}));
