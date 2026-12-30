import { describe, expect, it, vi, afterEach } from "vitest";
import { parseLedgerSample, followLedgerSamples } from "../ledgerSamples";
const t=1798600000000;
const sample=(now=t,index=1234)=>({schema:"noshashi-ledger-summary-v1",network:"XRPL",status:"sampled",source:"Ankr XRPL",ledgerIndex:index,transactionCount:12,closedAt:now-4000,sampledAt:now});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()});
describe("browser ledger telemetry",()=>{
  it("accepts exact derived samples only, never coerces malformed values",()=>{
    expect(parseLedgerSample(sample(),t)).toEqual({index:1234,txnCount:12,closedAt:t-4000,sampledAt:t,source:"Ankr XRPL"});
    expect(parseLedgerSample({...sample(),source:"XRPL Stream"},t)?.source).toBe("XRPL Stream");
    for(const delta of [{ledgerIndex:"1234"},{transactionCount:-1},{transactionCount:NaN},{transactionCount:null},{status:"unavailable"},{source:"a public node"},{closedAt:t-100_000},{sampledAt:t-30_000},{closedAt:t+30_000},{sampledAt:t+30_000}])expect(parseLedgerSample({...sample(),...delta},t)).toBeNull();
  });
  it("uses a fixed same-origin URL, visibility and cadence; no duplicate ring for repeated ledger",async()=>{
    vi.useFakeTimers();vi.setSystemTime(t);
    const doc=Object.assign(new EventTarget(),{hidden:false});
    vi.stubGlobal("document",doc);
    vi.stubGlobal("window",{setTimeout,clearTimeout});
    const fetcher=vi.fn().mockImplementationOnce(async()=>Response.json(sample(t,1234))).mockImplementationOnce(async()=>Response.json({...sample(t+30_000,1234),closedAt:t-4000})).mockImplementationOnce(async()=>Response.json(sample(t+60_000,1233)));
    vi.stubGlobal("fetch",fetcher);
    const onSample=vi.fn(),onState=vi.fn();
    const stop=followLedgerSamples(onSample,onState);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe("/api/ledger-summary");
    expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:"omit",mode:"same-origin",redirect:"error"});
    expect(onSample).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);expect(fetcher).toHaveBeenCalledTimes(2);
    expect(onSample).toHaveBeenCalledTimes(1);
    expect(onState).toHaveBeenLastCalledWith("sampled",{index:1234,txnCount:12,closedAt:t-4000,sampledAt:t+30_000,source:"Ankr XRPL"});
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onState).toHaveBeenLastCalledWith("stale",undefined);expect(onSample).toHaveBeenCalledTimes(1);
    doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));expect(onState).toHaveBeenLastCalledWith("paused",undefined);
    await vi.advanceTimersByTimeAsync(120_000);expect(fetcher).toHaveBeenCalledTimes(3);stop();
  });
  it("does not open a connection while hidden",async()=>{
    vi.useFakeTimers();vi.setSystemTime(t);
    const doc=Object.assign(new EventTarget(),{hidden:true});vi.stubGlobal("document",doc);vi.stubGlobal("window",{setTimeout,clearTimeout});
    const fetcher=vi.fn(async()=>Response.json(sample()));vi.stubGlobal("fetch",fetcher);
    const onState=vi.fn(),stop=followLedgerSamples(vi.fn(),onState);
    await vi.advanceTimersByTimeAsync(60_000);expect(fetcher).not.toHaveBeenCalled();expect(onState).toHaveBeenLastCalledWith("paused",undefined);stop();
  });
});
