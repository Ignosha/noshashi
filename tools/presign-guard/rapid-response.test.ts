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
