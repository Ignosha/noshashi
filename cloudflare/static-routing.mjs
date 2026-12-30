/* Build production static headers and an explicit worker-first route list.
 * Do not use asset-first for private/noindex testing unless the entire
 * version is gated by Cloudflare Access and its asset headers add noindex. */
import {writeFileSync} from "node:fs";
import config from "../vercel.json" with {type:"json"};
import { commercialCsp } from "./commercial-csp.mjs";
const candidate=process.argv.includes("--candidate");
const lines=["/*",...config.headers[0].headers.map(({key,value})=>`  ${key}: ${!candidate&&key.toLowerCase()==="content-security-policy"?commercialCsp(value):value}`),"  X-Noshashi-Hosting: cloudflare",...(candidate?["  X-Robots-Tag: noindex, nofollow"]:[])];
// Do not duplicate Content-Security-Policy across matching _headers rules:
// sensitive pages go through the adapter where the header is replaced.
for(const [path,i] of [["/fonts/*",9],["/assets/*",10],["/embed/*",11]]) {
  lines.push("",path,...config.headers[i].headers.map(({key,value})=>`  ${key}: ${value}`));
}
writeFileSync("site/_headers",lines.join("\n")+"\n");
const runWorkerFirst=["/api","/api/*","/mcp","/mcp/*","/v1/verify-payment","/v1/verify-payment/*",
  "/login","/login/*","/dashboard","/dashboard/*","/auth","/auth/*","/support","/support/*","/updates","/updates/*","/roadmap","/roadmap/*",
  "/withdrawal-rehearsal","/withdrawal-rehearsal/*","/console/linux","/console/linux/*","/intelligence","/intelligence/*","/academy/app","/academy/app/*"];
writeFileSync("cloudflare/asset-routing.json",JSON.stringify({run_worker_first:runWorkerFirst,html_handling:"auto-trailing-slash",not_found_handling:"none"},null,2)+"\n");
console.log("Static header file and explicit API/security routing generated.");
