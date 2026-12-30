// Same-origin derived evidence, no arbitrary RPC or public-node fallback.
const SOURCES = new Set(["https://xrplcluster.com","https://s1.ripple.com:51234","https://s2.ripple.com:51234","https://rpc.ankr.com/xrp_mainnet"]);
const HASH = /^[A-F0-9]{64}$/;
const canonical = value => Array.isArray(value) ? "["+value.map(canonical).join(",")+"]" :
  value && typeof value === "object" ? "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonical(value[key])).join(",")+"}" : JSON.stringify(value??null);
const integer = value => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value);
const decimal = value => typeof value === "string" && value.length<=128 && /^(0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]{1,3})?$/.test(value);
function amountValid(a) {
  if (a===null) return true;
  if (!a || typeof a!=="object" || Array.isArray(a)) return false;
  if (a.currency==="XRP") return integer(a.drops) && BigInt(a.drops)<=100000000000000000n;
  if (a.mpt_issuance_id) return /^[A-Fa-f0-9]{48}$/.test(a.mpt_issuance_id)&&integer(a.value)&&BigInt(a.value)<=9223372036854775807n;
  return typeof a.currency==="string" && a.currency.length<=40 && typeof a.issuer==="string" && decimal(a.value);
}
export async function verifyPaymentReceipt(value, hash) {
  if (!value || value.schema!=="noshashi.payment-receipt.v1" || value.network!=="XRPL Mainnet" ||
      value.transaction_hash!==hash || !HASH.test(hash) || !Number.isSafeInteger(value.ledger_index) || value.ledger_index<1 ||
      !SOURCES.has(value.source) || !["DELIVERED","FAILED","AMOUNT_UNAVAILABLE"].includes(value.status) ||
      !/^(?:tesSUCCESS|tec[A-Z0-9_]+)$/.test(value.transaction_result??"") ||
      !amountValid(value.delivered_amount) || !amountValid(value.requested_amount) ||
      ![true,false,null].includes(value.partial_payment_flag) ||
      !["LESS","EXACT","GREATER","INCOMPARABLE","UNKNOWN"].includes(value.amount_comparison) ||
      (value.status==="DELIVERED")!==(value.transaction_result==="tesSUCCESS"&&value.delivered_amount!==null) ||
      (value.status==="FAILED")!==(value.transaction_result!=="tesSUCCESS") ||
      (value.status!=="DELIVERED"&&value.delivered_amount!==null) ||
      (value.amount_comparison!=="UNKNOWN"&&(!value.delivered_amount||!value.requested_amount)) ||
      value.receipt?.algorithm!=="SHA-256" || !HASH.test(value.receipt.digest??"")) throw new Error("Incomplete or invalid payment evidence.");
  const {receipt,...body}=value;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(body)));
  const digest=Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
  if(digest!==receipt.digest) throw new Error("Payment receipt hash does not match.");
  return value;
}
export async function readPaymentReceipt(hash, fetcher=fetch) {
  if(!HASH.test(hash))throw new Error("A transaction hash is 64 hexadecimal characters.");
  const signal=AbortSignal.timeout(10000);
  const res=await fetcher("/api/v1/payment-receipt?hash="+encodeURIComponent(hash),{credentials:"omit",redirect:"error",cache:"no-store",signal,headers:{Accept:"application/json"}});
  const value=await res.json();
  if(!res.ok)throw new Error(typeof value?.error==="string"?value.error:"Ledger evidence unavailable.");
  return verifyPaymentReceipt(value,hash);
}
// The sample has no caller-chosen hash: bind the returned receipt to the
// selected hash and verify the stated bounded coverage before displaying it.
export async function readRecentPayment(fetcher=fetch) {
  const res=await fetcher("/api/v1/payment-receipt?sample=recent",{credentials:"omit",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),headers:{Accept:"application/json"}});
  const value=await res.json();
  if(!res.ok)throw new Error(typeof value?.error==="string"?value.error:"Recent payment evidence unavailable.");
  const sample=value?.sampling;
  if(!sample || value.status!=="DELIVERED" || sample.ledger_index!==value.ledger_index ||
     !HASH.test(sample.ledger_hash??"") || sample.limit!==5 ||
     !Number.isSafeInteger(sample.checked_hashes) || sample.checked_hashes<1 || sample.checked_hashes>5 ||
     !Number.isSafeInteger(sample.total_hashes) || sample.total_hashes<sample.checked_hashes || sample.total_hashes>12000 ||
     !Number.isSafeInteger(sample.unavailable_hashes)||sample.unavailable_hashes<0||sample.unavailable_hashes>=sample.checked_hashes ||
     !Number.isFinite(Date.parse(sample.selected_at))||!Number.isFinite(Date.parse(sample.closed_at)) ||
     Date.now()-Date.parse(sample.closed_at)>90000||Date.parse(sample.closed_at)-Date.now()>15000 ||
     typeof sample.scope!=="string") throw new Error("Incomplete recent-payment sample evidence.");
  return verifyPaymentReceipt(value,value.transaction_hash);
}
export function sampleExplanation(r) {
  const s=r.sampling;
  return s ? "Recent sample: checked "+s.checked_hashes+" of "+s.total_hashes+" transaction hashes from ledger "+s.ledger_index+
    (s.unavailable_hashes?" ("+s.unavailable_hashes+" unavailable)":"")+". Not a complete scan or representative sample." : null;
}
export function formatReceiptAmount(a) {
  if(!a)return "Unavailable";
  if(a.currency==="XRP"){
    const raw=a.drops.padStart(7,"0");
    const frac=raw.slice(-6).replace(/0+$/,"");
    return raw.slice(0,-6)+(frac?"."+frac:"")+" XRP";
  }
  if(a.mpt_issuance_id)return a.value+" MPT ("+a.mpt_issuance_id+")";
  return a.value+" "+a.currency+" ("+a.issuer+")";
}
export function paymentExplanation(r) {
  if(r.status==="FAILED")return "The validated ledger recorded a failed transaction. No delivered amount is claimed.";
  if(r.status==="AMOUNT_UNAVAILABLE")return "The validated ledger did not provide a usable delivered amount; the requested maximum is not substituted.";
  if(r.amount_comparison==="LESS")return "The delivered amount is less than the requested maximum. Crediting the requested maximum would overstate the delivered amount.";
  if(r.amount_comparison==="EXACT")return "The delivered amount equals the requested maximum.";
  if(r.amount_comparison==="GREATER")return "The recorded delivery exceeds the requested amount; review the evidence before relying on it.";
  return "The delivered metadata is available, but comparison with the requested maximum is unavailable or involves a different asset.";
}
