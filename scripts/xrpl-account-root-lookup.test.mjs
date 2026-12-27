import { spawnSync } from "node:child_process";
import {test} from "node:test";
import assert from "node:assert/strict";
import {lookupPinnedAccountRoot} from "./xrpl-account-root-lookup.mjs";
import {UPSTREAMS} from "./autopsy-gateway.mjs";
const account="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY",ledgerHash="B".repeat(64);
const request={account,ledgerHash};
const mock=(flags=0,hash=ledgerHash)=>({
 ok:true,headers:{get:()=>null},
 body:(async function*(){yield Buffer.from(JSON.stringify({result:{
 validated:true,ledger_index:100,ledger_hash:hash,account_data:{
 LedgerEntryType:"AccountRoot",Account:account,Flags:flags,
 }}}));})(),
});
test("queries both trusted providers using pinned hash and no signing",async()=>{
 const urls=[];const fetchFn=async(url,options)=>{
  urls.push(url);assert.equal(options.method,"POST");
  assert.equal(options.redirect,"error");
  const req=JSON.parse(options.body);
  assert.equal(req.method,"account_info");
  assert.equal(req.params[0].ledger_hash,ledgerHash);
  assert.equal(req.params[0].account,account);
  assert.equal(req.params[0].strict,undefined);
  return mock(0x00020000);
 };
 const r=await lookupPinnedAccountRoot(request,{fetchFn});
 assert.equal(r.status,"CORROBORATED");
 assert.equal(r.requireDestinationTag,true);
 assert.deepEqual(urls,UPSTREAMS.map(s=>s.url));
});
test("provider disagreement returns UNKNOWN",async()=>{
 let n=0;const r=await lookupPinnedAccountRoot(request,{
 fetchFn:async()=>mock(n++===0?0:0x00020000)});
 assert.equal(r.status,"UNKNOWN");
 assert.deepEqual(r.reasonCodes,["ACCOUNT_ROOT_PROVIDER_DISAGREEMENT"]);
});
test("missing provider or wrong ledger returns UNKNOWN",async()=>{
 const r=await lookupPinnedAccountRoot(request,{
 fetchFn:async(url)=>url===UPSTREAMS[0].url?mock():Promise.reject(Error("offline"))});
 assert.deepEqual(r.reasonCodes,["PINNED_ACCOUNT_EVIDENCE_UNAVAILABLE"]);
 const mismatch=await lookupPinnedAccountRoot(request,{fetchFn:async()=>mock(0,"C".repeat(64))});
 assert.deepEqual(mismatch.reasonCodes,["PINNED_ACCOUNT_EVIDENCE_UNAVAILABLE"]);
});
test("rejects untrusted servers and invalid request",async()=>{
 const invalid=await lookupPinnedAccountRoot({...request,ledgerHash:"not-a-hash"});
 assert.deepEqual(invalid.reasonCodes,["INVALID_PINNED_REQUEST"]);
 const servers=[UPSTREAMS[0],{name:"Untrusted",url:"https://example.com"}];
 const r=await lookupPinnedAccountRoot(request,{servers,fetchFn:async()=>{throw Error("should not fetch")}});
 assert.deepEqual(r.reasonCodes,["INDEPENDENT_SOURCES_NOT_CONFIGURED"]);
});
test("rejects oversized upstream bodies",async()=>{
 const r=await lookupPinnedAccountRoot(request,{fetchFn:async()=>({
 ok:true,headers:{get:()=>String(1024*1024+1)},body:(async function*(){})(),
 })});
 assert.deepEqual(r.reasonCodes,["PINNED_ACCOUNT_EVIDENCE_UNAVAILABLE"]);
});

test("diagnostics distinguish provider failure from invalid ledger evidence",async()=>{
 const r=await lookupPinnedAccountRoot(request,{
  fetchFn:async url=>url===UPSTREAMS[0].url?mock(0,"C".repeat(64)):Promise.reject(Error("offline"))});
 assert.deepEqual(r.providerDiagnostics.map(x=>x.reasonCodes[0]),
  ["PINNED_LEDGER_UNVERIFIED","PROVIDER_REQUEST_FAILED"]);
 assert.equal(r.status,"UNKNOWN");
});

test("malformed AccountRoot upstream metadata and missing body fail closed",async()=>{
 for(const response of [
  null,
  {ok:true,headers:{get:()=>"-1"},body:(async function*(){yield Buffer.from("{}");})()},
  {ok:true,headers:{get:()=>"invalid"},body:(async function*(){yield Buffer.from("{}");})()},
  {ok:true,headers:{get:()=>null},body:null},
 ]){
  const r=await lookupPinnedAccountRoot(request,{fetchFn:async()=>response});
  assert.equal(r.status,"UNKNOWN");
  assert.deepEqual(r.reasonCodes,["PINNED_ACCOUNT_EVIDENCE_UNAVAILABLE"]);
  assert.deepEqual(r.providerDiagnostics.map(x=>x.reasonCodes[0]),
   ["PROVIDER_REQUEST_FAILED","PROVIDER_REQUEST_FAILED"]);
 }
});

test("strict freeze diagnostic passes only for matching pinned positive responses", () => {
 for (const [left, right, expectedStatus, expectedExit] of [
  [0x00400000, 0x00400000, "CORROBORATED", 0],
  [0, 0, "CORROBORATED", 1],
  [0x00400000, 0, "UNKNOWN", 1],
 ]) {
  const preload = `
   const flags = ${JSON.stringify([left, right])};
   globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    if (request.method !== "account_info" ||
        request.params[0].ledger_hash !== ${JSON.stringify(ledgerHash)}) {
      throw new Error("Expected a pinned account_info request");
    }
    return new Response(JSON.stringify({ result: {
      validated: true, ledger_index: 100, ledger_hash: ${JSON.stringify(ledgerHash)},
      account_data: { LedgerEntryType: "AccountRoot", Account: ${JSON.stringify(account)},
        Flags: flags.shift() },
    }}));
   };
  `;
  const run = spawnSync(process.execPath, [
   "--import", "data:text/javascript;base64," + Buffer.from(preload).toString("base64"),
   new URL("./xrpl-account-root-live-diagnostic.mjs", import.meta.url).pathname,
  ], { env: { ...process.env, NOSHASHI_FREEZE_ACCOUNT: account,
   NOSHASHI_FREEZE_LEDGER_HASH: ledgerHash }, encoding: "utf8", timeout: 5000 });
  assert.equal(run.error, undefined);
  assert.equal(run.status, expectedExit, run.stdout + run.stderr);
  const result = JSON.parse(run.stdout.slice(0, run.stdout.lastIndexOf("}") + 1));
  assert.equal(result.status, expectedStatus);
  assert.equal(result.ledgerHash, ledgerHash);
  assert.equal(result.ledgerIndex, expectedStatus === "CORROBORATED" ? 100 : null);
  assert.equal(result.globalFreeze, expectedStatus === "CORROBORATED" ? left !== 0 : null);
  assert.equal(result.requireAuth, expectedStatus === "CORROBORATED" ? false : null);
 }
});

test("rejects array-wrapped identifiers before contacting providers",async()=>{
 let calls=0;
 const fetchFn=async()=>{calls++;throw Error("unexpected request");};
 for(const field of ['account', 'ledgerHash']){
  const result=await lookupPinnedAccountRoot({...request,[field]:[request[field]]},{fetchFn});
  assert.equal(result.status,"UNKNOWN");
  assert.deepEqual(result.reasonCodes,["INVALID_PINNED_REQUEST"]);
 }
 assert.equal(calls,0);
});
