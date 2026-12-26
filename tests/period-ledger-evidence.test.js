import { afterEach, describe, expect, it, vi } from "vitest";
import treasury from "../api/_lib/routes/treasury.js";
import bookHealth from "../api/_lib/routes/book-health.js";
import { RIPPLE_EPOCH } from "../api/_lib/treasury.js";

const wallet = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const latest = 82570;
const first = 32570;
const hash = "A".repeat(64);
const closeTime = i => Math.floor(Date.parse("2026-01-02T00:00:00Z")/1000) - RIPPLE_EPOCH + (i-first)*4;
function header(i) {
  return { validated:true, ledger_index:i, ledger_hash:hash, ledger:{ ledger_index:String(i), ledger_hash:hash, close_time:closeTime(i) } };
}
function response() {
  return { headers:{}, setHeader(k,v){this.headers[k]=v}, status(n){this.code=n;return this}, json(body){this.body=body;return this} };
}
function mockRpc(change = () => {}) {
  const fetch=vi.fn(async (_url, options)=>{
    const {method,params:[params]}=JSON.parse(options.body);
    const i=params.ledger_index==="validated"?latest:params.ledger_index;
    let result=method==="ledger"?header(i):{
      validated:true,ledger_index:i,ledger_hash:hash,
      ...(method==="book_offers"?{offers:[]}:method==="account_info"?{account_data:{Account:params.account,Balance:"1000000",OwnerCount:0,Flags:0},signer_lists:[]}:method==="ledger_entry"?{node:{ReserveBaseDrops:"1000000",ReserveIncrementDrops:"200000"}}:{error:"actNotFound"})
    };
    result=change(result,method,params)??result;
    return new Response(JSON.stringify({result}),{status:200});
  });
  vi.stubGlobal("fetch",fetch);
  return fetch;
}
afterEach(()=>vi.unstubAllGlobals());
describe("period-end ledger evidence",()=>{
  for(const [name,handler] of [["treasury",treasury],["book health",bookHealth]]){
    const run=async(query={})=>{const res=response();await handler({method:"GET",query:{wallets:wallet,...query}},res);return res};
    it(name+" refuses a period before searchable history without reading wallets or books",async()=>{
      const fetch=mockRpc();
      const res=await run({at:"2026-01-01"});
      expect(res.code).toBe(404);
      expect(res.headers["Cache-Control"]).toBe("no-store");
      const reads=fetch.mock.calls.map(([,o])=>JSON.parse(o.body));
      expect(reads.every(r=>r.method==="ledger")).toBe(true);
      expect(reads.every(r=>r.params[0].ledger_index==="validated"||r.params[0].ledger_index>=first)).toBe(true);
    });
    it(name+" rejects an unvalidated header without reading wallet/book data",async()=>{
      const fetch=mockRpc((r,m)=>m==="ledger"?{...r,validated:false}:r);
      const res=await run();
      expect(res.code).toBe(502);
      expect(res.headers["Cache-Control"]).toBe("no-store");
      expect(fetch.mock.calls.every(([,o])=>JSON.parse(o.body).method==="ledger")).toBe(true);
    });
    for(const [label,fields] of [["wrong ledger index",{ledger_index:latest+1}],["wrong hash",{ledger_hash:"B".repeat(64)}],["unvalidated",{validated:false}]]){
      it(name+" refuses "+label+" in book evidence",async()=>{
        mockRpc((r,m)=>m==="book_offers"?{...r,...fields}:r);
        const res=await run();
        expect(res.code).toBe(502);
        expect(res.headers["Cache-Control"]).toBe("no-store");
        expect(res.body.books).toBeUndefined();
      });
    }
    it(name+" selects the last validated ledger before a real period end",async()=>{
      mockRpc();
      const res=await run({at:"2026-01-02"});
      expect(res.code).toBe(200);
      expect(res.body.ledger?.index??res.body.ledger_index).toBe(first+21599);
      expect(res.body.ledger?.close_time??res.body.close_time).toBe("2026-01-02T23:59:56.000Z");
      expect(res.headers["Cache-Control"]).toContain("immutable");
    });
    it(name+" accepts observed valid empty books at the validated anchor",async()=>{
      mockRpc();
      const res=await run();
      expect(res.code).toBe(200);
      expect(res.body.books.every(b=>b.offers_read.bids===0 && b.offers_read.asks===0)).toBe(true);
    });
  }
  it.each([
    ["wrong wallet", (r,m) => m==="account_info" ? {...r,account_data:{...r.account_data,Account:"rOther"}} : r],
    ["missing balance", (r,m) => m==="account_info" ? {...r,account_data:{...r.account_data,Balance:undefined}} : r],
    ["missing flags", (r,m) => m==="account_info" ? {...r,account_data:{...r.account_data,Flags:undefined}} : r],
    ["negative owner count", (r,m) => m==="account_info" ? {...r,account_data:{...r.account_data,OwnerCount:-1}} : r],
    ["missing signer lists", (r,m) => m==="account_info" ? {...r,signer_lists:undefined} : r],
    ["duplicate signer alias", (r,m) => m==="account_info" ? {...r,signer_lists:[{SignerQuorum:2,SignerEntries:[{SignerEntry:{Account:wallet,SignerWeight:1}},{SignerEntry:{Account:wallet,SignerWeight:1}}]}]} : r],
    ["invalid reserve", (r,m) => m==="ledger_entry" ? {...r,node:{ReserveBaseDrops:"n/a",ReserveIncrementDrops:"2"}} : r],
  ])("rejects %s before returning either raw data or cached totals", async (_,change) => {
    mockRpc(change);
    for (const format of ["raw",""]) {
      const res=response();
      await treasury({method:"GET",query:{wallets:wallet,format}},res);
      expect(res.code).toBe(502);
      expect(res.headers["Cache-Control"]).toBe("no-store");
      expect(res.body.totals).toBeUndefined();
    }
  });
  it("rejects a checksum-invalid named wallet before contacting a node",async()=>{
    const fetch=mockRpc();
    const res=response();
    await treasury({method:"GET",query:{wallets:wallet.slice(0,-1)+"r"}},res);
    expect(res.code).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not treat a missing wallet as a zero holding",async()=>{
    mockRpc((r,m)=>m==="account_info"?{error:"actNotFound"}:r);
    const res=response();
    await treasury({method:"GET",query:{wallets:wallet}},res);
    expect(res.code).toBe(404);
    expect(res.headers["Cache-Control"]).toBe("no-store");
    expect(res.body.totals).toBeUndefined();
  });
  it("refuses mismatched raw treasury evidence too",async()=>{
    mockRpc((r,m)=>m==="account_info"?{...r,ledger_hash:"B".repeat(64)}:r);
    const res=response();
    await treasury({method:"GET",query:{wallets:wallet,format:"raw"}},res);
    expect(res.code).toBe(502);
    expect(res.headers["Cache-Control"]).toBe("no-store");
  });
});
