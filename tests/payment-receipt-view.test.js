import { beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { paymentReceipt } from "../api/_lib/routes/payment-evidence.js";
import { rippleRpcWithSource as rpc } from "../api/_lib/authority.js";
import { receiptFor } from "../api/_lib/asset-risk-receipt.js";
import { verifyPaymentReceipt, readPaymentReceipt, formatReceiptAmount, paymentExplanation } from "../site/assets/payment-receipt-view.mjs";
vi.mock("../api/_lib/authority.js",()=>({rippleRpcWithSource:vi.fn()}));
vi.mock("../api/_lib/rate-limit.js",()=>({clientKey:()=> "test",take:()=>({ok:true})}));
const hash="A".repeat(64), account="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B", source="https://rpc.ankr.com/xrp_mainnet";
const issued = (value,issuer=account) => ({currency:"USD",issuer,value});
const mpt=value=>({mpt_issuance_id:"a".repeat(48),value});
const get=async(req,del,opts={})=>{
 const {code="tesSUCCESS",flags=0,txExtra={},provider=source}=opts;
 rpc.mockResolvedValue({endpoint:provider,result:{hash,validated:true,ledger_index:1234,tx_json:{TransactionType:"Payment",Account:account,Destination:account,Amount:req,Flags:flags,...txExtra},meta:{TransactionResult:code,delivered_amount:del}}});
 const res={setHeader(){},status(n){this.code=n;return this},json(b){this.body=b;return this}};
 await paymentReceipt({method:"GET",headers:{},query:{hash}},res);return res;
};
beforeEach(()=>vi.resetAllMocks());
it.each([
 ["1000001","1000000","LESS"],
 ["100000000000000000","99999999999999999","LESS"],
 [issued("1.000000000000001"),issued("1"),"LESS"],
 [issued("1e-6"),issued("0.000001"),"EXACT"],
 [issued("1e-81"),issued("2e-81"),"GREATER"],
 [issued("1"),issued("1","rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh"),"INCOMPARABLE"],
 ["1000000",issued("1"),"INCOMPARABLE"],
 [mpt("9223372036854775807"),mpt("9223372036854775806"),"LESS"],
 ["1000000","unavailable","UNKNOWN"],
])("compares exact amounts without floating-point or cross-asset comparison",async(req,del,expected)=>{
 const res=await get(req,del);expect(res.code).toBe(200);expect(res.body.amount_comparison).toBe(expected);
 await expect(verifyPaymentReceipt(res.body,hash)).resolves.toEqual(res.body);
});
it("rejects conflicting Amount aliases and missing/malformed flags; keeps validated failed distinct",async()=>{
 const a=await get("1000000","1000000",{flags:-1,txExtra:{DeliverMax:"2000000"}});expect(a.body).toMatchObject({requested_amount:null,amount_comparison:"UNKNOWN",partial_payment_flag:null});
 const b=await get("1000000","1000000",{flags:0x20000,code:"tecPATH_DRY"});expect(b.body).toMatchObject({status:"FAILED",delivered_amount:null,amount_comparison:"UNKNOWN",partial_payment_flag:true});expect(paymentExplanation(b.body)).toContain("failed transaction");
 const c=await get("1000000","1000000",{code:"unknown"});expect(c.code).toBe(502);
});
it("client verifies receipt integrity, hash and source; makes only fixed same-origin read",async()=>{
 const {body}=await get("1000000","999999");
 const f=vi.fn(async()=>({ok:true,json:async()=>body}));await expect(readPaymentReceipt(hash,f)).resolves.toEqual(body);
 expect(f).toHaveBeenCalledOnce();expect(f.mock.calls[0][0]).toBe("/api/v1/payment-receipt?hash="+hash);expect(f.mock.calls[0][1]).toMatchObject({credentials:"omit",redirect:"error",cache:"no-store"});
 await expect(verifyPaymentReceipt({...body,destination:"bad"},hash)).rejects.toThrow(/hash/);
 await expect(verifyPaymentReceipt(body,"B".repeat(64))).rejects.toThrow();
 const {receipt,...report}=body;report.source=source+"/test-secret";await expect(verifyPaymentReceipt({...report,receipt:{algorithm:"SHA-256",digest:await receiptFor(report)}},hash)).rejects.toThrow();
 expect(formatReceiptAmount(body.delivered_amount)).toBe("0.999999 XRP");
 expect(formatReceiptAmount({currency:"XRP",drops:"100000000000000000"})).toBe("100000000000 XRP");
});
it("keeps browser payment lookup away from public RPC and expanded finder reads",()=>{
 for(const asset of ["workspace.js","demo.js"]){
  const s=readFileSync(new URL("../site/assets/"+asset,import.meta.url),"utf8");
  expect(s).toContain("view.readPaymentReceipt(");expect(s).not.toMatch(/rpc\("tx"/);expect(s).not.toMatch(/expand:\s*true/);expect(s).toContain("view.readRecentPayment(");
 }
});

it("refuses inconsistent v1/v2 transaction hash and ledger identity",async()=>{
 for(const txExtra of [{hash:"B".repeat(64)},{ledger_index:999}]){
  const res=await get("1000000","1000000",{txExtra});expect(res.code).toBe(409);
 }
});
