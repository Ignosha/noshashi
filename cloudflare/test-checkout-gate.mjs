/* No network writes. The entire Stripe API is intercepted by Miniflare's
 * mock outbound service; synthetic "live-mode"-shaped IDs never leave it. */
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {PILOT} from "../api/_lib/pilot-order.js";
const require=createRequire(process.env.MINIFLARE_PACKAGE_JSON??import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
const calls=[];let checks=0;
const bindings={
  STRIPE_SECRET_KEY:"rk_live_MOCKONLY",STABLECOIN_SUBSCRIPTION_SECRET:"a".repeat(64),
  STABLECOIN_CARD_CHECKOUT:"true",PILOT_ORDERS_LIVE:"true",VERCEL_ENV:"production",
  PUBLIC_SITE_URL:"https://www.noshashi.app",STRIPE_PRO_PRICE_ID:"price_MOCK",
  NOSHASHI_COMMERCIAL_LEDGER_REQUIRED:"true",NOSHASHI_COMMERCIAL_LEDGER_VERIFIED:"true",NOSHASHI_ANKR_RPC_KEY:"mock_provider_12345678901234567890",
};
async function run(flags,fn,overrides={}){
  const opts=convertV4MiniflareOptions({workers:[{name:"checkout-gate",modules:true,scriptPath:fileURLToPath(new URL("./worker.bundle.mjs",import.meta.url)),compatibilityDate:"2026-12-17",compatibilityFlags:["nodejs_compat"],bindings:{...bindings,...flags,...overrides},outboundService:async req=>{
    const u=new URL(req.url);assert.equal(u.hostname,"api.stripe.com");
    assert.equal(req.headers.get("authorization"),"Bearer "+(overrides.STRIPE_SECRET_KEY??bindings.STRIPE_SECRET_KEY));calls.push([req.method,u.pathname]);
    if(req.method==="GET"&&u.pathname.startsWith("/v1/prices/"))return Response.json({active:true,livemode:true,currency:"usd",unit_amount:74900,recurring:{interval:"month",interval_count:1}});
    if(req.method==="POST"&&u.pathname==="/v1/checkout/sessions"){
      const data=new URLSearchParams(await req.text());
      assert.equal(data.get("metadata[product]"),"stablecoin_api");
      assert.equal(data.get("metadata[stablecoin_plan]"),"builder");
      assert.match(data.get("success_url"),/^https:\/\/www\.noshashi\.app\//);
      return Response.json({id:"cs_live_SYNTHETIC123456789",livemode:true,url:"https://checkout.stripe.com/c/pay/synthetic"});
    }
    if(req.method==="POST"&&u.pathname==="/v1/customers")return Response.json({id:"cus_MOCK",created:Math.floor(Date.now()/1000)});
    if(req.method==="POST"&&u.pathname==="/v1/invoices")return Response.json({id:"in_MOCK"});
    if(req.method==="POST"&&u.pathname==="/v1/invoiceitems")return Response.json({id:"ii_MOCK"});
    if(req.method==="POST"&&u.pathname==="/v1/invoices/in_MOCK/finalize")return Response.json({id:"in_MOCK",total:PILOT.amount,currency:"usd",hosted_invoice_url:"https://invoice.stripe.com/i/synthetic",number:"MOCK-1"});
    return Response.json({error:{code:"mock_unexpected_request"}},{status:400});
  }}]});
  const mf=new Miniflare(opts);const url="https://www.noshashi.app";
  const get=p=>mf.dispatchFetch(url+p,{redirect:"manual"});
  const post=(body,origin=url)=>mf.dispatchFetch(url+"/api/create-checkout-session",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json",Origin:origin},body:JSON.stringify(body),redirect:"manual"});
  try{await fn(get,post)}finally{await mf.dispose()}
}
const request={product:"stablecoin-api",plan:"builder"};
await run({PRODUCTION_READY:"false",CHECKOUT_ENABLED:"true"},async(get,post)=>{
  assert.equal((await post(request)).status,503);checks++;
  assert.equal((await get("/api/create-checkout-session?product=stablecoin-api")).status,503);checks++;
});
await run({PRODUCTION_READY:"true",CHECKOUT_ENABLED:"false"},async(get,post)=>{assert.equal((await post(request)).status,503);checks++;});
await run({PRODUCTION_READY:"true",CHECKOUT_ENABLED:"true"},async(get,post)=>{assert.equal((await post(request)).status,503);checks++;},{STRIPE_SECRET_KEY:"sk_live_MOCKONLY"});
await run({PRODUCTION_READY:"true",CHECKOUT_ENABLED:"true"},async(get,post)=>{assert.equal((await post(request)).status,503);checks++;},{NOSHASHI_COMMERCIAL_LEDGER_VERIFIED:"false"});
await run({PRODUCTION_READY:"true",CHECKOUT_ENABLED:"true"},async(get,post)=>{assert.equal((await post(request)).status,503);checks++;},{NOSHASHI_ANKR_RPC_KEY:""});
assert.equal(calls.length,0);checks++;
await run({PRODUCTION_READY:"true",CHECKOUT_ENABLED:"true"},async(get,post)=>{
  assert.equal((await post(request,"https://evil.example")).status,403);checks++;
  const cfg=await get("/api/create-checkout-session?product=stablecoin-api");assert.equal(cfg.status,200);assert.equal((await cfg.json()).cardCheckout,true);checks+=2;
  const invoiceCfg=await get("/api/create-checkout-session?product=pilot-order");assert.equal(invoiceCfg.status,200);assert.equal((await invoiceCfg.json()).mode,"live");checks+=2;
  const price=await get("/api/stripe-status");assert.equal(price.status,200);const report=await price.json();assert.equal(report.keyLooksValid,true);assert.equal(report.keyMode,"live");assert.equal(report.selfServeCheckout,false);checks+=4;
  assert.equal((await post({product:"stablecoin-api",plan:"forged"})).status,400);checks++;
  assert.equal((await post({product:"stablecoin-api",plan:"builder",sandbox:true})).status,503);checks++;
  const checkout=await post(request);assert.equal(checkout.status,200);assert.equal((await checkout.json()).url,"https://checkout.stripe.com/c/pay/synthetic");checks+=2;
  const pilot=await post({product:"pilot-order",mode:"live",company:"Synthetic Company",signer:"Synthetic Signer",email:"owner@example.invalid",order:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",started:Date.now(),version:PILOT.version,accepted:true});
  assert.equal(pilot.status,200);assert.equal((await pilot.json()).invoiceId,"in_MOCK");checks+=2;
});
assert.equal(calls.filter(x=>x[0]==="POST"&&x[1]==="/v1/checkout/sessions").length,1);
assert.equal(calls.filter(x=>x[0]==="POST"&&x[1]==="/v1/invoices/in_MOCK/finalize").length,1);checks+=2;
console.log(JSON.stringify({checks,mockStripeRequests:calls.length,liveStripeRequests:0}));
