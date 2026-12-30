import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
const source = name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
it("pricing uses bounded validated telemetry without a public socket, invented or stale-live data",()=>{
 const js=source("site/assets/pricing-ledger.mjs"),html=source("site/pricing/index.html");
 expect(js).toContain("followLedgerSamples");expect(js).not.toMatch(/WebSocket|xrplcluster\.com|\/api\/xrp-market/);
 expect(js).toContain('render("stale")');expect(js).toContain('window.addEventListener("pagehide"');expect(html).toContain('/assets/pricing-ledger.mjs');
 expect(html).toContain('id="tele-source">Configured ledger source');expect(html).not.toContain("594a99fcabb4fae55f30.js");
 expect(html).not.toContain("xrplcluster.com");
});
it("globe uses same-origin sample, bounded refresh and honest visual availability",()=>{
 const js=source("site/assets/ledger-globe.mjs");
 expect(js).toContain('fetch("/api/ledger-summary"');expect(js).not.toMatch(/\/api\/xrp-market|WebSocket|xrplcluster\.com/);
 expect(js).toContain("30000");expect(js).toContain("controller?.abort()");expect(js).toContain('unavailable("stale"');expect(js).toContain("next.sequence > snapshot.sequence");
});
