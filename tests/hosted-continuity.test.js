import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { hostedContinuityScript } from "../scripts/hosted-continuity.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
it("website artifact is derived reproducibly from operator copy, retaining offline sample but removing paired live lookup",()=>{
 const original=read("tools/continuity/continuity.js"),hosted=read("site/assets/continuity.js");
 expect(hostedContinuityScript(original)).toBe(hosted);expect(original).toContain("new WebSocket");expect(original).toContain('fetch("/credits/');
 expect(hosted).not.toMatch(/new WebSocket|\/credits\/|s1\.ripple\.com|s2\.ripple\.com/);
 expect(hosted).toContain("HOLD / UNKNOWN");expect(hosted).toContain("Do not resend");expect(hosted).toContain("Simulated deposit. No live ledger lookup");
 expect(hosted).toContain('el("watch").disabled = true');expect(hosted).toContain('el("connected").disabled = true');
});
it("hosted page accurately labels disabled paired mode and the separate single-source option",()=>{
 const html=read("site/continuity/index.html");
 expect(html).toContain("Hosted paired verification is unavailable");expect(html).toContain("not paired evidence");
 expect(html).toContain('id="watch" disabled');expect(html).toContain('id="connected" disabled');
 expect(html).not.toContain("Verify with two servers");expect(html).not.toContain("fetched from two public Mainnet servers");
 const ui=read("site/assets/noshx-deposit-ui.mjs");expect(ui).toContain("Single-source payment receipt");expect(ui).toContain("not independent corroboration");expect(ui).not.toContain("chosen.text()");
});
it("fails build adaptation if operator network code structure drifts",()=>expect(()=>hostedContinuityScript("changed source")).toThrow());
