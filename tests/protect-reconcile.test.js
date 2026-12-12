import { afterEach, describe, expect, it, vi } from "vitest";
import { parseReconciliation, reconcilePayment } from "../tools/presign-guard/reconcile.ts";
import { canonical, sha256 } from "../tools/presign-guard/guard.ts";
const hash="A".repeat(64), destination="rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", source="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const servers=["https://a.invalid","https://b.invalid"];
const input=()=>parseReconciliation({transaction_hash:hash,expectation:{invoice_id:"test-private-reference",destination,source,expected_amount:"1",asset:{kind:"xrp"}}});
const ledgerHash = "B".repeat(64);
const observed=()=>({hash,ledger_hash:ledgerHash,ledger_index:100,validated:true,TransactionType:"Payment",Account:source,Destination:destination,meta:{TransactionResult:"tesSUCCESS",delivered_amount:"1000000"}});
const response=result=>({ok:true,json:async()=>({result})});
const run=(nodes=servers)=>reconcilePayment(input(),nodes,new AbortController().signal);
describe("Protect settlement reconciliation",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it("corroborates a match and hashes the response without leaking invoice details to nodes",async()=>{
    const fetch=vi.fn().mockResolvedValue(response(observed()));vi.stubGlobal("fetch",fetch);
    const {receiptHash,...report}=await run();
    expect(report).toMatchObject({status:"MATCHED",ledger_hash:ledgerHash,corroborated:true,authorizationGranted:false});
    expect(receiptHash).toBe(sha256(canonical(report)));
    expect(fetch).toHaveBeenCalledTimes(2);
    for(const call of fetch.mock.calls) expect(JSON.parse(call[1].body)).toEqual({method:"tx",params:[{transaction:hash,binary:false}]});
  });
  it("flags matching reports of underpayment",async()=>{
    const tx=observed();tx.meta.delivered_amount="999999";
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(response(tx)));
    expect(await run()).toMatchObject({status:"EXCEPTION",corroborated:true,findings:expect.arrayContaining(["UNDERPAYMENT"])});
  });
  it("does not confirm conflicting node evidence",async()=>{
    const tx=observed();tx.meta.delivered_amount="999999";
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(response(observed())).mockResolvedValueOnce(response(tx)));
    expect(await run()).toMatchObject({status:"UNRESOLVED",corroborated:false,findings:["RPC_EVIDENCE_CONFLICT"]});
  });
  it("does not confirm matching payments at divergent ledger hashes", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response(observed()))
      .mockResolvedValueOnce(response({ ...observed(), ledger_hash: "C".repeat(64) })));
    expect(await run()).toMatchObject({ status: "UNRESOLVED", corroborated: false, findings: ["RPC_EVIDENCE_CONFLICT"] });
  });
  it("resolves legacy transaction replies by looking up the same validated index on each node", async () => {
    const fetch = vi.fn(async (_url, options) => {
      const request = JSON.parse(options.body);
      if (request.method === "tx") return response({ ...observed(), ledger_hash: undefined });
      expect(request.params).toEqual([{ ledger_index: 100 }]);
      return response({ validated: true, ledger_index: "100", ledger_hash: ledgerHash });
    });
    vi.stubGlobal("fetch", fetch);
    expect(await run()).toMatchObject({ status: "MATCHED", ledger_hash: ledgerHash, corroborated: true });
    expect(fetch).toHaveBeenCalledTimes(4);
  });
  it("does not treat a missing transaction as a failed payment",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(response({error:"txnNotFound"})));
    expect(await run()).toMatchObject({status:"UNRESOLVED",corroborated:false});
  });
  it("does not accept unvalidated transaction evidence",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(response({...observed(),validated:false})));
    expect(await run()).toMatchObject({status:"UNRESOLVED",corroborated:false});
  });
  it("does not count two paths on the same origin twice",async()=>{
    const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
    expect(await run(["https://a.invalid/one","https://a.invalid/two"])).toMatchObject({status:"UNRESOLVED",corroborated:false,findings:["TWO_ENDPOINTS_REQUIRED"]});
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects invalid transaction hashes",()=>{
    expect(()=>parseReconciliation({transaction_hash:"bad"})).toThrow();
  });
});
