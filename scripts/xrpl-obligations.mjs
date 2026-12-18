import { pathToFileURL } from "node:url";
import { UPSTREAMS } from "./autopsy-gateway.mjs";
import { evidenceResult } from "./xrpl-rpc-result.mjs";

const assets = {
  RLUSD: ["rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", "524C555344000000000000000000000000000000"],
  USDC: ["rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE", "5553444300000000000000000000000000000000"],
};
const isHash = value => typeof value === "string" && /^[A-F0-9]{64}$/.test(value);

async function rpc(server, method, params, fetchFn) {
  const response = await fetchFn(server.url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: {"content-type":"application/json"},
    body: JSON.stringify({method, params:[{...params, api_version:2}]}),
  });
  if (!response.ok) throw Error("HTTP");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    if ((size += chunk.byteLength) > 1048576) throw Error("SIZE");
    chunks.push(chunk);
  }
  const result = evidenceResult(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  if (result?.validated !== true || !isHash(result.ledger_hash) ||
      !Number.isSafeInteger(result.ledger_index) || result.ledger_index <= 0)
    throw Error("UNVALIDATED");
  return result;
}

export async function measure(symbol, hash, fetchFn = fetch) {
  const unknown = {status:"UNKNOWN", amount:null, authorizationGranted:false};
  if (typeof symbol !== "string" || !Object.hasOwn(assets, symbol) ||
      (hash !== undefined && !isHash(hash))) return unknown;
  const [account, currency] = assets[symbol];
  try {
    const pin = await rpc(UPSTREAMS[0], "ledger",
      hash === undefined ? {ledger_index:"validated"} : {ledger_hash:hash}, fetchFn);
    if (hash !== undefined && pin.ledger_hash !== hash) return unknown;
    const amounts = await Promise.all(UPSTREAMS.map(async server => {
      const result = await rpc(server, "gateway_balances",
        {account, ledger_hash:pin.ledger_hash}, fetchFn);
      const value = result.obligations?.[currency];
      if (result.account !== account || result.ledger_hash !== pin.ledger_hash ||
          result.ledger_index !== pin.ledger_index || result.balances !== undefined ||
          typeof value !== "string" || value.length > 96 ||
          !/^(0|[1-9]\d*)(\.\d+)?$/.test(value)) throw Error("INVALID_OBLIGATION");
      return value;
    }));
    if (amounts.length !== 2 || amounts[0] !== amounts[1]) return unknown;
    return {...unknown, status:"CORROBORATED", symbol, account, currency,
      ledgerHash:pin.ledger_hash, ledgerIndex:pin.ledger_index, amount:amounts[0],
      providers:UPSTREAMS.map(s => s.name), hotWalletExclusions:[],
      observedAt:new Date().toISOString()};
  } catch {
    return unknown;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await measure(process.argv[2], process.argv[3]);
  console.log(JSON.stringify(result));
  if (result.status !== "CORROBORATED") process.exitCode = 1;
}
