import { test } from "node:test";
import assert from "node:assert/strict";
import { createAutopsyGateway, corroborateAutopsy, parseValidatedTx, validRequest } from "./autopsy-gateway.mjs";

const HASH = "A".repeat(64);
const LEDGER_HASH = "B".repeat(64);
const SECRET = "local-developer-only-secret-key-with-32-chars";
const raw = (code = "tesSUCCESS", overrides = {}) => ({
  result: { ...(Object.hasOwn(overrides,"tx_json") ? {} : {TransactionType:"AccountSet"}),
    hash: HASH, validated: true, ledger_index: 123456,
    ledger_hash: LEDGER_HASH, meta: { TransactionResult: code }, ...overrides },
});
const fakeResponse = value => ({
  ok: true, headers: { get: () => null },
  body: (async function* () { yield Buffer.from(JSON.stringify(value)); })(),
});
const known = (url, options) => Promise.resolve(fakeResponse(raw()));
const twoServers = [
  {name:"providerA", url:"https://example-a.invalid"},
  {name:"providerB", url:"https://example-b.invalid"},
];
test("validates exact request schema", () => {
  assert.equal(validRequest({ network:"xrpl-mainnet", hash:HASH }),true);
  assert.equal(validRequest({ network:"xrpl-mainnet", hash:HASH, url:"http://127.0.0.1" }),false);
  assert.equal(validRequest({ network:"testnet", hash:HASH }),false);
  assert.equal(validRequest({ network:"xrpl-mainnet", hash:"not-a-hash" }),false);
});
test("rejects unvalidated, mismatched and non-tec final outcomes", () => {
  assert.equal(parseValidatedTx(raw("tesSUCCESS", {validated:false}),HASH),null);
  assert.equal(parseValidatedTx(raw("tesSUCCESS", {hash:"C".repeat(64)}),HASH),null);
  assert.equal(parseValidatedTx(raw("terRETRY"),HASH),null);
  assert.equal(parseValidatedTx(raw("tesSUCCESS", {ledger_hash:undefined}),HASH),null);
});
test("corroboration requires two agreeing independent reports", async () => {
  const got = await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:known});
  assert.equal(got.status,"VERIFIED_FACT");
  assert.equal(got.disposition,"SUCCESS");
  assert.equal(got.ledgerHash,LEDGER_HASH);
  assert.deepEqual(got.evidenceSources,["providerA","providerB"]);
  assert.equal(got.simulated,false);
});
test("one upstream unavailable yields UNKNOWN, never FAILED", async () => {
  let i = 0;
  const fetchFn = async () => i++ === 0 ? fakeResponse(raw()) : Promise.reject(Error("offline"));
  const got = await corroborateAutopsy(HASH,{servers:twoServers,fetchFn});
  assert.equal(got.status,"UNKNOWN");
  assert.equal(got.disposition,"UNKNOWN");
  assert.deepEqual(got.reasonCodes,["INDEPENDENT_EVIDENCE_UNAVAILABLE"]);
});
test("conflicting verified ledgers yield UNKNOWN", async () => {
  let i = 0;
  const fetchFn = async () => fakeResponse(raw("tesSUCCESS",{ledger_hash:i++ === 0 ? LEDGER_HASH : "C".repeat(64)}));
  const got = await corroborateAutopsy(HASH,{servers:twoServers,fetchFn});
  assert.equal(got.status,"UNKNOWN");
  assert.deepEqual(got.reasonCodes,["UPSTREAM_EVIDENCE_DISAGREEMENT"]);
});
test("fee-only tec result is not a successful transfer", async () => {
  const fetchFn = async () => fakeResponse(raw("tecNO_DST"));
  const got = await corroborateAutopsy(HASH,{servers:twoServers,fetchFn});
  assert.equal(got.disposition,"FAILED");
  assert.deepEqual(got.reasonCodes,["tecNO_DST"]);
});
test("gateway authenticates, validates inputs and throttles", async () => {
  const gateway = createAutopsyGateway({
    apiKey: SECRET, limit: 5, lookup: async hash => ({ hash, status:"UNKNOWN", simulated:false }),
  });
  await new Promise(resolve=>gateway.listen(0,"127.0.0.1",resolve));
  try {
    const base = "http://127.0.0.1:" + gateway.address().port;
    const post = (key, data) => fetch(base+"/v1/xrpl/transactions/autopsy",{
      method:"POST", headers: {
        "authorization": "Bearer "+key, "content-type":"application/json",
      }, body:JSON.stringify(data),
    });
    assert.equal((await post("wrong", {hash:HASH,network:"xrpl-mainnet"})).status,401);
    assert.equal((await post(SECRET, {hash:"bad",network:"xrpl-mainnet"})).status,400);
    const ok = await post(SECRET,{hash:HASH,network:"xrpl-mainnet"});
    assert.equal(ok.status,200);
    assert.equal((await ok.json()).status,"UNKNOWN");
    assert.equal((await post(SECRET,{hash:HASH,network:"xrpl-mainnet"})).status,200);
    assert.equal((await post(SECRET,{hash:HASH,network:"xrpl-mainnet"})).status,200);
    assert.equal((await post(SECRET,{hash:HASH,network:"xrpl-mainnet"})).status,429);
  } finally {
    await new Promise((resolve,reject)=>gateway.close(err=>err?reject(err):resolve()));
  }
});
test("no local gateway can run with a missing/short secret", () => {
  assert.throws(() => createAutopsyGateway({apiKey:"short"}),/32/);
});

test("payment destination must agree across providers",async()=>{
 const destination="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
 const other="r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
 const response=d=>fakeResponse(raw("tesSUCCESS",{tx_json:{TransactionType:"Payment",Account:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59",Destination:d},meta:{TransactionResult:"tesSUCCESS",delivered_amount:"42"}}));
 const good=await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async()=>response(destination)});
 assert.equal(good.paymentDestination,destination);
 const bad=await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async url=>response(url===twoServers[0].url?destination:other)});
 assert.equal(bad.status,"UNKNOWN");
 assert.deepEqual(bad.reasonCodes,["UPSTREAM_EVIDENCE_DISAGREEMENT"]);
});

test("delivered issued asset identity requires matching provider metadata",async()=>{
 const destination="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
 const issuer="r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
 const response=(delivered,code="tesSUCCESS")=>fakeResponse(raw(code,{
  tx_json:{TransactionType:"Payment",Account:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59",Destination:destination,DeliverMax:{issuer,currency:"EUR",value:"100"}},
  meta:{TransactionResult:code,delivered_amount:delivered}}));
 const asset={issuer,currency:"USD",value:"10"};
 const good=await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async()=>response(asset)});
 assert.deepEqual(good.paymentAsset,{issuer,currency:"USD"});
 const bad=await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async url=>response(url===twoServers[0].url?asset:{...asset,currency:"EUR"})});
 assert.equal(bad.status,"UNKNOWN");
 for(const delivered of ["unavailable","1000",undefined,{issuer,currency:123}]){
  const r=await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async()=>response(delivered)});
  if (delivered === "1000") assert.equal(r.paymentAsset,null);
  else assert.equal(r.status,"UNKNOWN");
 }
 const failed=await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async()=>response(asset,"tecNO_DST")});
 assert.equal(failed.status,"UNKNOWN");
});

test("corroborates exact delivered quantities from metadata only", async () => {
  const issuer = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
  const issued = value => ({issuer, currency:"USD", value});
  const read = (left, right = left, code = "tesSUCCESS") =>
    corroborateAutopsy(HASH, {servers:twoServers, fetchFn: async url =>
      fakeResponse(raw(code, {
        tx_json:{TransactionType:"Payment",Account:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59", Destination:"rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY",
          DeliverMax:issued("999999")},
        meta:{TransactionResult:code, delivered_amount:url===twoServers[0].url ? left : right},
      }))});
  assert.deepEqual((await read(issued("1.50e-2"), issued("0.0150"))).deliveredAmount,
    {unit:"issued", value:"0.015"});
  assert.deepEqual((await read("100000000000000000")).deliveredAmount,
    {unit:"drops", value:"100000000000000000"});
  for (const value of ["100000000000000001","123456789012345678","999999999999999999"])
    assert.equal((await read(value)).status,"UNKNOWN",value);
  assert.equal((await read(issued("1.1"), issued("1.2"))).status, "UNKNOWN");
  assert.equal((await read("100", "unavailable")).status, "UNKNOWN");
  assert.equal((await read("unavailable")).status, "UNKNOWN");
  for (const value of ["1e-81","9.999999999999999e95","12345678901234560000","1.00000000000000000"])
    assert.equal((await read(issued(value))).status,"VERIFIED_FACT",value);
  for (const value of ["1e-82","1e96","1.0000000000000001","12345678901234567"])
    assert.equal((await read(issued(value))).status,"UNKNOWN",value);
  assert.equal((await read(issued("1e999999"))).status, "UNKNOWN");
  assert.equal((await read("100", "100", "tecNO_DST")).status, "UNKNOWN");
});

test("bounds incomplete and oversized bodies and releases lookup capacity", async () => {
  const {request} = await import("node:http");
  let lookups = 0;
  const gateway = createAutopsyGateway({
    apiKey: SECRET, bodyTimeoutMs: 50,
    lookup: async hash => { lookups++; return {hash}; },
  });
  await new Promise(resolve => gateway.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${gateway.address().port}/v1/xrpl/transactions/autopsy`;
  const headers = {authorization:`Bearer ${SECRET}`, "content-type":"application/json"};
  try {
    const stalled = () => new Promise((resolve, reject) => {
      const req = request(url, {method:"POST", headers:{...headers, "content-length":100}}, res => {
        res.resume();
        res.once("end", () => resolve(res.statusCode));
      });
      req.on("error", reject);
      req.write("{");
    });
    assert.deepEqual(await Promise.all(Array.from({length:4}, stalled)), [408, 408, 408, 408]);
    assert.equal((await fetch(url, {method:"POST", headers, body:"x".repeat(513)})).status, 413);
    const oversized = await new Promise((resolve, reject) => {
      const req = request(url, {method:"POST", headers}, res => {
        res.resume();
        res.once("end", () => resolve(res.statusCode));
      });
      req.on("error", reject);
      req.write("x".repeat(513));
      req.end();
    });
    assert.equal(oversized, 413);
    assert.equal(lookups, 0);
    const valid = await fetch(url, {
      method:"POST", headers, body:JSON.stringify({hash:HASH, network:"xrpl-mainnet"}),
    });
    assert.equal(valid.status, 200);
    assert.equal(lookups, 1);
  } finally {
    await new Promise(resolve => gateway.close(resolve));
  }
});

test("rejects work beyond four active lookups and recovers when they finish", async () => {
  let started = 0;
  let enter;
  let release;
  const allActive = new Promise(resolve => { enter = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const gateway = createAutopsyGateway({
    apiKey: SECRET,
    lookup: async hash => {
      if (++started === 4) enter();
      await gate;
      return {hash};
    },
  });
  await new Promise(resolve => gateway.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${gateway.address().port}/v1/xrpl/transactions/autopsy`;
  const post = () => fetch(url, {
    method:"POST",
    headers:{authorization:`Bearer ${SECRET}`, "content-type":"application/json"},
    body:JSON.stringify({hash:HASH, network:"xrpl-mainnet"}),
    signal:AbortSignal.timeout(2500),
  });
  const occupied = Promise.all(Array.from({length:4}, post));
  try {
    await Promise.race([
      allActive,
      occupied.then(() => { throw new Error("Expected four pending lookups"); }),
    ]);
    const busy = await post();
    assert.equal(busy.status, 503);
    assert.deepEqual(await busy.json(), {error:"BUSY"});
    assert.equal(started, 4);
    release();
    assert.deepEqual((await occupied).map(response => response.status), [200, 200, 200, 200]);
    assert.equal((await post()).status, 200);
  } finally {
    release();
    await occupied.catch(() => {});
    await new Promise(resolve => gateway.close(resolve));
  }
});

test("one contradictory RPC response prevents a verified transaction", async () => {
  for (const bad of [
    { ...raw(), error: "unavailable" },
    { ...raw(), status: "error" },
    raw("tesSUCCESS", { error_code: 17 }),
    raw("tesSUCCESS", { status: "pending" }),
    { ...raw().result, result: null },
    raw("tesSUCCESS", { tx_json: { TransactionType:"AccountSet", hash: "C".repeat(64) } }),
    raw("tesSUCCESS", { hash: null, tx_json: { TransactionType:"AccountSet", hash: HASH } }),
  ]) {
    let calls = 0;
    const report = await corroborateAutopsy(HASH, {
      servers: twoServers,
      fetchFn: async () => fakeResponse(calls++ === 0 ? raw() : bad),
    });
    assert.equal(report.status, "UNKNOWN");
    assert.equal(report.validated, false);
    assert.equal(report.ledgerHash, null);
  }
});

test("matching transaction hashes may differ in hex case", () => {
  const tx = raw("tesSUCCESS", { tx_json: { TransactionType:"AccountSet", hash: HASH.toLowerCase() } });
  assert.ok(parseValidatedTx(tx, HASH));
});

test("ambiguous provider identity fails before transaction lookup", async () => {
  let calls = 0;
  for (const servers of [null, Array(2), [twoServers[0], null],
    ...[{name:""}, {name:"ProviderA"}, {url:"https://EXAMPLE-A.invalid/path"},
      {url:"invalid"}].map(change => [twoServers[0], {...twoServers[1], ...change}])]) {
    const report = await corroborateAutopsy(HASH, {
      servers, fetchFn: async () => { calls++; return fakeResponse(raw()); },
    });
    assert.deepEqual(report.reasonCodes, ["INDEPENDENT_SOURCES_NOT_CONFIGURED"]);
  }
  assert.equal(calls, 0);
});

test("successful Payment requires a recipient, exact delivery and matching optional tag", async () => {
  const Destination = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
  const read = (left, right = left, amount = "42") =>
    corroborateAutopsy(HASH, {servers:twoServers, fetchFn:async url =>
      fakeResponse(raw("tesSUCCESS", {
        tx_json:{TransactionType:"Payment",Account:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59", Destination, DeliverMax:"99",
          ...(url === twoServers[0].url ? left : right)},
        meta:{TransactionResult:"tesSUCCESS", delivered_amount:amount},
      }))});
  assert.equal((await read({})).paymentDestinationTag, null);
  for (const DestinationTag of [0, 4294967295]) {
    assert.equal((await read({DestinationTag})).paymentDestinationTag, DestinationTag);
    assert.equal((await read({DestinationTag}, {})).status, "UNKNOWN");
  }
  for (const DestinationTag of [null, -1, 1.2, "0", 4294967296]) {
    assert.equal((await read({DestinationTag})).status, "UNKNOWN");
  }
  assert.equal((await read({DestinationTag:1}, {DestinationTag:2})).status, "UNKNOWN");
  assert.equal((await read({Destination:null})).status, "UNKNOWN");
  assert.equal((await read({}, {}, "unavailable")).status, "UNKNOWN");
});

test("nested transaction evidence cannot contradict the validated ledger envelope",()=>{
  const tx_json={TransactionType:"AccountSet",hash:HASH,ledger_index:123456,ledger_hash:LEDGER_HASH.toLowerCase(),validated:true};
  const parse=body=>parseValidatedTx(raw("tesSUCCESS",{tx_json:body}),HASH);
  assert.ok(parse(tx_json));
  for(const body of [null,[],false,{...tx_json,ledger_index:123457},
    {...tx_json,ledger_hash:HASH},{...tx_json,validated:false},
    {...tx_json,ledger_index:"123456"},{...tx_json,ledger_hash:[LEDGER_HASH]}]){
    assert.equal(parse(body),null);
  }
});

test("conflicting delivery metadata fails even when both providers repeat it",async()=>{
  const issuer="r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
  const asset={issuer,currency:"USD",value:"1.50"};
  const read=(delivered_amount,DeliveredAmount)=>corroborateAutopsy(HASH,{
    servers:twoServers,fetchFn:async()=>fakeResponse(raw("tesSUCCESS",{
      tx_json:{TransactionType:"Payment",Account:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59",Destination:"rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY"},
      meta:{TransactionResult:"tesSUCCESS",delivered_amount,DeliveredAmount}
    }))
  });
  for (const currency of ["0".repeat(40),"0000000000000000000000005553440000000000"]) {
    const ambiguous = {...asset,currency};
    assert.equal((await read(ambiguous,ambiguous)).status,"UNKNOWN");
  }
  const mixed={...asset,mpt_issuance_id:"A".repeat(48)};
  assert.equal((await read(mixed,asset)).status,"UNKNOWN");
  assert.equal((await read(asset,mixed)).status,"UNKNOWN");
  assert.equal((await read(mixed,mixed)).status,"UNKNOWN");
  assert.equal((await read("42","42")).status,"VERIFIED_FACT");
  assert.equal((await read(asset,{...asset,value:"15e-1"})).status,"VERIFIED_FACT");
  for(const [a,b] of [["42","43"],["42",null],["42",asset],[asset,"42"],
    [asset,{...asset,value:"1.500000000000001"}],[asset,{...asset,currency:"EUR"}],
    [asset,{...asset,issuer:"rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY"}],
    ["unavailable","42"],[undefined,"42"],[{...asset,value:"1e999"},undefined]]){
    const result=await read(a,b);
    assert.equal(result.status,"UNKNOWN");
    assert.equal(result.validated,false);
  }
});

test("payment identity must agree across envelope, nested fields and providers",async()=>{
  const Account="r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
  const Destination="rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
  const tx={TransactionType:"Payment",Account,Destination,DestinationTag:0};
  const read=(outer={},second=tx)=>corroborateAutopsy(HASH,{servers:twoServers,
    fetchFn:async url=>fakeResponse(raw("tesSUCCESS",{...outer,
      tx_json:url===twoServers[0].url?tx:second,
      meta:{TransactionResult:"tesSUCCESS",delivered_amount:"42"}}))});
  assert.equal((await read(tx)).paymentSource,Account);
  const missing=raw("tesSUCCESS",{tx_json:{...tx,Account:undefined},
    meta:{TransactionResult:"tesSUCCESS",delivered_amount:"42"}});
  assert.equal(parseValidatedTx(missing,HASH),null);
  for(const change of [{Account:Destination},{TransactionType:"OfferCreate"},
    {Destination:Account},{DestinationTag:1},{DestinationTag:"0"}]){
    assert.equal((await read(change)).status,"UNKNOWN");
  }
  for(const Account of [Destination,null,undefined,["invalid"]]){
    assert.equal((await read({},{...tx,Account})).status,"UNKNOWN");
  }
  assert.equal((await read({DestinationTag:0},{...tx,DestinationTag:undefined})).status,"UNKNOWN");
});

test("a mixed RPC envelope cannot corroborate a payment", async () => {
  const reply = raw("tesSUCCESS", {
    TransactionType:"Payment", Account:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59",
    Destination:"rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY",
    meta:{TransactionResult:"tesSUCCESS", delivered_amount:"42"}
  });
  const check = outer => corroborateAutopsy(HASH, {servers:twoServers,
    fetchFn:async url => fakeResponse(url === twoServers[0].url ? {...outer,...reply} : reply)});
  assert.equal((await check({id:1,jsonrpc:"2.0"})).status,"VERIFIED_FACT");
  for (const outer of [{validated:false},{ledger_index:123457},{ledger_hash:HASH},
    {meta:{TransactionResult:"tecFAILED_PAYMENT"}},{tx_json:null},{hash:LEDGER_HASH}]) {
    assert.equal((await check(outer)).status,"UNKNOWN");
  }
});

test("two providers repeating a nested error or second transaction result cannot prove delivery",async()=>{
  for(const extra of [{error_code:1},{status:"error"},{result:{}},
      {meta:{TransactionResult:"tecPATH_DRY"}},{meta:{TransactionResult:"tesSUCCESS",delivered_amount:"1"}}]){
    const result=await corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async()=>fakeResponse(
      raw("tesSUCCESS",{tx_json:{TransactionType:"Payment",Account:"r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59",
        Destination:"rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY",...extra},
        meta:{TransactionResult:"tesSUCCESS",delivered_amount:"42"}}))});
    assert.equal(result.status,"UNKNOWN");
    assert.equal(result.validated,false);
  }
});

test("transaction metadata must agree with the validated transaction and ledger",()=>{
  const parse = extra => parseValidatedTx(raw("tesSUCCESS",{
    meta:{TransactionResult:"tesSUCCESS",...extra}
  }),HASH);
  assert.ok(parse({validated:true,ledger_index:123456,ledger_hash:LEDGER_HASH.toLowerCase(),hash:HASH.toLowerCase()}));
  for(const extra of [{validated:false},{ledger_index:"123456"},{ledger_index:123457},
    {ledger_hash:HASH},{hash:LEDGER_HASH},{hash:[HASH]},{error:"unavailable"},
    {status:"error"},{result:{}},{tx_json:{}},{meta:{}}])
    assert.equal(parse(extra),null);
});

test("only meta may supply payment results and delivered quantities",()=>{
  for(const field of ["TransactionResult","delivered_amount","DeliveredAmount"]){
    for(const level of ["wrapper","result","transaction"]){
      const reply=raw("tesSUCCESS",{tx_json:{TransactionType:"AccountSet"}});
      const target={wrapper:reply,result:reply.result,transaction:reply.result.tx_json}[level];
      target[field]=field==="TransactionResult"?"tecFAILED":"42";
      assert.equal(parseValidatedTx(reply,HASH),null);
    }
  }
});

test("ambiguous request hashes are rejected before lookup", async t => {
  let calls=0;
  const server=createAutopsyGateway({apiKey:SECRET,lookup:async()=>{calls++;return {};}});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const response=await fetch("http://127.0.0.1:"+server.address().port+"/v1/xrpl/transactions/autopsy",{
    method:"POST",headers:{authorization:"Bearer "+SECRET,"content-type":"application/json"},
    body:'{"network":"xrpl-mainnet","hash":"'+LEDGER_HASH+'","ha\\u0073h":"'+HASH+'"}'
  });
  assert.equal(response.status,400);
  assert.deepEqual(await response.json(),{error:"INVALID_JSON"});
  assert.equal(calls,0);
});

test("transaction type must be explicit and agree even for non-payments",async()=>{
  const read=(left,right)=>corroborateAutopsy(HASH,{servers:twoServers,fetchFn:async url=>
    fakeResponse(raw("tesSUCCESS",url===twoServers[0].url?
      {TransactionType:left}:{tx_json:{TransactionType:right}}))});
  for(const type of [undefined,null,42,["Payment"],""," Payment","payment","PAYMENT","PayMent","Payment "]) {
    const report=await read(type,type);
    assert.equal(report.status,"UNKNOWN");
    assert.equal(report.validated,false);
  }
  const mixed=await read("OfferCreate","AccountSet");
  assert.deepEqual(mixed.reasonCodes,["UPSTREAM_EVIDENCE_DISAGREEMENT"]);
  assert.equal(mixed.status,"UNKNOWN");
  assert.equal((await read("AccountSet","AccountSet")).status,"VERIFIED_FACT");
});
