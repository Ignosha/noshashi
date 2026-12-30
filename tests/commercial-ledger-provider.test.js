import { afterEach, describe, expect, it, vi } from "vitest";
import { commercialCsp } from "../cloudflare/commercial-csp.mjs";
import {
  xrplProviders, horizonProvider, xrplRequest, redactProviderCredential,
  sanitizeProviderError, ANKR_XRPL_SOURCE, ANKR_HORIZON_SOURCE,
  PUBLIC_XRPL_SOURCES, hasCommercialLedgerCredential, hasCommercialXrplCredential, XRPL_STREAM_SOURCE, xrplSourceLabel,
} from "../api/_lib/ledger-provider.js";
import { rippleRpcWithSource } from "../api/_lib/authority.js";
import { horizonGet } from "../api/_lib/stellar.js";
import { Reader } from "../api/_lib/payment/common.js";

const key = "mock_only_1234567890123456789";
const commercial = { NOSHASHI_COMMERCIAL_LEDGER_REQUIRED: "true", NOSHASHI_ANKR_RPC_KEY: key };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("commercial provider boundary", () => {
  it("keeps the prior development providers, but no fallback in commercial mode", () => {
    expect(xrplProviders({}).map(x => x.source)).toEqual(PUBLIC_XRPL_SOURCES);
    expect(() => xrplProviders({NOSHASHI_COMMERCIAL_LEDGER_REQUIRED: "true"})).toThrow("not configured");
    expect(() => horizonProvider({NOSHASHI_COMMERCIAL_LEDGER_REQUIRED: "true"})).toThrow("not configured");
    expect(hasCommercialLedgerCredential({...commercial,NOSHASHI_ANKR_RPC_KEY:"https://evil.invalid/x"})).toBe(false);
    expect(xrplProviders(commercial)).toEqual([{source:ANKR_XRPL_SOURCE,url:ANKR_XRPL_SOURCE+"/"+key}]);
    expect(horizonProvider(commercial)).toEqual({source:ANKR_HORIZON_SOURCE,url:ANKR_HORIZON_SOURCE+"/"+key});
  });
  it("uses the explicitly enabled archive only, and refuses malformed or missing credentials", () => {
    const token = "xm_live_mock_only_12345678901234567890";
    const endpoint = XRPL_STREAM_SOURCE + "/e/" + token;
    const env = {...commercial,NOSHASHI_XRPL_STREAM_ENABLED:"true",NOSHASHI_XRPL_STREAM_ENDPOINT:endpoint};
    expect(hasCommercialXrplCredential(env)).toBe(true);
    expect(xrplProviders(env)).toEqual([{source:XRPL_STREAM_SOURCE,url:endpoint}]);
    expect(xrplSourceLabel(env)).toBe(XRPL_STREAM_SOURCE);
    expect(horizonProvider(env).source).toBe(ANKR_HORIZON_SOURCE);
    expect(JSON.stringify(redactProviderCredential({uri:endpoint,echo:token,other:key},env))).not.toContain(token);
    expect(JSON.stringify(redactProviderCredential({other:key},env))).not.toContain(key);
    for(const bad of ["", "https://evil.invalid/e/"+token, endpoint+"?any=true",endpoint+"/testnet"]) {
      const invalid={...env,NOSHASHI_XRPL_STREAM_ENDPOINT:bad};
      expect(hasCommercialXrplCredential(invalid)).toBe(false);
      expect(()=>xrplProviders(invalid)).toThrow("not configured");
    }
    expect(xrplProviders({...env,NOSHASHI_XRPL_STREAM_ENABLED:"false"})[0].source).toBe(ANKR_XRPL_SOURCE);
  });
  it("makes a server-only archive query with sanitized evidence and no fallback", async () => {
    const token = "xm_live_mockonly_12345678901234567890";
    const endpoint = XRPL_STREAM_SOURCE + "/e/" + token;
    vi.stubEnv("NOSHASHI_COMMERCIAL_LEDGER_REQUIRED","true");
    vi.stubEnv("NOSHASHI_XRPL_STREAM_ENABLED","true");
    vi.stubEnv("NOSHASHI_XRPL_STREAM_ENDPOINT",endpoint);
    const f=vi.fn(async (url,options)=>{
      expect(url).toBe(endpoint);expect(options.redirect).toBe("manual");
      return Response.json({result:{validated:true,source:url,echo:token}});
    });
    vi.stubGlobal("fetch",f);
    const r=await rippleRpcWithSource("ledger",{ledger_index:32570});
    expect(r.endpoint).toBe(XRPL_STREAM_SOURCE);
    expect(JSON.stringify(r)).not.toContain(token);
    expect(f).toHaveBeenCalledTimes(1);
    f.mockRejectedValueOnce(new Error(endpoint));
    await expect(rippleRpcWithSource("ledger",{ledger_index:32570})).rejects.toThrow("Authorized ledger provider read failed");
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("does not include secret values in provenance, errors, or provider links", () => {
    expect(redactProviderCredential({_links:{self:{href:ANKR_HORIZON_SOURCE+"/"+key+"/accounts"}},balance:"5"},commercial)).toEqual({_links:{self:{href:ANKR_HORIZON_SOURCE+"/[redacted]/accounts"}},balance:"5"});
    expect(sanitizeProviderError(new Error("429 for https://rpc.ankr.com/"+key),commercial).message).toBe("Authorized ledger provider rate limit");
    expect(xrplRequest("server_info",{},commercial)).toEqual({jsonrpc:"2.0",id:1,method:"server_info",params:[{}]});
  });
  it("actually calls only the authorized XRPL provider and strips key material", async () => {
    vi.stubEnv("NOSHASHI_COMMERCIAL_LEDGER_REQUIRED","true");
    vi.stubEnv("NOSHASHI_ANKR_RPC_KEY",key);
    const fetcher=vi.fn(async (url,options) => {
      expect(url).toBe(ANKR_XRPL_SOURCE+"/"+key);
      expect(options.redirect).toBe("manual");
      return Response.json({result:{validated:true,source:url}});
    });
    vi.stubGlobal("fetch",fetcher);
    const r=await rippleRpcWithSource("server_info",{});
    expect(r.endpoint).toBe(ANKR_XRPL_SOURCE);
    expect(JSON.stringify(r)).not.toContain(key);
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockRejectedValueOnce(new Error("connection failed "+key));
    await expect(rippleRpcWithSource("server_info",{})).rejects.toThrow("Authorized ledger provider read failed");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("fails closed rather than using community nodes when missing the key", async () => {
    vi.stubEnv("NOSHASHI_COMMERCIAL_LEDGER_REQUIRED","true");
    vi.stubEnv("NOSHASHI_ANKR_RPC_KEY","");
    const f=vi.fn();vi.stubGlobal("fetch",f);
    await expect(rippleRpcWithSource("server_info",{})).rejects.toThrow("not configured");
    await expect(horizonGet("/ledgers",{fetchImpl:f})).rejects.toThrow("Authorized ledger provider");
    expect(f).not.toHaveBeenCalled();
  });
  it("uses keyed Horizon REST and blocks redirects", async () => {
    vi.stubEnv("NOSHASHI_COMMERCIAL_LEDGER_REQUIRED","true");vi.stubEnv("NOSHASHI_ANKR_RPC_KEY",key);
    const f=vi.fn(async (url,options)=>{
      expect(url).toBe(ANKR_HORIZON_SOURCE+"/"+key+"/accounts/GABC");
      expect(options.redirect).toBe("manual");
      return Response.json({_links:{self:{href:url}},balance:"5"});
    });
    expect(JSON.stringify(await horizonGet("/accounts/GABC",{fetchImpl:f}))).not.toContain(key);
  });
  it("does not default to a public multi-chain node in commercial mode", () => {
    expect(new Reader({chain:"ethereum"},commercial,vi.fn()).url).toBeUndefined();
    const a=new Reader({chain:"xrpl"},commercial,vi.fn());
    expect(a.sourceUrl).toBe(ANKR_XRPL_SOURCE);expect(a.sourceUrl).not.toContain(key);
  });
  it("removes only unapproved mainnet connections from commercial browser CSP", () => {
    const csp="default-src 'self'; connect-src 'self' wss://s1.ripple.com https://xrplcluster.com https://horizon.stellar.org https://xiurbiwuwcfowqnpmwki.supabase.co; frame-ancestors 'none'";
    expect(commercialCsp(csp)).toBe("default-src 'self'; connect-src 'self' https://xiurbiwuwcfowqnpmwki.supabase.co; frame-ancestors 'none'");
  });
});

it("bounds derived payment read body and refuses redirect without fallback", async () => {
  vi.stubEnv("NOSHASHI_COMMERCIAL_LEDGER_REQUIRED","true");
  vi.stubEnv("NOSHASHI_ANKR_RPC_KEY",key);
  const fetcher=vi.fn(async()=>Response.json({result:{hash:"A".repeat(64),validated:true}}));
  vi.stubGlobal("fetch",fetcher);
  const options={maxBytes:256};
  const result=await rippleRpcWithSource("tx",{transaction:"A".repeat(64)},1000,options);
  expect(result.endpoint).toBe(ANKR_XRPL_SOURCE);
  expect(fetcher.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  fetcher.mockResolvedValueOnce(new Response("x".repeat(257),{status:200}));
  await expect(rippleRpcWithSource("tx",{},1000,options)).rejects.toThrow("Authorized ledger provider read failed");
  fetcher.mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:"https://example.invalid"}}));
  await expect(rippleRpcWithSource("tx",{},1000,options)).rejects.toThrow("Authorized ledger provider read failed");
  expect(fetcher).toHaveBeenCalledTimes(3);
});
