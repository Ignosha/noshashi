/* NOSHASHI Cloudflare migration candidate. Existing production domain stays on
 * Vercel until parity, commercial RPC and customer-auth/payment gates pass. */
import config from "../vercel.json";
import { summaryResponse } from "../api/_lib/ledger-summary.js";
import { hasCommercialLedgerCredential, hasCommercialXrplCredential } from "../api/_lib/ledger-provider.js";
import { commercialCsp } from "./commercial-csp.mjs";
import authority from "../api/authority.js";
import tools from "../api/tools.js";
import locale from "../api/locale.js";
import projectFeed from "../api/project-feed.js";
import xrpMarket from "../api/xrp-market.js";
import xrpNews from "../api/xrp-news.js";
import contact from "../api/contact.js";
import contactStatus from "../api/contact-status.js";
import subscribe from "../api/subscribe.js";
import stripeStatus from "../api/stripe-status.js";
import checkout from "../api/create-checkout-session.js";
import supportChat from "../api/support-chat.js";

const handlers = new Map([
  ["/api/authority",authority], ["/api/locale",locale],
  ["/api/project-feed",projectFeed], ["/api/xrp-market",xrpMarket],
  ["/api/xrp-news",xrpNews], ["/api/contact",contact],
  ["/api/contact-status",contactStatus], ["/api/subscribe",subscribe],
  ["/api/stripe-status",stripeStatus], ["/api/support-chat",supportChat],
]);
const rewrites = new Map(config.rewrites.map(({source,destination}) => [source,new URL(destination,"https://noshashi.app")]));
const baseSecurity = config.headers[0].headers;
const specialHeaderRules = [
 [p=>p==="/withdrawal-rehearsal"||p.startsWith("/withdrawal-rehearsal/"),config.headers[1]],
 [p=>p==="/console/linux"||p.startsWith("/console/linux/"),config.headers[3]],
 [p=>p==="/intelligence"||p.startsWith("/intelligence/"),config.headers[5]],
 [p=>p==="/academy/app"||p.startsWith("/academy/app/"),config.headers[7]],
 [p=>p==="/academy/app/workstation"||p.startsWith("/academy/app/workstation/"),config.headers[8]],
 [p=>p.startsWith("/fonts/"),config.headers[9]],
 [p=>p.startsWith("/assets/"),config.headers[10]],
 [p=>p.startsWith("/embed/"),config.headers[11]],
];
function secure(headers,path,{candidate=false}={}) {
  const h = new Headers(headers);
  for(const {key,value} of baseSecurity) h.set(key,value);
  for(const [match,rule] of specialHeaderRules) if(match(path)) for(const {key,value} of rule.headers) h.set(key,value);
  if(candidate) h.set("X-Robots-Tag","noindex, nofollow");
  else if(h.has("Content-Security-Policy")) h.set("Content-Security-Policy",commercialCsp(h.get("Content-Security-Policy")));
  h.set("X-Noshashi-Hosting","cloudflare");
  return h;
}
function json(body,status=200,extra={}) {
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...extra}});
}
function redirectFor(path) {
  if(path==="/login"||path.startsWith("/login/")||path==="/dashboard"||path.startsWith("/dashboard/")||path==="/auth"||path==="/auth/"||(path.startsWith("/auth/")&&!path.startsWith("/auth/confirmed"))) return ["/",308];
  for(const [src,dst] of [["/support","/contact/"],["/updates","/status/"],["/roadmap","/progress/"]]) if(path===src||path===src+"/") return [dst,307];
  return null;
}
async function boundedBody(request,limit=65536) {
  if(!request.body) return undefined;
  if(Number(request.headers.get("Content-Length")??0)>limit) throw Object.assign(new Error("Request too large"),{code:413});
  const reader=request.body.getReader(), parts=[]; let size=0;
  try {
    for (;;) { const {done,value}=await reader.read(); if(done) break; size+=value.byteLength;
      if(size>limit){await reader.cancel();throw Object.assign(new Error("Request too large"),{code:413});} parts.push(value); }
  } finally {reader.releaseLock();}
  if(!size) return undefined;
  const bytes=new Uint8Array(size);let i=0;for(const p of parts){bytes.set(p,i);i+=p.byteLength;}
  const text=new TextDecoder().decode(bytes),type=request.headers.get("content-type")??"";
  if(type.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(text));
  // Existing handlers parse JSON strings and produce their own 400 errors.
  if(type.includes("application/json")) {try{return JSON.parse(text)}catch{return text}}
  return text;
}
function responseShim(path,method){
  let saved, status=200;const headers=new Headers({"Cache-Control":"no-store"});
  const res={status(code){status=code;return res;},setHeader(key,val){headers.set(key,Array.isArray(val)?val.join(", "):String(val));return res;},
    getHeader(key){return headers.get(key);},
    json(value){headers.set("Content-Type","application/json; charset=utf-8");if(path==="/api/contact"&&value&&typeof value==="object"){value={...value};delete value.route;delete value.configure;}saved=JSON.stringify(value);return res;},
    send(value){saved=value;return res;},end(value){saved=value??null;return res;},
    redirect(code,url){status=typeof code==="number"?code:302;headers.set("Location",url??code);saved=null;return res;},
    finish(){return new Response(method==="HEAD"||[204,205,304].includes(status)?null:saved??null,{status,headers});}};
  return res;
}
async function invoke(request,url,handler,path) {
  const headers=Object.fromEntries(request.headers);
  // Do not trust caller-supplied forwarded addresses when limiting requests.
  delete headers["x-forwarded-for"];delete headers["x-real-ip"];
  const ip=request.headers.get("cf-connecting-ip")??"unknown";
  headers["x-forwarded-for"]=ip;headers.host=url.host;
  let body;
  try {body=await boundedBody(request,path==="/api/contact"?16384:65536)} catch(e){return json({error:e.code===413?"Request too large":"Invalid request"},e.code===413?413:400)}
  const req={method:request.method,url:url.pathname+url.search,headers,body,query:Object.fromEntries(url.searchParams),socket:{remoteAddress:ip}};
  const res=responseShim(path,request.method);
  await handler(req,res); return res.finish();
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url), path=url.pathname.replace(/\/$/,"")||"/";
    const candidate=env.PRODUCTION_READY!=="true";
    let response;
    try {
      // Hostname is enforced even when a misconfigured route points here.
      if(!candidate&&!["www.noshashi.app","noshashi.app"].includes(url.hostname)) {
        response=json({error:"Not found"},404);
      } else if(path==="/api/ledger-summary"){
        response=await summaryResponse(request,env,{cache:globalThis.caches?.default});
      } else if(path==="/api/create-checkout-session"){
        // The candidate is incapable of live checkout even with a live key attached.
        // Explicit owner-approved cutover gates are required on the canonical host.
        if(candidate||env.CHECKOUT_ENABLED!=="true"||env.VERCEL_ENV!=="production"||env.NOSHASHI_COMMERCIAL_LEDGER_REQUIRED!=="true"||env.NOSHASHI_COMMERCIAL_LEDGER_VERIFIED!=="true"||!hasCommercialLedgerCredential(env)||!hasCommercialXrplCredential(env)||!/^rk_live_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY??"")){
          response=json({error:"Card checkout is paused on this deployment.",requestAccess:"https://www.noshashi.app/contact/?topic=institutions"},503);
        } else if(request.method==="POST"&&((request.headers.get("origin")&&request.headers.get("origin")!==url.origin)||request.headers.get("sec-fetch-site")==="cross-site")){
          response=json({error:"Forbidden"},403);
        } else {
          response=await invoke(request,url,checkout,path);
        }
      } else if(path==="/api/tools"){
        response=json({error:"Not found"},404);
      } else if(path==="/api/contact"&&request.method==="POST"){
        const origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
        if((origin&&origin!==url.origin)||site==="cross-site") response=json({error:"Forbidden"},403);
        else if(!(request.headers.get("content-type")??"").toLowerCase().includes("application/json")) response=json({error:"JSON required"},415);
        else if(!env.CONTACT_RATE_LIMIT) response=json({error:"Contact temporarily unavailable",mailto:"institutions@noshashi.app"},503);
        else {
          const ip=request.headers.get("cf-connecting-ip")??"unknown";
          const {success}=await env.CONTACT_RATE_LIMIT.limit({key:ip});
          response=success?await invoke(request,url,contact,path):json({error:"Too many messages. Try again later."},429,{"Retry-After":"60"});
        }
      } else if(rewrites.has(path)&&!candidate&&env.NOSHASHI_COMMERCIAL_LEDGER_REQUIRED!=="true"){
        response=json({error:"Authorized ledger data is not configured for this deployment."},503);
      } else if(rewrites.has(path)){
        const target=rewrites.get(path);
        // Rewrites are authoritative: ignore injected tool/mode arguments.
        for(const [key,value] of target.searchParams) url.searchParams.set(key,value);
        response=await invoke(request,url,target.pathname==="/api/tools"?tools:supportChat,path);
      } else if(!candidate&&["/api/authority","/api/xrp-market"].includes(path)&&env.NOSHASHI_COMMERCIAL_LEDGER_REQUIRED!=="true"){
        response=json({error:"Authorized ledger data is not configured for this deployment."},503);
      } else if(handlers.has(path)){
        response=await invoke(request,url,handlers.get(path),path);
      } else if(path.startsWith("/api/")){
        response=json({error:"Not found"},404);
      } else if(redirectFor(path)) {
        const [location,status]=redirectFor(path);response=new Response(null,{status,headers:{Location:location}});
      } else if(request.method!=="GET"&&request.method!=="HEAD"){
        response=json({error:"Method not allowed"},405,{"Allow":"GET, HEAD"});
      } else {
        response=await env.ASSETS.fetch(request);
      }
    } catch(error) {
      // Never expose error strings, tokens, submitted records or secrets.
      console.error(JSON.stringify({event:"request_failed",path:path.startsWith("/api/")?"api":"asset"}));
      response=json({error:"Service temporarily unavailable"},502);
    }
    return new Response(request.method==="HEAD"?null:response.body,{status:response.status,headers:secure(response.headers,url.pathname,{candidate})});
  }
};
