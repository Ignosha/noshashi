// Derived, bounded first-page evidence. No raw ledger relay or caller cursor.
import { rippleRpcWithSource } from "../authority.js";
import { begin, reply } from "../ledger-response.js";
import { queryOf } from "../query.js";
import { clientKey, take } from "../rate-limit.js";
import { isValidClassicAddress } from "../classic-address.js";
import { parseAmount } from "../delivered.js";
import { PUBLIC_XRPL_SOURCES, ANKR_XRPL_SOURCE } from "../ledger-provider.js";

const PAGE_LIMIT=200, DISPLAY_LIMIT=60, CONTROL_LIMIT=4, MAX_BYTES=1_048_576;
const SOURCES=new Set([...PUBLIC_XRPL_SOURCES,ANKR_XRPL_SOURCE]);
const HASH=/^[A-Fa-f0-9]{64}$/;
const validIndex=value=>Number.isSafeInteger(Number(value))&&Number(value)>0&&/^\d+$/.test(String(value));
const bool=value=>typeof value==="boolean"?value:null;

export function shapeTrustlinePage(result, account, endpoint) {
  if(!SOURCES.has(endpoint)||result?.validated!==true||result.account!==account||!validIndex(result.ledger_index)||
      !Array.isArray(result.lines)||result.lines.length>PAGE_LIMIT||
      (result.ledger_hash!==undefined&&!HASH.test(result.ledger_hash)))return null;
  const seen=new Set(),lines=[];
  for(const line of result.lines){
    if(!line||!isValidClassicAddress(line.account)||line.account===account||typeof line.balance!=="string"||line.balance.length>129||
        typeof line.currency!=="string")return null;
    const currency= /^[A-Fa-f0-9]{40}$/.test(line.currency)?line.currency.toUpperCase():line.currency;
    const unsigned=line.balance.replace(/^-/,"");
    if(!parseAmount({currency,issuer:line.account,value:unsigned}))return null;
    const key=line.account+":"+currency;if(seen.has(key))return null;seen.add(key);
    lines.push({peer:line.account,currency,balance:line.balance,peer_freeze:bool(line.freeze_peer),peer_deep_freeze:bool(line.deep_freeze_peer)});
  }
  const nextPage=result.marker!==undefined&&result.marker!==null;
  return {schema:"noshashi.account-trustlines.v1",network:"XRPL Mainnet",account,source:endpoint,
    ledger_index:Number(result.ledger_index),ledger_hash:result.ledger_hash?.toUpperCase()??null,
    coverage:nextPage||lines.length>=PAGE_LIMIT||lines.length>DISPLAY_LIMIT?"PARTIAL":"COMPLETE_TRUSTLINES",
    page_limit:PAGE_LIMIT,display_limit:DISPLAY_LIMIT,rows_checked:lines.length,rows_shown:Math.min(lines.length,DISPLAY_LIMIT),
    additional_page_indicated:nextPage,lines:lines.slice(0,DISPLAY_LIMIT),
    scope:"First validated account_lines page only, at most 60 displayed trust lines; no native XRP balances, MPT holdings, off-ledger liabilities or total assets. Peer settings are limited same-ledger observations, not proof of issuer security or independent corroboration."};
}
export async function readTrustlines(account,{rpc=rippleRpcWithSource,now=Date.now}={}){
  const deadline=now()+8000;
  const {result,endpoint}=await rpc("account_lines",{account,ledger_index:"validated",limit:PAGE_LIMIT},2800,{maxBytes:MAX_BYTES,singleProvider:true});
  const report=shapeTrustlinePage(result,account,endpoint);
  if(!report)return null;
  const validatedIndex=report.ledger_index;
  const peers=[...new Set(report.lines.map(l=>l.peer))],selected=peers.slice(0,CONTROL_LIMIT),controls=new Map();
  let attempted=0;
  for(const peer of selected){
    const left=deadline-now();
    if(left<200)break;
    attempted++;
    try{
      const read=await rpc("account_info",{account:peer,ledger_index:validatedIndex},Math.min(1200,left),
        {maxBytes:MAX_BYTES,singleProvider:true,sourceOnly:endpoint});
      const r=read.result,flags=r?.account_data?.Flags;
      if(read.endpoint!==endpoint||r?.validated!==true||!validIndex(r.ledger_index)||Number(r.ledger_index)!==validatedIndex||
          r.account_data?.Account!==peer||!Number.isInteger(flags)||flags<0||flags>0xffffffff||
          (report.ledger_hash!==null&&r.ledger_hash!==undefined&&String(r.ledger_hash).toUpperCase()!==report.ledger_hash))continue;
      controls.set(peer,{no_freeze:Boolean(flags&0x00200000),global_freeze:Boolean(flags&0x00400000),allow_clawback:Boolean(flags&0x80000000)});
    }catch{/* A failed peer read cannot imply absence of controls. */}
  }
  return {...report,observed_at:new Date(now()).toISOString(),
    peer_controls:{unique_peers:peers.length,attempted,verified:controls.size,limit:CONTROL_LIMIT},
    lines:report.lines.map(l=>({...l,peer_controls:controls.get(l.peer)??null}))};
}
export default async function accountTrustlines(req,res){
  if(!begin(req,res,"account-trustlines"))return;
  const q=queryOf(req);
  if(Object.keys(q).some(k=>!["account","tool","__path"].includes(k))||(q.tool!==undefined&&q.tool!=="v1/account-trustlines")||
     typeof q.account!=="string"||!isValidClassicAddress(q.account)||new URL(req.url||"/","http://localhost").searchParams.getAll("account").length>1){
    return res.status(400).json({error:"Enter a checksum-valid XRPL classic account, with no other parameters."});
  }
  for(const key of ["trustlines:caller:"+clientKey(req),"trustlines:instance"]){
    const gate=take(key,{limit:key.endsWith(":instance")?12:4});
    if(!gate.ok){res.setHeader("Retry-After",String(gate.retryAfter));return res.status(429).json({error:"Trust-line reading limit reached; retry later."});}
  }
  try{
    const result=await readTrustlines(q.account);
    if(!result)return res.status(503).json({status:"UNRESOLVED",error:"Validated trust-line evidence was incomplete or unreadable; no holdings conclusion."});
    return reply(res,result);
  }catch{
    return res.status(503).json({status:"UNRESOLVED",error:"Configured ledger provider could not establish trust-line evidence; no holdings conclusion."});
  }
}
