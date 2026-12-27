import { describe, expect, it, vi } from "vitest";
import handler from "../api/_lib/routes/issuer-history.js";
import { readTrustlineState } from "../api/_lib/issuer-history.js";

const issuer = "rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz";
const holder = "r3fjrDzroduss2R6A9XSUDNuvM9yg2zkBA";
const hash = "A".repeat(64), index = "B".repeat(64), ledger = 109200000;
const currency = "534F4C4F00000000000000000000000000000000";
const base = {validated:true, ledger_hash:hash, ledger_index:ledger};
const header = {...base, ledger:{ledger_hash:hash,ledger_index:String(ledger),close_time:850000000}};
const node = (flags=0x02400000, flip=false) => ({
  LedgerEntryType:"RippleState", Flags:flags, LowLimit:{currency,issuer:flip?holder:issuer},
  HighLimit:{currency,issuer:flip?issuer:holder},index
});
function rpc({flags=0x02400000, flip=false, lines=[{account:holder,currency,freeze:true}], mutateEntry={}, mutateLines={}}={}) {
  return vi.fn(async(method,params)=>{
    if (method==="ledger") return {result:header,endpoint:"https://one.example"};
    expect(params.ledger_hash).toBe(hash);
    if (method==="ledger_entry") {
      expect(params.ripple_state).toEqual({accounts:[issuer,holder],currency});
      return {result:{...base,index,node:node(flags,flip),...mutateEntry},endpoint:"https://two.example"};
    }
    expect(method).toBe("account_lines");
    expect(params).toMatchObject({account:issuer,peer:holder});
    return {result:{...base,account:issuer,lines,...mutateLines},endpoint:"https://three.example"};
  });
}
function res() {
  return {headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;},send(v){this.body=v;return this;}};
}
describe("issuer trustline state", ()=>{
  it("reads current flags for exact pair pinned to one validated ledger; deep information can be absent from account_lines", async()=>{
    const stateRpc=rpc(), response=res();
    await handler({method:"GET",query:{issuer,holder,currency:currency.toLowerCase(),view:"state"}},response,{stateRpc});
    expect(response.code).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toMatchObject({schema:"noshashi.issuer-trustline-state.v1",ledger_hash:hash,ledger_index:ledger,entry_index:index,issuer_freeze:true,issuer_deep_freeze:true,holder_freeze:false,holder_deep_freeze:false});
    expect(stateRpc).toHaveBeenCalledTimes(3);
  });
  it("handles issuer as high side rather than assuming low",async()=>{
    const result=await readTrustlineState(issuer,holder,currency,rpc({flags:0x04800000,flip:true}));
    expect(result).toMatchObject({issuer_freeze:true,issuer_deep_freeze:true,holder_freeze:false});
  });
  it.each([
    {mutateEntry:{validated:false}},
    {mutateEntry:{ledger_hash:"C".repeat(64)}},
    {mutateEntry:{node:{...node(),LowLimit:{currency,issuer:"wrong"}}}},
    {mutateEntry:{node:{...node(),Flags:null}}},
    {lines:[]},
    {lines:[{account:holder,currency,freeze:false}]},
    {lines:[{account:holder,currency,freeze:"true"}]},
    {lines:[{account:holder,currency,freeze:true,deep_freeze:false}]},
    {mutateLines:{marker:0}},
    {mutateLines:{ledger_index:ledger-1}},
    {flags:0x02000000}
  ])("fails unresolved on misbound, conflicting or incomplete evidence %j",async bad=>{
    const response=res();
    await handler({method:"GET",query:{issuer,holder,currency,view:"state"}},response,{stateRpc:rpc(bad)});
    expect(response.code).toBe(502);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).not.toHaveProperty("issuer_freeze");
  });
  it("rejects malformed scope before any RPC",async()=>{
    const stateRpc=rpc(),response=res();
    await handler({method:"GET",query:{issuer,holder,view:"state"}},response,{stateRpc});
    expect(response.code).toBe(400);
    expect(stateRpc).not.toHaveBeenCalled();
  });
  it("filters history by exact holder + raw currency and retains coverage-only CSV",async()=>{
    const response=res(), historyRpc=async()=>({account:issuer,validated:true,ledger_index_min:10,ledger_index_max:100,
      transactions:[{hash,ledger_index:25,validated:true,tx_json:{Account:issuer,TransactionType:"TrustSet",Flags:0x00100000,LimitAmount:{issuer:holder,currency:"USD",value:"0"}},meta:{TransactionResult:"tesSUCCESS"}}]});
    await handler({method:"GET",query:{issuer,holder,currency,format:"csv"}},response,{rpc:historyRpc});
    expect(response.code).toBe(200);
    expect(response.body).toContain('"filter_holder"');
    expect(response.body).toContain(holder);
    expect(response.body).not.toContain("Froze");
    expect(response.body).toContain("earlier unavailable ledgers are not covered");
  });
});
