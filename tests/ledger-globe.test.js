import { describe, it, expect } from 'vitest';
import { readLedgerSnapshot, meridianPaths } from '../site/assets/ledger-globe-core.mjs';
import { renderNewsroom, renderLedgerGlobe } from '../scripts/build-newsroom.mjs';

const now = Date.parse("2026-11-09T15:00:00Z");
const fixture = () => ({ schema:"noshashi-ledger-summary-v1",network:"XRPL",status:"sampled",source:"Ankr XRPL",ledgerIndex:100,transactionCount:7, closedAt:now-4000,sampledAt:now-1000 });
describe("globe telemetry stays separate from animation and market-price health", () => {
  it("shows only a fresh aggregate from the configured source, not price, fee or peers", () => {
    expect(readLedgerSnapshot(fixture(),now)).toEqual({sequence:100,transactionCount:7,closedAt:now-4000,sampledAt:now-1000,source:"Ankr XRPL"});
    expect(readLedgerSnapshot({...fixture(),source:"XRPL Stream"},now)?.source).toBe("XRPL Stream");
  });
  for(const [label,patch] of Object.entries({missingCount:{transactionCount:null},wrongSource:{source:"xrplcluster.com"},missingAvailability:{status:"unavailable"},invalidIndex:{ledgerIndex:"100"},negativeIndex:{ledgerIndex:-1},nonintegerIndex:{ledgerIndex:1.5},unsafeIndex:{ledgerIndex:Number.MAX_SAFE_INTEGER+1},future:{closedAt:now+60000},staleClose:{closedAt:now-76000},staleSample:{sampledAt:now-26000},badCount:{transactionCount:-1}}))it("refuses "+label,()=>expect(readLedgerSnapshot({...fixture(),...patch},now)).toBeNull());
  it("accepts an actually verified zero count, but never substitutes zero",()=>{
    expect(readLedgerSnapshot({...fixture(),transactionCount:0},now).transactionCount).toBe(0);
    expect(readLedgerSnapshot({...fixture(),transactionCount:undefined},now)).toBeNull();
  });
  it('sphere coordinates stay bounded and change smoothly with rotation', () => {
    const a = meridianPaths(0), b = meridianPaths(0.1);
    expect(a).toHaveLength(12); expect(a[0].d).not.toBe(b[0].d);
    for (const p of [...a, ...b]) {
      expect(p.d).not.toMatch(/NaN|Infinity/);
      for (const match of p.d.matchAll(/[ML]([\d.-]+),([\d.-]+)/g)) {
        expect(+match[1]).toBeGreaterThanOrEqual(107); expect(+match[1]).toBeLessThanOrEqual(413);
        expect(+match[2]).toBeGreaterThanOrEqual(57); expect(+match[2]).toBeLessThanOrEqual(363);
      }
    }
  });
  it('includes source, freshness, motion controls and an explicit illustrative boundary', () => {
    const html = renderLedgerGlobe();
    expect(html).toContain('data-globe-motion'); expect(html).toContain('data-globe-refresh');
    expect(html).toContain('not transaction locations'); expect(html).toContain('not independent consensus verification');
    expect(html).toContain('data-globe-sequence>Not read');
    expect(html).toContain('data-globe-count>Unavailable');expect(html).toContain('data-globe-age>Unavailable');
    expect(html).not.toContain('xrplcluster.com');expect(html).not.toContain('/api/xrp-market');
    expect(renderNewsroom([])).toContain('/assets/ledger-globe.mjs');
  });
});
