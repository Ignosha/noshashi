/* Hosted adapter integration contract, all provider traffic mocked. */
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const require=createRequire(process.env.MINIFLARE_PACKAGE_JSON??import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
const key="synthetic_provider_key_only_12345";
const issuer="rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const calls=[];
const main="https://www.noshashi.app";
const path="/api/authority?issuer="+issuer;
let checks=0;
async function run(bindings,fn){
 const opts=convertV4MiniflareOptions({workers:[{name:"commercial-check",modules:true,scriptPath:fileURLToPath(new URL("./worker.bundle.mjs",import.meta.url)),compatibilityDate:"2026-12-17",compatibilityFlags:["nodejs_compat"],bindings:{PRODUCTION_READY:"true",CHECKOUT_ENABLED:"false",...bindings},assets:{directory:fileURLToPath(new URL("../site",import.meta.url)),binding:"ASSETS",run_worker_first:true,assetConfig:{html_handling:"auto-trailing-slash",not_found_handling:"none"}},outboundService:async req=>{
  const u=new URL(req.url);assert.equal(u.hostname,"rpc.ankr.com");assert.equal(u.pathname,"/xrp_mainnet/"+key);
  const b=await req.json();assert.equal(b.method,"account_info");assert.equal(b.jsonrpc,"2.0");
  calls.push(b.method);
  return Response.json({result:{validated:true,ledger_index:108049990,account_data:{Account:issuer,Flags:0},signer_lists:[],provider_link:req.url}});
 }}]});opts.workers[0].config.assets.hasUserWorker=true;opts.workers[0].config.assets.htmlHandling="auto-trailing-slash";opts.workers[0].config.assets.notFoundHandling="none";
 const mf=new Miniflare(opts);try{await fn(p=>mf.dispatchFetch(main+p,{redirect:"manual"}))}finally{await mf.dispose()}
}
await run({},async get=>{const r=await get(path);assert.equal(r.status,503);checks++;});
await run({NOSHASHI_COMMERCIAL_LEDGER_REQUIRED:"true"},async get=>{
 const r=await get(path);const v=await r.json();assert.ok(r.status===503||v.unreadable?.length>0);checks++;
 const home=await get("/");assert.equal(home.status,200);assert.doesNotMatch(home.headers.get("content-security-policy"),/xrplcluster\.com|s1\.ripple\.com|s2\.ripple\.com/);checks+=2;
});
assert.equal(calls.length,0);checks++;
await run({NOSHASHI_COMMERCIAL_LEDGER_REQUIRED:"true",NOSHASHI_ANKR_RPC_KEY:key},async get=>{
 const r=await get(path);assert.equal(r.status,200);const v=await r.json();assert.equal(v.ledgerIndex,108049990);assert.doesNotMatch(JSON.stringify(v),new RegExp(key));checks+=3;
 assert.equal((await get("/api/create-checkout-session")).status,503);checks++;
});
assert.deepEqual(calls,["account_info"]);checks++;
console.log(JSON.stringify({checks,mockProviderCalls:calls.length,realOutbound:false}));
