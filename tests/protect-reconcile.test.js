import { afterEach, describe, expect, it, vi } from "vitest";
import { parseReconciliation, reconcilePayment } from "../tools/presign-guard/reconcile.ts";
import { canonical, sha256 } from "../tools/presign-guard/guard.ts";
const hash="A".repeat(64), destination="rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", source="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const servers=["https://a.invalid","https://b.invalid"];
const input=()=>parseReconciliation({transaction_hash:hash,expectation:{invoice_id:"test-private-reference",destination,source,expected_amount:"1",asset:{kind:"xrp"}}});
const ledgerHash = "B".repeat(64);
const observed=()=>({hash,ledger_hash:ledgerHash,ledger_index:100,validated:true,TransactionType:"Payment",Account:source,Destination:destination,meta:{TransactionResult:"tesSUCCESS",delivered_amount:"1000000"}});
const response=result=>({ok:true,json:async()=>({result})});
const networkResponse = () => response({info:{network_id:0}});
const fetchPayment = (choose=()=>observed()) => vi.fn(async (url, options) =>
  JSON.parse(options.body).method === "server_info" ? networkResponse() : response(choose(url)));
const run=(nodes=servers)=>reconcilePayment(input(),nodes,new AbortController().signal);
describe("Protect settlement reconciliation",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it("corroborates a match and hashes the response without leaking invoice details to nodes",async()=>{
    const fetch=fetchPayment();vi.stubGlobal("fetch",fetch);
    const {receiptHash,...report}=await run();
    expect(report).toMatchObject({status:"MATCHED",ledger_hash:ledgerHash,corroborated:true,network_id:0,authorizationGranted:false});
    expect(receiptHash).toBe(sha256(canonical(report)));
    expect(fetch).toHaveBeenCalledTimes(4);
    for(const call of fetch.mock.calls) { const request=JSON.parse(call[1].body); expect(request).toEqual(request.method==="server_info"?{method:"server_info",params:[{}]}:{method:"tx",params:[{transaction:hash,binary:false}]}); }
  });
  it("flags matching reports of underpayment",async()=>{
    const tx=observed();tx.meta.delivered_amount="999999";
    vi.stubGlobal("fetch",fetchPayment(()=>tx));
    expect(await run()).toMatchObject({status:"EXCEPTION",corroborated:true,findings:expect.arrayContaining(["UNDERPAYMENT"])});
  });
  it("does not confirm conflicting node evidence",async()=>{
    const tx=observed();tx.meta.delivered_amount="999999";
    vi.stubGlobal("fetch",fetchPayment(url=>url===servers[0]?observed():tx));
    expect(await run()).toMatchObject({status:"UNRESOLVED",corroborated:false,findings:["RPC_EVIDENCE_CONFLICT"]});
  });
  it("does not confirm matching payments at divergent ledger hashes", async () => {
    vi.stubGlobal("fetch", fetchPayment(url=>url===servers[0]?observed():{ ...observed(), ledger_hash: "C".repeat(64) }));
    expect(await run()).toMatchObject({ status: "UNRESOLVED", corroborated: false, findings: ["RPC_EVIDENCE_CONFLICT"] });
  });
  it("resolves legacy transaction replies by looking up the same validated index on each node", async () => {
    const fetch = vi.fn(async (_url, options) => {
      const request = JSON.parse(options.body);
      if (request.method === "server_info") return networkResponse();
      if (request.method === "tx") return response({ ...observed(), ledger_hash: undefined });
      expect(request.params).toEqual([{ ledger_index: 100 }]);
      return response({ validated: true, ledger_index: "100", ledger_hash: ledgerHash });
    });
    vi.stubGlobal("fetch", fetch);
    expect(await run()).toMatchObject({ status: "MATCHED", ledger_hash: ledgerHash, corroborated: true });
    expect(fetch).toHaveBeenCalledTimes(6);
  });
  it("does not treat a missing transaction as a failed payment",async()=>{
    vi.stubGlobal("fetch",fetchPayment(()=>({error:"txnNotFound"})));
    expect(await run()).toMatchObject({status:"UNRESOLVED",corroborated:false});
  });
  it("does not accept unvalidated transaction evidence",async()=>{
    vi.stubGlobal("fetch",fetchPayment(()=>({...observed(),validated:false})));
    expect(await run()).toMatchObject({status:"UNRESOLVED",corroborated:false});
  });
  it("does not count two paths on the same origin twice",async()=>{
    const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
    expect(await run(["https://a.invalid/one","https://a.invalid/two"])).toMatchObject({status:"UNRESOLVED",corroborated:false,findings:["TWO_ENDPOINTS_REQUIRED"]});
    expect(fetch).not.toHaveBeenCalled();
  });
  it("withholds unbound reconciliation on conflicting or foreign network evidence",async()=>{
    const read = vi.fn(async (server, method) => method === "server_info"
      ? {info:{network_id:server === servers[1] ? 1 : 0}} : observed());
    const result = await reconcilePayment(input(),servers,AbortSignal.timeout(2000),read);
    expect(result).toMatchObject({status:"UNRESOLVED",corroborated:false,findings:["XRPL_NETWORK_UNCONFIRMED"],network_id:null});
    expect(read.mock.calls.every(c=>c[1]==="server_info")).toBe(true);
  });
  it("binds a corroborated receipt to the operator-specified network",async()=>{
    const read = vi.fn(async (_, method) => method === "server_info" ? {info:{network_id:1}} : observed());
    expect(await reconcilePayment(input(),servers,AbortSignal.timeout(2000),read,1))
      .toMatchObject({status:"MATCHED",corroborated:true,network_id:1,authorizationGranted:false});
    expect(await reconcilePayment(input(),servers,AbortSignal.timeout(2000),read))
      .toMatchObject({status:"UNRESOLVED",network_id:null});
  });
  it("rejects invalid transaction hashes",()=>{
    expect(()=>parseReconciliation({transaction_hash:"bad"})).toThrow();
  });
});

import { signedTransactionId, signingHash } from "../tools/presign-guard/guard.ts";

describe("exact single-signed XRPL settlement", () => {
  // Synthetic serialized fields only. This stand-in is not an account signature.
  const payment = { TransactionType: "Payment", Account: source, Destination: destination, Sequence: 2,
    SigningPubKey: "ED" + "1".repeat(64), Fee: "12", Amount: "1000000" };
  const expected = signingHash(payment);
  const signed = { ...payment, TxnSignature: "A".repeat(128) };
  const id = signedTransactionId(signed);
  const body = { transaction_hash: id, expectation: input().expectation, expected_signing_hash: expected };
  const read = (change = () => {}) => vi.fn(async (server, method) => {
    const result = method === "server_info" ? { info: { network_id: 0 } } : { hash: id, ledger_index: 105,
      validated: true, ledger_hash: ledgerHash, tx_json: { ...signed }, meta: { TransactionResult: "tesSUCCESS", delivered_amount: "1000000" } };
    change(result, server, method);
    return result;
  });
  const check = (args, reader) => reconcilePayment(parseReconciliation(args), servers, AbortSignal.timeout(3000), reader);
  it("keeps private assertions off RPC and checks the encoded transaction on both nodes", async () => {
    const reader = read();
    const report = await check(body, reader);
    expect(report).toMatchObject({ status: "MATCHED", authorizationGranted: false,
      payment_binding: { result: "MATCH", expected_signing_hash: expected, observed_signing_hash: expected } });
    expect(reader.mock.calls.filter(c => c[1] === "tx").map(c => c[2])).toEqual(
      servers.map(() => ({ transaction: id, binary: false, api_version: 2 })));
    expect(JSON.stringify(reader.mock.calls)).not.toContain(expected);
  });
  it("classifies an otherwise identical invoice settled by another sequence as an exception", async () => {
    const report = await check({ ...body, expected_signing_hash: signingHash({ ...payment, Sequence: 3 }) }, read());
    expect(report).toMatchObject({ status: "EXCEPTION", findings: ["SIGNING_HASH_MISMATCH"], payment_binding: { result: "MISMATCH" } });
  });
  it.each([
    { Sequence: 3 }, { Fee: "20" }, { Signers: [] }, { TxnSignature: undefined }, { Flags: "0" },
    { DeliverMax: "1200000" }, { DestinationTag: null }, { hash: hash }, { ledger_index: 104 },
  ])("leaves altered or incomplete transaction evidence unresolved %j", async patch => {
    const report = await check(body, read((r, server, method) => {
      if (server === servers[1] && method === "tx") Object.assign(r.tx_json, patch);
    }));
    expect(report).toMatchObject({ status: "UNRESOLVED", corroborated: false, payment_binding: { result: "UNAVAILABLE" } });
  });
  it("refuses foreign networks, duplicate hosts, invalid digests and missing source", async () => {
    expect((await check(body, read((r, server) => { if (server === servers[1] && r.info) r.info.network_id = 1; }))).status).toBe("UNRESOLVED");
    expect((await run(["https://a.invalid", "https://a.invalid.:8443"])).status).toBe("UNRESOLVED");
    expect(() => parseReconciliation({ ...body, expected_signing_hash: null })).toThrow();
    expect(() => parseReconciliation({ ...body, expectation: { ...body.expectation, source: undefined } })).toThrow();
  });
});
