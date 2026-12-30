import { afterEach, expect, it, vi } from "vitest";
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetModules()});
it("hosted training/continuity mode refuses direct public sources at the transport boundary",async()=>{
 vi.stubEnv("VITE_NOSHASHI_HOSTED_LEDGER_RESTRICTED","true");vi.resetModules();
 const sockets=vi.fn();vi.stubGlobal("WebSocket",class{constructor(url:string){sockets(url);throw new Error("Unexpected public socket")}});
 const {xrplLink}=await import("../link");
 const {readSync}=await import("../../net/sync");
 const {readAgreement}=await import("../../net/agreement");
 await expect(xrplLink.request("account_info",{account:"rtest",ledger_index:"validated"})).rejects.toThrow(/authorized independent sources/);
 await expect(readSync()).rejects.toThrow(/authorized independent sources/);
 expect((await readAgreement("rtest",1234)).sources).toEqual([]);
 expect(sockets).not.toHaveBeenCalled();
});
