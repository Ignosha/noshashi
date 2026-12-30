import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { rippleRpcWithSource as rpc } from "../api/_lib/authority.js";
import { payment, reconcile, statement } from "../api/_lib/routes/stablecoin.js";
import { paymentReceipt } from "../api/_lib/routes/payment-evidence.js";
import settlement, { depositTriage } from "../api/_lib/routes/settlement-check.js";
import terminal from "../api/_lib/routes/terminal.js";
import domainProof from "../api/_lib/routes/domain-proof.js";
import { ASSETS, paymentProof } from "../api/_lib/stablecoin.js";
import { receiptFor } from "../api/_lib/asset-risk-receipt.js";
import { verifyTerminalResponse } from "../site/assets/terminal-core.js";
vi.mock("../api/_lib/authority.js", () => ({ rippleRpcWithSource: vi.fn() }));
vi.mock("../api/_lib/rate-limit.js", () => ({ clientKey: () => "test", take: () => ({ok:true}) }));
const hash = "A".repeat(64), other = "B".repeat(64), account = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const source = "https://rpc.ankr.com/xrp_mainnet";
const token = "nsh_stc_" + "k".repeat(30);
const response = () => ({setHeader(){},status(n){this.code=n;return this},json(b){this.body=b;return this}});
const get = query => ({method:"GET", query, headers:{},url:"/"});
const paid = {authorization:"Bearer "+token};
const post = body => ({method:"POST",body,headers:{"content-type":"application/json",...paid}});
const expected = {invoice_id:"TEST",destination:account,expected_amount:"1",asset:{kind:"xrp"}};
const valid = (id=hash, result="tesSUCCESS") => ({endpoint:source,result:{hash:id,validated:true,ledger_index:109340300,TransactionType:"Payment",Account:account,Destination:account,meta:{TransactionResult:result,delivered_amount:{currency:ASSETS.rlusd.currency,issuer:ASSETS.rlusd.issuer,value:"1"}}}});
beforeEach(()=>{vi.stubEnv("NOSHASHI_COMMERCIAL_LEDGER_REQUIRED","true");vi.stubEnv("STABLECOIN_API_KEYS","team:"+createHash("sha256").update(token).digest("hex"));rpc.mockReset()});
afterEach(()=>vi.unstubAllEnvs());
it.each(["txnNotFound","lgrNotFound"])("treats %s from a commercial source as unresolved across historical APIs",async code=>{
 rpc.mockRejectedValue(Object.assign(new Error("private upstream text"),{code}));
 for(const [fn,req] of [[payment,get({asset:"rlusd",hash})],[paymentReceipt,get({hash})],[terminal,get({mode:"payment",hash})],[domainProof,get({tx:hash})],[statement,{...get({asset:"rlusd",account,ledger:"32570"}),headers:paid}]]){
  const res=response();await fn(req,res);expect(res.code).toBe(503);expect(res.body).toMatchObject({status:"UNRESOLVED",code:"HISTORY_UNAVAILABLE"});expect(JSON.stringify(res.body)).not.toContain("private upstream text");
 }
 for(const fn of [settlement,depositTriage]){
  const res=response();await fn(post({transaction_hash:hash,expectation:expected}),res);
  expect(res.code).toBe(200);expect(res.body).toMatchObject({status:"UNRESOLVED",observed:null,findings:["HISTORY_UNAVAILABLE"]});
  const {receipt,...body}=res.body;expect(receipt.digest).toBe(await receiptFor(body));
  if(fn===depositTriage)expect(res.body.recommendation.route).toBe("ledger_review");
 }
});
it("reconciliation preserves observed deliveries and flags incomplete history, not zero payment",async()=>{
 rpc.mockImplementation(async(_method,{transaction})=>{if(transaction===other)throw Object.assign(new Error(),{code:"txnNotFound"});return valid()});
 const res=response();await reconcile(post({asset:"rlusd",payments:[{hash,amount:"1"},{hash:other,amount:"2"}]}),res);
 expect(res.code).toBe(200);expect(res.body.summary).toMatchObject({paid_in_full:1,unresolved:1,coverage:"INCOMPLETE",delivered_total:"1",expected_total:"3",by_verdict:{PAID_IN_FULL:1,UNRESOLVED:1}});
 expect(res.body.payments[1]).toMatchObject({verdict:"UNRESOLVED",findings:["HISTORY_UNAVAILABLE"]});
 const {receipt,...body}=res.body;expect(receipt.digest).toBe(await receiptFor(body));
});
it("does not mark a missing result as failed or a wrong transaction as paid",async()=>{
 rpc.mockResolvedValue(valid(other));
 const res=response();await payment(get({asset:"rlusd",hash}),res);expect(res.code).toBe(503);
 const data=valid().result;delete data.meta.TransactionResult;
 expect(paymentProof(data,ASSETS.rlusd).verdict).toBe("UNRESOLVED");
});
it("preserves actual validated payment receipts, including an observed failure",async()=>{
 for(const code of ["tesSUCCESS","tecPATH_DRY"]){rpc.mockResolvedValue(valid(hash,code));const res=response();await paymentReceipt(get({hash}),res);expect(res.body.status).toBe(code==="tesSUCCESS"?"DELIVERED":"FAILED");expect(res.body.transaction_result).toBe(code);const {receipt,...body}=res.body;expect(receipt.digest).toBe(await receiptFor(body));}
});
it("browser terminal verifies the exact safe provider label but rejects credential-bearing URLs",async()=>{
 rpc.mockResolvedValue(valid(hash,"tesSUCCESS"));
 const res=response();await terminal(get({mode:"payment",hash}),res);expect(res.code).toBe(200);expect((await verifyTerminalResponse(res.body,{mode:"payment",hash})).report.sources[0].endpoint).toBe(source);
 const report=structuredClone(res.body.report);report.sources[0].endpoint=source+"/not-a-real-credential";await expect(verifyTerminalResponse({report,sha256:createHash("sha256").update(JSON.stringify(report)).digest("hex")},{mode:"payment",hash})).rejects.toThrow();
});
it("retains evaluation-only queried-node miss semantics",async()=>{
 vi.stubEnv("NOSHASHI_COMMERCIAL_LEDGER_REQUIRED","false");rpc.mockRejectedValue(Object.assign(new Error(),{code:"txnNotFound"}));
 const res=response();await payment(get({asset:"rlusd",hash}),res);expect(res.code).toBe(404);expect(res.body.error).toContain("queried XRPL node");
});
