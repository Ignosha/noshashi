import { test } from "vitest";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { handleSandboxEvidenceWebhook } from "../supabase/functions/_shared/evidenceSandboxWebhook.ts";
import { matchesEvidenceOrder } from "../supabase/functions/_shared/evidenceCheckout.ts";

const secret="whsec_fixture_only_not_a_real_secret";
const now=1798156800;
const projectUrl="https://xldnawlgjmevmlbcffna.supabase.co", cfg={projectUrl,enabled:true,signingSecret:secret};
const owner="ignoshabuild@gmail.com",issuer="rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const type="checkout.session.completed";
const fixture=(patch={},eventPatch={})=>({type,livemode:false,id:"evt_fixture",data:{object:{
  id:"cs_test_abcdefghijklmnopq",livemode:false,mode:"payment",status:"complete",payment_status:"paid",amount_total:75000,currency:"usd",created:now,
  customer_details:{email:owner},metadata:{product:"evidence_report",tier:"listing",issuers:issuer},...patch
}},...eventPatch});
function request(event,{secret:signingSecret=secret,time=now,method="POST",sign=true}={}){
  const raw=JSON.stringify(event);
  const mac=createHmac("sha256",signingSecret).update(time+"."+raw).digest("hex");
  const headers=sign?{"stripe-signature":"t="+time+",v1="+mac}:{};
  return new Request(projectUrl+"/functions/v1/noshashi-stripe-webhook",{method,headers,body:method==="POST"?raw:undefined});
}
test("staging receiver refuses wrong project, mode, signature, recipient, scope without creating DB client",async()=>{
  let clients=0;const noStore=()=>{clients++;throw Error("No DB access permitted")};
  const scenarios=[
    [request(fixture()),{...cfg,projectUrl:"https://production.example"},503],
    [request(fixture()),{...cfg,enabled:false},503],
    [request(fixture()),{...cfg,signingSecret:""},503],
    [request(fixture(),{method:"GET"}),cfg,405],
    [request(fixture(),{sign:false}),cfg,400],
    [request(fixture(),{secret:"whsec_wrong_fixture"}),cfg,400],
    [request(fixture(),{time:now-301}),cfg,400],
    [request(fixture({livemode:true,id:"cs_live_abcdefghijklmnopq"},{livemode:true})),cfg,400],
    [request(fixture({customer_details:{email:"not-owner@example.test"}})),cfg,400],
    [request(fixture({amount_total:75001})),cfg,400],
    [request(fixture({metadata:{product:"evidence_report",tier:"standard",issuers:issuer}})),cfg,400],
    [request(fixture({metadata:{product:"rippling_api",rippling_plan:"starter"},mode:"subscription"})),cfg,200],
    [request(fixture({payment_status:"unpaid"})),cfg,200],
    [request(fixture({payment_status:"unpaid"},{type:"checkout.session.async_payment_failed"})),cfg,200],
  ];
  for(const [req,config,status] of scenarios){assert.equal((await handleSandboxEvidenceWebhook(req,config,noStore,now)).status,status)}
  assert.equal(clients,0);
});
test("exact signed sandbox receipt, interrupted schedule, duplicate replay, conflict repair",async()=>{
  const orders=new Map(),deliveries=new Map();let clients=0,kick=0,interrupt=true;
  const store=()=>{clients++;return {
    async order(row){const prior=orders.get(row.stripe_session_id);if(prior&&!matchesEvidenceOrder(prior,row))throw Error("scope conflict");if(!prior)orders.set(row.stripe_session_id,row);return "fixture-order"},
    async deliveries(rows){if(interrupt){interrupt=false;throw Error("fixture interruption")};for(const row of rows)deliveries.set(row.order_id+":"+row.seq,row)},
    async kick(){kick++},
  }};
  const paid=fixture({}, {type:"checkout.session.async_payment_succeeded"});
  assert.equal((await handleSandboxEvidenceWebhook(request(paid),cfg,store,now)).status,500);
  assert.equal(orders.size,1);assert.equal(deliveries.size,0);
  assert.equal((await handleSandboxEvidenceWebhook(request(paid),cfg,store,now)).status,200);
  assert.equal((await handleSandboxEvidenceWebhook(request({...paid,id:"evt_replay"}),cfg,store,now)).status,200);
  assert.equal(orders.size,1);assert.equal(deliveries.size,1);assert.equal(kick,2);assert.equal(clients,3);
  assert.equal((await handleSandboxEvidenceWebhook(request(fixture({metadata:{product:"evidence_report",tier:"listing",issuers:issuer,organization:"changed"}}, {type:"checkout.session.async_payment_succeeded"})),cfg,store,now)).status,500);
  assert.equal(deliveries.size,1);assert.equal(kick,2);
});
