const SOURCES=new Set(["https://xrplcluster.com","https://s1.ripple.com:51234","https://s2.ripple.com:51234","https://rpc.ankr.com/xrp_mainnet"]);
const address=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const hash=/^[A-F0-9]{64}$/;
const balance=/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]{1,3})?$/;
const currency=/^(?:[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}|[A-F0-9]{40})$/;
const canonical=v=>Array.isArray(v)?"["+v.map(canonical).join(",")+"]":v&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}":JSON.stringify(v??null);
const count=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const bool=v=>v===true||v===false||v===null;
export async function verifyTrustlineReceipt(r,account){
 if(!r||r.schema!=="noshashi.account-trustlines.v1"||r.network!=="XRPL Mainnet"||r.account!==account||!address.test(account)||
    !SOURCES.has(r.source)||!Number.isSafeInteger(r.ledger_index)||r.ledger_index<1||
    (r.ledger_hash!==null&&!hash.test(r.ledger_hash))||!Number.isFinite(Date.parse(r.observed_at))||
    !["PARTIAL","COMPLETE_TRUSTLINES"].includes(r.coverage)||r.page_limit!==200||r.display_limit!==60||
    !count(r.rows_checked,200)||!count(r.rows_shown,60)||r.rows_shown!==Math.min(r.rows_checked,60)||
    typeof r.additional_page_indicated!=="boolean"||
    (r.coverage==="COMPLETE_TRUSTLINES"&&(r.additional_page_indicated||r.rows_checked>=200||r.rows_shown!==r.rows_checked))||
    !Array.isArray(r.lines)||r.lines.length!==r.rows_shown||typeof r.scope!=="string"||
    r.peer_controls?.limit!==4||!count(r.peer_controls.unique_peers,60)||!count(r.peer_controls.attempted,4)||
    !count(r.peer_controls.verified,r.peer_controls.attempted)||r.peer_controls.attempted>r.peer_controls.unique_peers||
    r.receipt?.algorithm!=="SHA-256"||!hash.test(r.receipt.digest??""))throw new Error("Incomplete trust-line evidence.");
 const seen=new Set(),peers=new Set(),verified=new Set();
 for(const l of r.lines){
   const key=l?.peer+":"+l?.currency;
   if(!l||!address.test(l.peer)||l.peer===account||!currency.test(l.currency)||l.currency==="XRP"||/^0{40}$/.test(l.currency)||
      typeof l.balance!=="string"||l.balance.length>129||!balance.test(l.balance)||seen.has(key)||
      !bool(l.peer_freeze)||!bool(l.peer_deep_freeze)||(l.peer_controls!==null&&
        (!l.peer_controls||["no_freeze","global_freeze","allow_clawback"].some(k=>typeof l.peer_controls[k]!=="boolean"))))throw new Error("Invalid trust-line row.");
   seen.add(key);peers.add(l.peer);if(l.peer_controls!==null)verified.add(l.peer);
 }
 if(peers.size!==r.peer_controls.unique_peers||verified.size!==r.peer_controls.verified)throw new Error("Inconsistent peer coverage.");
 const {receipt,...body}=r;const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(body)));
 const digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
 if(digest!==receipt.digest)throw new Error("Trust-line receipt hash does not match.");
 return r;
}
export async function readTrustlines(account,fetcher=fetch){
 if(!address.test(account))throw new Error("Enter an XRPL classic account.");
 const res=await fetcher("/api/v1/account-trustlines?account="+encodeURIComponent(account),{credentials:"omit",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),headers:{Accept:"application/json"}});
 const body=await res.json();if(!res.ok)throw new Error(body?.error||"Validated trust-line evidence unavailable.");
 return verifyTrustlineReceipt(body,account);
}
export function coverageExplanation(r){
 if(!r.rows_checked)return r.coverage==="COMPLETE_TRUSTLINES"?"The validated response reported no trust lines. This does not cover XRP, MPT or other assets.":"No trust lines were returned in this incomplete page; holdings remain unknown.";
 return (r.coverage==="PARTIAL"?"Limited trust-line coverage. ":"Validated trust-line page. ")+r.rows_shown+" of "+r.rows_checked+
    " checked rows shown"+(r.additional_page_indicated?"; more pages indicated": "")+". Native XRP, MPT and off-ledger assets are not covered.";
}
