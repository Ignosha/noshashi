import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import config from "../vercel.json" with {type:"json"};
const require=createRequire(process.env.MINIFLARE_PACKAGE_JSON??import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
let checks=0, mails=[];
const assetFirst=process.argv.includes("--asset-first");
const routeConfig=assetFirst?JSON.parse(readFileSync(new URL("./asset-routing.json",import.meta.url),"utf8")):null;
const opts=convertV4MiniflareOptions({workers:[{name:"candidate",modules:true,scriptPath:fileURLToPath(new URL("./worker.bundle.mjs",import.meta.url)),compatibilityDate:"2026-12-17",compatibilityFlags:["nodejs_compat"],bindings:{RESEND_API_KEY:"re_MOCK_ONLY",CONTACT_TO:"owner@example.invalid",PUBLIC_SITE_URL:"https://www.noshashi.app",PRODUCTION_READY:"false"},ratelimits:{CONTACT_RATE_LIMIT:{namespace_id:"87651290",simple:{limit:5,period:60}}},assets:{directory:fileURLToPath(new URL("../site",import.meta.url)),binding:"ASSETS",run_worker_first:routeConfig?.run_worker_first??true,assetConfig:{html_handling:"auto-trailing-slash",not_found_handling:"none"}},outboundService:async req=>{
 const u=new URL(req.url);
 if(u.hostname==="api.resend.com"&&u.pathname==="/emails") { const b=await req.json();mails.push({to:b.to,subject:b.subject,reply_to:b.reply_to});return Response.json({id:"synthetic-only"}); }
 return new Response("mock outbound refused",{status:503});
}}]});
opts.workers[0].config.assets.hasUserWorker=true;
opts.workers[0].config.assets.htmlHandling="auto-trailing-slash";
opts.workers[0].config.assets.notFoundHandling="none";
opts.workers[0].dev.stripCfConnectingIp=false;
const mf=new Miniflare(opts);
const request=(path,options={})=>mf.dispatchFetch("https://candidate.example.invalid"+path,{redirect:"manual",...options});
const status=async(path,expected,options)=>{const r=await request(path,options);if(r.status!==expected)console.log(path,r.status,(await r.clone().text()).slice(0,2000));assert.equal(r.status,expected,path);checks++;return r;};
try{
 for(const path of ["/","/pricing/","/certificate/","/stellar/","/developers/","/academy/app/","/academy/app/workstation/","/design-partners/","/marketplace/","/guides/"]){const r=await status(path,200);assert.match(r.headers.get("x-robots-tag"),/noindex/);checks++;}
 const offline=await status("/withdrawal-rehearsal/",200);assert.match(offline.headers.get("content-security-policy"),/form-action 'none'/);checks++;
 const academy=await status("/academy/app/workstation/",200);assert.match(academy.headers.get("content-security-policy"),/frame-ancestors 'self'/);checks++;
 for(const p of ["/login","/login/foo","/dashboard","/auth/foo"]) await status(p,308);
 for(const p of ["/support","/updates","/roadmap"]) await status(p,307);
 await status("/api/tools?tool=mcp",404);
 await status("/api/create-checkout-session",503,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
 await status("/api/contact",405);
 const contactStatus=await status("/api/contact-status",200);assert.equal((await contactStatus.json()).deliveryReady,true);checks++;
 const body={name:"Synthetic",email:"sender@example.invalid",topic:"institutions",subject:"Migration mock",message:"A synthetic test message only.",elapsed:5000};
 function post(b,origin="https://candidate.example.invalid",ip="192.0.2.1"){return{method:"POST",headers:{"Content-Type":"application/json","Origin":origin,"CF-Connecting-IP":ip},body:JSON.stringify(b)}}
 await status("/api/contact",403,post(body,"https://example.invalid"));
 await status("/api/contact",415,{method:"POST",body:"test"});
 await status("/api/contact",400,post({...body,email:"bad"}));
 await status("/api/contact",200,post({...body,company_website:"spam"}));
 assert.equal(mails.length,0);checks++;
 const success=await status("/api/contact",200,post(body));const delivered=await success.json();assert.equal(delivered.ok,true);assert.equal(delivered.route,undefined);assert.equal(mails.length,1);assert.deepEqual(mails[0].to,["owner@example.invalid"]);checks+=4;
 await status("/api/contact",413,post({...body,message:"x".repeat(20000)},"https://candidate.example.invalid","192.0.2.2"));
 await status("/api/v1/stablecoin/controls?asset=bad",400);
 const rpc=await status("/mcp",200,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{}})});
 assert.ok((await rpc.json()).result.tools.some(t=>t.name.includes("stellar")));checks++;
 for(const {source} of config.rewrites){const r=await request(source,{method:"PUT",headers:{"Content-Type":"application/json"},body:"{}"});assert.ok([400,403,404,405,413,415,503].includes(r.status),source+" "+r.status);checks++;}
 assert.equal(mails.length,1);checks++;
 console.log(JSON.stringify({checks,mockEmails:mails.length,realOutbound:false}));
} finally {await mf.dispose()}
