import { describe, expect, it, vi } from "vitest";
import { classifyResponse, recoverRead } from "./rapid-response.ts";
describe("rapid response safety", () => {
  it("never overrides a critical finding", () => {
    expect(classifyResponse({id:"timeout",severity:"critical",title:"x",detail:"x"}).action).toBe("BLOCK");
  });
  it("retries read infrastructure without signing", async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({validated:true});
    expect(await recoverRead<{validated:boolean}>("ledger", ["a","b"], read, x => x.validated === true, {budgetMs:1000,attemptMs:100})).toEqual({validated:true});
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("rejects write methods", async () => {
    const read=vi.fn();
    await expect(recoverRead("submit",["a"],read,()=>true,{budgetMs:1000,attemptMs:100})).rejects.toThrow("Unsupported");
    expect(read).not.toHaveBeenCalled();
  });
  it("rejects unvalidated data", async () => {
    await expect(recoverRead("ledger",["a"],async()=>({validated:false}),x=>x.validated,{budgetMs:1000,attemptMs:100})).rejects.toThrow("HOLD");
  });
  it("bounds a non-cooperative read", async () => {
    await expect(recoverRead("ledger",["a"],()=>new Promise(()=>{}),()=>true,{budgetMs:30,attemptMs:10})).rejects.toThrow("HOLD");
  });
  it("honors cancellation", async () => {
    const controller=new AbortController(); controller.abort();
    const read=vi.fn();
    await expect(recoverRead("ledger",["a"],read,()=>true,{budgetMs:1000,attemptMs:100,signal:controller.signal})).rejects.toThrow("cancelled");
    expect(read).not.toHaveBeenCalled();
  });
});

import { readInfrastructure, corroborateLedger } from "./ledger.ts";
import { afterEach } from "vitest";

describe("infrastructure recovery integration", () => {
  afterEach(() => vi.unstubAllGlobals());
  const valid = () => ({ validated: true, ledger_index: 100, ledger_hash: "a".repeat(64), ledger: { close_time: Math.floor(Date.now()/1000) - 946684800 } });
  const response = (result: unknown) => ({ ok: true, json: async () => ({result}) });
  it("fails over when an endpoint returns stale ledger data", async () => {
    const stale = valid(); stale.ledger.close_time -= 120;
    const fetch = vi.fn().mockResolvedValueOnce(response(stale)).mockResolvedValueOnce(response(valid()));
    vi.stubGlobal("fetch", fetch);
    await expect(readInfrastructure(["https://a.invalid","https://b.invalid"], "ledger", {ledger_index:"validated"}, new AbortController().signal)).resolves.toMatchObject({validated:true,ledger_index:100});
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("rejects invalid hashes", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({...valid(),ledger_hash:"bad"})));
    await expect(readInfrastructure(["https://a.invalid"],"ledger",{},new AbortController().signal)).rejects.toThrow("HOLD");
  });
  it("rejects a stale reserve observation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({info:{validated_ledger:{seq:100,age:120,reserve_base_xrp:1}}})));
    await expect(readInfrastructure(["https://a.invalid"],"server_info",{},new AbortController().signal)).rejects.toThrow("HOLD");
  });
});

describe("multi-node corroboration", () => {
  afterEach(() => vi.unstubAllGlobals());
  const anchor = {validated:true,ledger_index:100,ledger_hash:"a".repeat(64)};
  const response = (result: unknown) => ({ok:true,json:async()=>({result})});
  const servers = ["https://a.invalid","https://b.invalid"];
  it("accepts matching independently requested ledger hashes", async () => {
    const fetch = vi.fn().mockResolvedValue(response(anchor));
    vi.stubGlobal("fetch",fetch);
    await expect(corroborateLedger(servers,anchor,new AbortController().signal)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const call of fetch.mock.calls) expect(JSON.parse(call[1].body).params).toEqual([{ledger_index:100}]);
  });
  it("rejects conflicting hashes", async () => {
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(response(anchor)).mockResolvedValueOnce(response({...anchor,ledger_hash:"b".repeat(64)})));
    await expect(corroborateLedger(servers,anchor,new AbortController().signal)).rejects.toThrow("Conflicting");
  });
  it("rejects duplicate endpoint origins", async () => {
    const fetch=vi.fn(); vi.stubGlobal("fetch",fetch);
    await expect(corroborateLedger(["https://a.invalid/one","https://a.invalid/two"],anchor,new AbortController().signal)).rejects.toThrow("distinct");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects unvalidated corroboration", async () => {
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(response(anchor)).mockResolvedValueOnce(response({...anchor,validated:false})));
    await expect(corroborateLedger(servers,anchor,new AbortController().signal)).rejects.toThrow("HOLD");
  });
  it("requires fresh approval for a destination-tag correction", () => {
    expect(classifyResponse({id:"will_fail_tag",severity:"critical",title:"tag",detail:"missing"})).toMatchObject({action:"BLOCK",requiresFreshApproval:true,automatic:false});
  });
});
