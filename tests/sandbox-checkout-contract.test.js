import { test } from "vitest";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import handler, { sandboxCheckoutOrigin } from "../api/create-checkout-session.js";
import { handleEvidenceCheckout, isLiveStripeEvent, matchesEvidenceOrder, verifyStripeWebhookSignature } from "../supabase/functions/_shared/evidenceCheckout.ts";

const host="noshashi-synthetic-preview.vercel.app", origin="https://"+host;
const fakeKey="sk_test_MockOnly123456", fakeSecret="a".repeat(64);
const env={ VERCEL_ENV:"preview", VERCEL_URL:host, STRIPE_SECRET_KEY:fakeKey,
  NOSHASHI_ISOLATED_STRIPE_TEST_KEY:fakeKey, EVIDENCE_LISTING_CHECKOUT:"test", RIPPLING_CONSOLE_CHECKOUT:"test",
  RIPPLING_CARD_CHECKOUT:"true", RIPPLING_SUBSCRIPTION_SECRET:fakeSecret,
  NOSHASHI_ISOLATED_RIPPLING_SECRET:fakeSecret, SELF_SERVE_CHECKOUT:"false" };
const sessionId="cs_test_abcdefghijklmnopq", subId="sub_1234567890";
const issuer="rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const listing={product:"listing-review-checkout",tier:"listing",sandbox:true,issuers:issuer,amount:1};
const consoleOrder={product:"rippling-api",from:"console",plan:"starter",sandbox:true,amount:1};

function response(){
  return {code:0,body:null,headers:{},setHeader(k,v){this.headers[k]=v},status(code){this.code=code;return this},json(body){this.body=body;return this},redirect(){throw Error("Unexpected redirect")}};
}
let counter=1;
function req(body, overrides={}){
  return {method:"POST",headers:{accept:"application/json",host,origin,"x-forwarded-for":"192.0.2."+(counter++)},body,...overrides};
}
async function withEnvironment(fn){
  const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  const realFetch=globalThis.fetch;
  Object.assign(process.env,env);
  try { return await fn(); }
  finally {
    for(const [k,v] of Object.entries(previous)) { if(v===undefined) delete process.env[k]; else process.env[k]=v; }
    globalThis.fetch=realFetch;
  }
}
test("preview gates stay disabled in production, unset, and mismatched accounts",()=>{
  assert.equal(sandboxCheckoutOrigin("listing",env),origin);
  assert.equal(sandboxCheckoutOrigin("console",env),origin);
  for(const patch of [{VERCEL_ENV:"production"},{STRIPE_SECRET_KEY:"sk_live_MockOnly"},{NOSHASHI_ISOLATED_STRIPE_TEST_KEY:"rk_test_Other"},{VERCEL_URL:"www.noshashi.app"}]) {
    assert.equal(sandboxCheckoutOrigin("listing",{...env,...patch}),null);
    assert.equal(sandboxCheckoutOrigin("console",{...env,...patch}),null);
  }
  assert.equal(sandboxCheckoutOrigin("listing",{...env,EVIDENCE_LISTING_CHECKOUT:"live"}),null);
  assert.equal(sandboxCheckoutOrigin("console",{...env,RIPPLING_CONSOLE_CHECKOUT:"false"}),null);
  assert.equal(sandboxCheckoutOrigin("console",{...env,NOSHASHI_ISOLATED_RIPPLING_SECRET:"b".repeat(64)}),null);
});
test("actual HTTP handler refuses production, wrong origin or live return without provider calls",()=>withEnvironment(async()=>{
  let calls=0;globalThis.fetch=async()=>{calls++;throw Error("No provider calls permitted")};
  process.env.VERCEL_ENV="production";
  for(const b of [listing,consoleOrder,{product:"rippling-key-claim",from:"console",sandbox:true,sessionId}]) {
    const r=response();await handler(req(b),r); assert.equal(r.code,503);
  }
  const toggle=response();await handler(req(null,{method:"GET",query:{product:"rippling-api",from:"console"}}),toggle);
  assert.deepEqual(toggle.body,{cardCheckout:false,sandboxCheckout:false,plans:[]});
  process.env.VERCEL_ENV="preview";
  const wrong=response();await handler(req(listing,{headers:{accept:"application/json",host,origin:"https://example.org","x-forwarded-for":"198.51.100.1"}}),wrong);assert.equal(wrong.code,503);
  const wrongTier=response();await handler(req({...listing,tier:"standard"}),wrongTier);assert.equal(wrongTier.code,400);
  const liveClaim=response();await handler(req({product:"rippling-key-claim",from:"console",sandbox:true,sessionId:"cs_live_abcdefghijklmnopq"}),liveClaim);assert.equal(liveClaim.code,403);
  assert.equal(calls,0);
}));
test("real Listing handler produces only fixed-price preview checkout and rejects live provider response",()=>withEnvironment(async()=>{
  let calls=[];
  globalThis.fetch=async (url,opts)=>{
    calls.push({url,opts});
    return {ok:true,json:async()=>({url:"https://checkout.stripe.com/c/pay/cs_test_abcdefghijklmnopq",id:sessionId,livemode:false})};
  };
  const r=response();await handler(req(listing),r);
  assert.equal(r.code,200);assert.equal(calls.length,1);
  const {url,opts}=calls[0];assert.equal(url,"https://api.stripe.com/v1/checkout/sessions");
  assert.equal(opts.headers.Authorization,"Bearer "+fakeKey);
  assert.equal(opts.headers["Stripe-Version"],"2026-12-16.endive");
  assert.match(opts.body.get("integration_identifier"),/^noshashi_preview_[a-z]{8}$/);
  assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),"75000");
  assert.equal(opts.body.get("metadata[tier]"),"listing");
  assert.equal(opts.body.get("allow_promotion_codes"),"false");
  assert.equal(opts.body.has("invoice_creation[enabled]"),false);
  assert.equal(opts.body.get("success_url"),origin+"/evidence-report/?tier=listing&sandbox=returned");
  globalThis.fetch=async()=>({ok:true,json:async()=>({url:"https://checkout.stripe.com/c/pay/cs_live_abcdefghijklmnopq",id:"cs_live_abcdefghijklmnopq",livemode:true})});
  const bad=response();await handler(req(listing),bad); assert.equal(bad.code,502);
}));
test("real Console handler uses server plan, test-only response and stable test claim",()=>withEnvironment(async()=>{
  const calls=[];
  const sub={id:subId,livemode:false,status:"active",latest_invoice:{status:"paid"},metadata:{product:"rippling_api",rippling_plan:"starter"}};
  const paid={id:sessionId,livemode:false,status:"complete",payment_status:"paid",mode:"subscription",metadata:{product:"rippling_api",rippling_plan:"starter"},subscription:sub};
  globalThis.fetch=async(url,opts)=>{
    calls.push({url,opts});
    return {ok:true,json:async()=>opts.method==="POST"?{url:"https://checkout.stripe.com/c/pay/"+sessionId,id:sessionId,livemode:false}:paid};
  };
  const r=response();await handler(req(consoleOrder),r);assert.equal(r.code,200);
  assert.equal(calls[0].opts.body.get("line_items[0][price_data][unit_amount]"),"29900");
  assert.equal(calls[0].opts.body.has("payment_method_types[0]"),false);
  assert.equal(calls[0].opts.body.get("success_url"),origin+"/console/?checkout=submitted#claim={CHECKOUT_SESSION_ID}");
  const claim={product:"rippling-key-claim",from:"console",sandbox:true,sessionId};
  const a=response(),b=response();await handler(req(claim),a);await handler(req(claim),b);
  assert.equal(a.code,200);assert.match(a.body.key,/^nsh_rip_sub_sub_/);assert.deepEqual(a.body,b.body);
  globalThis.fetch=async()=>({ok:true,json:async()=>({...paid,payment_status:"unpaid"})});
  const unpaid=response();await handler(req(claim),unpaid);assert.equal(unpaid.code,403);
}));
function event(kind="checkout.session.completed",overrides={}){
  return {id:"evt_MockOnly123",livemode:false,type:kind,data:{object:{
    id:sessionId,livemode:false,mode:"payment",status:"complete",payment_status:"paid",amount_total:75000,currency:"usd",created:1798156800,
    customer_details:{email:"fixture@example.test"},metadata:{product:"evidence_report",tier:"listing",issuers:issuer},...overrides
  }}};
}
test("signed Checkout contract: raw payload verified; test event refused by live receiver",async()=>{
  const e=event(),raw=JSON.stringify(e),secret="whsec_fixture_only",now=1798156800;
  const mac=createHmac("sha256",secret).update(now+"."+raw).digest("hex");
  const header="t="+now+",v1="+mac;
  assert.equal(await verifyStripeWebhookSignature(raw,header,secret,now),true);
  assert.equal(await verifyStripeWebhookSignature(raw+" ",header,secret,now),false);
  assert.equal(await verifyStripeWebhookSignature(raw,header,secret,now+301),false);
  assert.equal(await verifyStripeWebhookSignature(raw,"t="+now+",v1="+"0".repeat(64)+",v1="+mac,secret,now),true);
  assert.equal(isLiveStripeEvent(e),false);
  assert.equal(isLiveStripeEvent({livemode:true}),true);
});
test("actual report dispatcher waits for paid async event and repairs/replays unique order and schedule",async()=>{
  const orders=new Map(), deliveries=new Map();let kickCalls=0,failFirst=true;
  const store={
    async order(row){const prior=orders.get(row.stripe_session_id);if(prior&&!matchesEvidenceOrder(prior,row))throw Error("Conflicting replay");if(!prior)orders.set(row.stripe_session_id,row);return "order-1"},
    async deliveries(rows){if(failFirst){failFirst=false;throw Error("fixture interruption")};for(const row of rows)deliveries.set(row.order_id+":"+row.seq,row)},
    async kick(){kickCalls++}
  };
  assert.equal(await handleEvidenceCheckout(event("checkout.session.completed",{payment_status:"unpaid"}),store),"waiting");
  assert.equal(await handleEvidenceCheckout(event("checkout.session.async_payment_failed",{payment_status:"unpaid"}),store),"failed");
  for(const bad of [{amount_total:1},{currency:"eur"},{amount_total:"75000"},{livemode:true},{metadata:{product:"evidence_report",tier:"verified",issuers:issuer}},{metadata:{product:"evidence_report",tier:"listing",issuers:""}}]){
    assert.equal(await handleEvidenceCheckout(event("checkout.session.async_payment_succeeded",bad),store),"invalid");
  }
  assert.equal(orders.size,0);
  const paid=event("checkout.session.async_payment_succeeded");
  await assert.rejects(handleEvidenceCheckout(paid,store),/interruption/);
  assert.equal(orders.size,1);assert.equal(deliveries.size,0);
  assert.equal(await handleEvidenceCheckout(paid,store),"recorded");
  assert.equal(await handleEvidenceCheckout({...paid,id:"evt_MockReplay456"},store),"recorded");
  assert.equal(orders.size,1);assert.equal(deliveries.size,1);assert.equal(kickCalls,2);
  await assert.rejects(handleEvidenceCheckout(event("checkout.session.async_payment_succeeded",{amount_total:750000,metadata:{product:"evidence_report",tier:"quarterly",issuers:issuer}}),store),/Conflicting replay/);
  assert.equal(deliveries.size,1);assert.equal(kickCalls,2);
});

test("existing marketplace checkout routes remain independent of preview controls",()=>withEnvironment(async()=>{
  let calls=[];
  globalThis.fetch=async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>({url:"https://checkout.stripe.com/c/pay/"+sessionId,id:sessionId,livemode:false})}};
  const status=response();await handler(req(null,{method:"GET",query:{product:"rippling-api"}}),status);assert.deepEqual(status.body,{cardCheckout:false,sandboxCheckout:true});
  const r=response();await handler(req({product:"rippling-api",plan:"starter",sandbox:true}),r);
  assert.equal(r.code,200);assert.equal(calls.length,1);
  assert.equal(calls[0].opts.body.get("success_url"),origin+"/marketplace/?checkout=submitted#claim={CHECKOUT_SESSION_ID}");
  assert.equal(calls[0].opts.body.get("payment_method_types[0]"),"card");
  const report=response();await handler(req({...listing,product:"evidence-report"}),report);assert.equal(report.code,503);assert.equal(calls.length,1);
}));
test("live async paid report events remain gated and unrelated events never enter evidence store",async()=>{
  const writes=[];const store={async order(row){writes.push(row);return "order-1"},async deliveries(rows){writes.push(rows)},async kick(){writes.push("kick")}};
  const liveEvent=(kind,patch={})=>({...event(kind,{id:"cs_live_abcdefghijklmnopq",livemode:true,...patch}),livemode:true});
  assert.equal(await handleEvidenceCheckout(liveEvent("checkout.session.async_payment_succeeded"),store),"gated");
  assert.equal(await handleEvidenceCheckout(liveEvent("checkout.session.completed",{payment_status:"unpaid"}),store),"waiting");
  assert.equal(await handleEvidenceCheckout(liveEvent("checkout.session.completed",{amount_total:1}),store),"invalid");
  assert.equal(await handleEvidenceCheckout(liveEvent("checkout.session.completed",{metadata:{product:"rippling_api",rippling_plan:"starter"}}),store),"other");
  assert.deepEqual(writes,[]);
  assert.equal(await handleEvidenceCheckout(liveEvent("checkout.session.completed"),store),"recorded");
  assert.equal(writes[0].stripe_session_id,"cs_live_abcdefghijklmnopq");assert.equal(writes.length,3);
});
