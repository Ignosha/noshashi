import { test } from "vitest";
import assert from "node:assert/strict";
import { deliverSandboxReport, SAFE_RETRY_MS } from "../supabase/functions/_shared/evidenceReportSandboxDelivery.ts";

const owner="ignoshabuild@gmail.com",deliveryId="c4b41001-2677-4a44-b649-32f0c9d88436",providerId="8072b304-712a-4d92-9437-569ddcb93365";
const initial=Date.parse("2026-12-26T00:00:00Z");
const request=JSON.stringify({from:"fixture@example.test",to:[owner],reply_to:owner,subject:"fixture report",
  attachments:[{filename:"a.pdf",content:"YQ=="},{filename:"b.pdf",content:"Yg=="},{filename:"c.json",content:"e30="}]});
const prepared={request_body:request,generated_at:new Date(initial).toISOString(),report_sha256:"A".repeat(64),ledger_indexes:{fixture:1}};
function fixture(){
  const rows=new Map(), provider=new Map(), calls=[], finalized=[];
  const store={
    async read(id){return rows.get(id)??null},
    async reserve(row){if(!rows.has(row.delivery_id))rows.set(row.delivery_id,{...row});return rows.get(row.delivery_id)},
    async accept(row,id){const next={...row,provider_id:id,state:"accepted",request_body:null};rows.set(row.delivery_id,next);return next},
    async finalize(row){if(!finalized.includes(row.delivery_id))finalized.push(row.delivery_id)},
    async review(row,id,reason){if (row?.state==="pending")rows.set(id,{...row,state:"needs_attention",request_body:null});calls.push({review:reason})}
  };
  let generated=0;
  const prepare=async()=>{generated++;return {...prepared}};
  const send=async(key,body)=>{
    calls.push({key,body});
    const prior=provider.get(key);
    if(prior){assert.equal(prior.body,body);return {status:200,id:prior.id}}
    provider.set(key,{body,id:providerId}); return {status:200,id:providerId};
  };
  return {rows,provider,calls,finalized,store,prepare,send,get generated(){return generated}};
}
const delivery={id:deliveryId,attempts:1,recipient:owner,providerContextSha256:"a".repeat(64)};

test("crash after provider accepted but before durable receipt: use same bytes and same key, then repair",async()=>{
  const x=fixture(),accept=x.store.accept;
  let fail=true;
  x.store.accept=async(...a)=>{if(fail){fail=false;throw Error("fixture DB crash")};return accept(...a)};
  await assert.rejects(deliverSandboxReport(delivery,x.store,x.prepare,x.send,()=>initial),/fixture DB crash/);
  assert.equal(x.provider.size,1);assert.equal(x.rows.get(deliveryId).state,"pending");assert.equal(x.finalized.length,0);
  assert.equal(await deliverSandboxReport({...delivery,attempts:2},x.store,x.prepare,x.send,()=>initial+3_600_000),"sent");
  assert.equal(x.generated,1);assert.equal(x.provider.size,1);assert.equal(x.calls[0].key,x.calls[1].key);assert.equal(x.calls[0].body,x.calls[1].body);
  assert.equal(x.rows.get(deliveryId).provider_id,providerId);assert.equal(x.rows.get(deliveryId).request_body,null);
  assert.equal(x.finalized.length,1);
});
test("crash after durable acceptance but before delivery status: repair without sending again",async()=>{
  const x=fixture(),finalize=x.store.finalize;let fail=true;
  x.store.finalize=async(...a)=>{if(fail){fail=false;throw Error("fixture finalization crash")};return finalize(...a)};
  await assert.rejects(deliverSandboxReport(delivery,x.store,x.prepare,x.send,()=>initial),/fixture finalization crash/);
  assert.equal(x.rows.get(deliveryId).state,"accepted");
  assert.equal(await deliverSandboxReport({...delivery,attempts:2},x.store,x.prepare,x.send,()=>initial+SAFE_RETRY_MS+1),"sent");
  assert.equal(x.calls.filter(c=>c.key).length,1);assert.equal(x.finalized.length,1);
});
test("provider window expired, conflicting bytes, or legacy attempt never auto-send",async()=>{
  const x=fixture();
  assert.equal(await deliverSandboxReport(delivery,x.store,x.prepare,async()=>{throw Error("unknown timeout")},()=>initial),"retry");
  assert.equal(await deliverSandboxReport({...delivery,attempts:2},x.store,x.prepare,x.send,()=>initial+SAFE_RETRY_MS),"needs_attention");
  assert.equal(x.provider.size,0);assert.equal(x.rows.get(deliveryId).request_body,null);
  const y=fixture();
  await deliverSandboxReport(delivery,y.store,y.prepare,async()=>{throw Error("unknown timeout")},()=>initial);
  y.rows.get(deliveryId).request_body=request.replace("fixture report","changed report");
  assert.equal(await deliverSandboxReport({...delivery,attempts:2},y.store,y.prepare,y.send,()=>initial+1),"needs_attention");
  assert.equal(y.provider.size,0);
  const z=fixture();
  assert.equal(await deliverSandboxReport({...delivery,attempts:2},z.store,z.prepare,z.send,()=>initial),"needs_attention");
  assert.equal(z.generated,0);assert.equal(z.provider.size,0);
});
test("sandbox-only owner and attachments required; provider conflict must not create a new attempt",async()=>{
  const x=fixture();
  await assert.rejects(deliverSandboxReport({...delivery,recipient:"someone@example.test"},x.store,x.prepare,x.send,()=>initial),/not authorized/);
  assert.equal(x.generated,0);
  assert.equal(await deliverSandboxReport(delivery,x.store,async()=>({...prepared,request_body:JSON.stringify({to:[owner]})}),x.send,()=>initial),"needs_attention");
  assert.equal(x.provider.size,0);
  const y=fixture();
  assert.equal(await deliverSandboxReport(delivery,y.store,y.prepare,async()=>({status:409,code:"invalid_idempotent_request"}),()=>initial),"needs_attention");
  assert.equal(y.rows.get(deliveryId).request_body,null);assert.equal(y.rows.get(deliveryId).state,"needs_attention");
});

test("credential namespace change after uncertain send fails closed",async()=>{
  const x=fixture();
  await deliverSandboxReport(delivery,x.store,x.prepare,async()=>{throw Error("unknown timeout")},()=>initial);
  assert.equal(await deliverSandboxReport({...delivery,attempts:2,providerContextSha256:"b".repeat(64)},x.store,x.prepare,x.send,()=>initial+1),"needs_attention");
  assert.equal(x.provider.size,0);assert.equal(x.rows.get(deliveryId).request_body,null);
});
