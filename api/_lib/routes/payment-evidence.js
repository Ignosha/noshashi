import { commercialLedger, commercialHistoryUnavailable, HISTORY_UNAVAILABLE } from "../ledger-provider.js";
import { rippleRpcWithSource } from "../authority.js";
import { begin, reply } from "../ledger-response.js";
import { isValidClassicAddress } from "../classic-address.js";
import { queryOf } from "../query.js";
import { clientKey, take } from "../rate-limit.js";

import { parseAmount, compareDecimal, plainDecimal } from "../delivered.js";

const REQUIRE_TAG = 0x00020000;
const DEPOSIT_AUTH = 0x01000000;
const DISALLOW_XRP = 0x00080000;
const HASH = /^[A-Fa-f0-9]{64}$/;

export async function destinationPreflight(req, res) {
  if (!begin(req, res, "destination-preflight")) return;
  const q = queryOf(req);
  const address = String(q.account ?? "").trim();
  const tag = q.tag;
  if (!isValidClassicAddress(address)) return res.status(400).json({ error: "Enter a valid XRPL classic address." });
  if (tag !== undefined && (!/^\d{1,10}$/.test(String(tag)) || Number(tag) > 4294967295)) {
    return res.status(400).json({ error: "Use a destination tag from 0 to 4294967295." });
  }
  const report = {
    schema: "noshashi.destination-preflight.v1",
    network: "XRPL Mainnet",
    destination: address,
    supplied_tag: tag === undefined ? null : Number(tag),
    scope: "Recipient settings for direct XRP payments. Tag ownership, funding, sender authorization and transaction execution are outside this check.",
  };
  try {
    const { result, endpoint } = await rippleRpcWithSource("account_info", { account: address, ledger_index: "validated" }, 6000);
    const flags = result.account_data?.Flags;
    const index = Number(result.ledger_index);
    if (result.validated !== true || !Number.isSafeInteger(index) || index < 1 ||
        result.account_data?.Account !== address || !Number.isInteger(flags) || flags < 0 || flags > 0xffffffff) {
      return res.status(502).json({ error: "Could not verify the destination against a validated ledger." });
    }
    const checks = {
      requires_destination_tag: Boolean(flags & REQUIRE_TAG),
      deposit_authorization: Boolean(flags & DEPOSIT_AUTH),
      prefers_no_xrp: Boolean(flags & DISALLOW_XRP),
    };
    const findings = [];
    if (checks.requires_destination_tag && tag === undefined) findings.push("DESTINATION_TAG_REQUIRED");
    if (checks.deposit_authorization) findings.push("DEPOSIT_AUTHORIZATION_NEEDS_REVIEW");
    if (checks.prefers_no_xrp) findings.push("RECIPIENT_PREFERS_NO_XRP");
    return reply(res, { ...report, verdict: findings.length ? "REVIEW" : "NO_SETTING_ISSUE_FOUND", checks, findings, ledger_index: index, source: endpoint });
  } catch (error) {
    if (error?.code === "actNotFound") return reply(res, { ...report, verdict: "REVIEW", findings: ["ACCOUNT_NOT_FOUND"], ledger_index: null });
    return res.status(503).json({ error: "XRPL account data is temporarily unavailable." });
  }
}

function receiptAmount(raw) {
  const amount = parseAmount(raw);
  if (!amount) return null;
  if (typeof raw === "string") return { currency: "XRP", drops: raw };
  if (raw.mpt_issuance_id) return { mpt_issuance_id: raw.mpt_issuance_id, value: amount.value };
  return amount;
}
function amountComparison(a, b) {
  if (!a || !b) return "UNKNOWN";
  if (a.currency !== b.currency || a.issuer !== b.issuer ||
      (a.mpt_issuance_id ?? "").toUpperCase() !== (b.mpt_issuance_id ?? "").toUpperCase()) return "INCOMPARABLE";
  const result = compareDecimal(plainDecimal(a.drops ?? a.value), plainDecimal(b.drops ?? b.value));
  return result < 0 ? "LESS" : result > 0 ? "GREATER" : "EXACT";
}

// Shared shaping validates the requested identity before returning derived fields.
export function shapePaymentReceipt(result, endpoint, hash) {
    if (!result || typeof result !== "object") return { status: 409, error: "Invalid ledger evidence." };
    const tx = result.tx_json ?? result;
    const index = Number(result.ledger_index ?? tx.ledger_index);
    const meta = result.meta;
    if (result.validated !== true || !Number.isSafeInteger(index) || index < 1 ||
        String(result.hash ?? tx.hash).toUpperCase() !== hash ||
        (tx.hash !== undefined && String(tx.hash).toUpperCase() !== hash) ||
        (tx.ledger_index !== undefined && Number(tx.ledger_index) !== index)) {
      return { status: 409, error: "The transaction could not be confirmed in a validated ledger." };
    }
    if (tx.TransactionType !== "Payment") return { status: 422, error: "This transaction is not an XRPL Payment." };
    if (!/^(?:tesSUCCESS|tec[A-Z0-9_]+)$/.test(meta?.TransactionResult ?? "")) return { status: 502, error: "Payment metadata was unavailable." };
    const success = meta.TransactionResult === "tesSUCCESS";
    const delivered = receiptAmount(meta.delivered_amount);
    const requested = receiptAmount(tx.DeliverMax ?? tx.Amount);
    // v1 and v2 aliases must not silently disagree when both are returned.
    const consistent = tx.DeliverMax === undefined || tx.Amount === undefined ||
      amountComparison(receiptAmount(tx.DeliverMax), receiptAmount(tx.Amount)) === "EXACT";
    const requestedAmount = consistent ? requested : null;
    const flags = Number.isInteger(tx.Flags) && tx.Flags >= 0 && tx.Flags <= 0xffffffff
      ? Boolean(tx.Flags & 0x00020000) : null;
    return { report: {
      schema: "noshashi.payment-receipt.v1", network: "XRPL Mainnet", transaction_hash: hash,
      ledger_index: index, source: endpoint, sender: isValidClassicAddress(tx.Account) ? tx.Account : null, destination: isValidClassicAddress(tx.Destination) ? tx.Destination : null,
      destination_tag: Number.isInteger(tx.DestinationTag) && tx.DestinationTag >= 0 && tx.DestinationTag <= 0xffffffff ? tx.DestinationTag : null, transaction_result: meta.TransactionResult,
      status: !success ? "FAILED" : delivered ? "DELIVERED" : "AMOUNT_UNAVAILABLE",
      delivered_amount: success ? delivered : null,
      requested_amount: requestedAmount, partial_payment_flag: flags,
      amount_comparison: success ? amountComparison(delivered, requestedAmount) : "UNKNOWN",
      requested_amount_scope: "Requested maximum from the transaction, never a substitute for delivered metadata.",
      scope: "One configured ledger source; not independent corroboration or proof of internal credit.",
    }};
}

// Exactly one provider and one latest validated ledger, never expanded JSON
// or an arbitrary proxy. No claim the sample represents all payments.
const SAMPLE_CAP = 5, SAMPLE_BYTES = 1_048_576, SAMPLE_TTL = 20_000;
const SAMPLE_SCOPE = "First confirmed successful payment with usable delivered metadata among up to five transaction hashes from one recent validated ledger; not a complete scan.";
const missingSample = (code, sampling = null) => ({ status: 503, body: {
  status: "UNRESOLVED", code, error: code === "NO_SAMPLE_IN_CHECKED_SCOPE" ?
    "No usable successful payment was found in the bounded recent sample. Enter a known hash or try again later." :
    "Recent payment evidence is incomplete or unavailable. Enter a known hash or try again later.",
  ...(sampling ? { sampling } : {}),
} });

export function createRecentPaymentReader({ rpc = rippleRpcWithSource, now = Date.now, allowStart = () => ({ok:true}) } = {}) {
  let cache = null, pending = null;
  async function load() {
    const deadline = now() + 8000;
    let context = null;
    try {
      const {result, endpoint} = await rpc("ledger", {ledger_index:"validated",transactions:true,expand:false}, 1800,
        {maxBytes:SAMPLE_BYTES,singleProvider:true});
      const ledger = result?.ledger, index=Number(ledger?.ledger_index);
      const close = Number(ledger?.close_time), closedAt=(close+946684800)*1000;
      const hashes=ledger?.transactions;
      if (result?.validated!==true || ledger?.closed===false || !Number.isSafeInteger(index) || index<1 ||
          (result.ledger_index!==undefined && Number(result.ledger_index)!==index) ||
          !Number.isSafeInteger(close) || close<0 || now()-closedAt>75000 || closedAt-now()>15000 ||
          !/^([A-Fa-f0-9]{64})$/.test(ledger?.ledger_hash??"") ||
          !Array.isArray(hashes) || hashes.length>12000 || hashes.some(h=>typeof h!=="string"||!/^[A-Fa-f0-9]{64}$/.test(h)) ||
          new Set(hashes.map(h=>h.toUpperCase())).size!==hashes.length) return missingSample("INCOMPLETE_READ");
      context={ledger_index:index, ledger_hash:ledger.ledger_hash.toUpperCase(), closed_at:new Date(closedAt).toISOString(),
        total_hashes:hashes.length, checked_hashes:0, unavailable_hashes:0, limit:SAMPLE_CAP, scope:SAMPLE_SCOPE};
      for (const h of hashes.slice(0,SAMPLE_CAP)) {
        const left=deadline-now();
        if (left<150) return missingSample("INCOMPLETE_READ",context);
        context.checked_hashes++;
        try {
          const hash=h.toUpperCase();
          const read=await rpc("tx",{transaction:hash,binary:false},Math.min(1200,left),
            {maxBytes:SAMPLE_BYTES,singleProvider:true,sourceOnly:endpoint});
          if(now()>deadline)return missingSample("INCOMPLETE_READ",context);
          if(read.endpoint!==endpoint || read.result?.validated!==true ||
             Number(read.result?.ledger_index??read.result?.tx_json?.ledger_index)!==index ||
             String(read.result?.hash??read.result?.tx_json?.hash).toUpperCase()!==hash ||
             (read.result?.ledger_hash!==undefined && String(read.result.ledger_hash).toUpperCase()!==context.ledger_hash)) {
            context.unavailable_hashes++; continue;
          }
          const shaped=shapePaymentReceipt(read.result,endpoint,hash);
          if(shaped.status===422)continue; // verified non-payment
          if(!shaped.report){context.unavailable_hashes++;continue;}
          if(shaped.report.status==="DELIVERED"){
            return {status:200,body:{...shaped.report,sampling:{...context,selected_at:new Date(now()).toISOString()}}};
          }
          if(shaped.report.status==="AMOUNT_UNAVAILABLE")context.unavailable_hashes++;
        } catch { context.unavailable_hashes++; }
      }
      return missingSample(context.unavailable_hashes ? "INCOMPLETE_READ" : "NO_SAMPLE_IN_CHECKED_SCOPE",context);
    } catch { return missingSample("INCOMPLETE_READ",context); }
  }
  return async function read() {
    const mode=commercialLedger()?"commercial":"evaluation";
    const t=now();if(cache?.mode===mode&&t<cache.until&&
      (cache.value.status!==200 || !cache.value.body.sampling || t-Date.parse(cache.value.body.sampling.closed_at)<=75000))return cache.value;
    if(pending?.mode===mode)return pending.promise;
    const gate=allowStart();
    if(!gate.ok)return {status:429,retryAfter:gate.retryAfter,body:{error:"Recent sample provider budget reached; retry later."}};
    const promise=load().then(value=>{cache={mode,until:now()+SAMPLE_TTL,value};return value;})
      .finally(()=>{if(pending?.promise===promise)pending=null;});
    pending={mode,promise};return promise;
  };
}
const recentPayment = createRecentPaymentReader({allowStart:()=>take("recent-payment:instance-budget",{limit:4})});

export async function paymentReceipt(req, res) {
  if (!begin(req, res, "payment-receipt")) return;
  const q=queryOf(req);
  if(Object.keys(q).some(k=>!["hash","sample","tool","__path"].includes(k)) ||
     (q.tool!==undefined && q.tool!=="v1/payment-receipt") ||
     (q.hash!==undefined&&typeof q.hash!=="string") ||
     (q.sample!==undefined&&q.sample!=="recent")) return res.status(400).json({error:"Use only hash or sample=recent."});
  const params=new URL(req.url||"/","http://localhost").searchParams;
  if(["hash","sample","tool"].some(k=>params.getAll(k).length>1))return res.status(400).json({error:"Repeated parameters are not allowed."});
  if(q.sample==="recent"){
    if(q.hash!==undefined)return res.status(400).json({error:"Choose hash or sample=recent, not both."});
    const budget=take("recent-payment:"+clientKey(req),{limit:4});
    if(!budget.ok){res.setHeader("Retry-After",String(budget.retryAfter));return res.status(429).json({error:"Recent sample limit reached; retry later."});}
    const output=await recentPayment();
    if(output.status!==200){if(output.retryAfter)res.setHeader("Retry-After",String(output.retryAfter));return res.status(output.status).json(output.body);}
    return reply(res,output.body);
  }
  const hash=String(q.hash??"").trim().toUpperCase();
  if(!HASH.test(hash))return res.status(400).json({error:"Enter a 64-character transaction hash."});
  try {
    const {result,endpoint}=await rippleRpcWithSource("tx",{transaction:hash,binary:false},6000,{maxBytes:SAMPLE_BYTES});
    const shaped=shapePaymentReceipt(result,endpoint,hash);
    if(!shaped.report)return res.status(shaped.status).json({error:shaped.error});
    return reply(res,shaped.report);
  } catch (error) {
    if (commercialHistoryUnavailable(error)) return res.status(503).json({ status: "UNRESOLVED", code: "HISTORY_UNAVAILABLE", error: HISTORY_UNAVAILABLE });
    if (error?.code === "txnNotFound") return res.status(404).json({ error: "Transaction not found on the queried XRPL node." });
    return res.status(503).json({ error: "XRPL transaction data is temporarily unavailable." });
  }
}
