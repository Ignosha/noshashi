import { pathToFileURL } from "node:url";
import { UPSTREAMS } from "./autopsy-gateway.mjs";
import { evidenceResult } from "./xrpl-rpc-result.mjs";

const assets = {
  GHGBP: ["r4GN9eEoz9K4BhMQXe4H1eYNtvtkwGdt8g", "GBP"],
  GHDSH: ["rcXY84C4g14iFp6taFXjjQGVeHqSCh9RX", "DSH"],
  GHETC: ["rDAN8tzydyNfnNf2bfUQY6iR96UbpvNsze", "ETC"],
  GHREP: ["rckzVpTnKpP4TJ1puQe827bV3X4oYtdTP", "REP"],
  GHBCH: ["rcyS4CeCZVYvTiKcxj6Sx32ibKwcDHLds", "BCH"],
  GHLTC: ["rcRzGWq6Ng3jeYhqnmM4zcWcUh69hrQ8V", "LTC"],
  GHSGB: ["rctArjqVvTHihekzDeecKo6mkTYTUSBNc", "SGB"],
  GHEUR: ["rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq", "EUR"],
  GHGALA: ["rf5YPb9y9P3fTjhxNaZqmrwaj5ar8PG1gM", "47414C4100000000000000000000000000000000"],
  GHUSDC: ["rcEGREd8NmkKRE8GE424sksyt1tJVFZwu", "5553444300000000000000000000000000000000"],
  GHUSDT: ["rcvxE9PS9YBwxtGg1qNeewV6ZB3wGubZq", "5553445400000000000000000000000000000000"],
  GHWXRP: ["rEa5QY8tdbjgitLyfKF1E5Qx3VGgvbUhB3", "5758525000000000000000000000000000000000"],
  GHFLR: ["rcxJwVnftZzXqyH9YheB8TgeiZUhNo1Eu", "FLR"],
  GHXAH: ["rswh1fvyLqHizBS2awu1vs6QcmwTBd9qiv", "XAH"],
  GHEVR: ["ra9g3LAJm9xJu8Awe7oWzR6VXFB1mpFtSe", "EVR"],
  GHUSD: ["rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq", "USD"],
  GHBTC: ["rchGBxcD1A1C2tdxF6papQYZ8kjRKMYcL", "BTC"],
  GHETH: ["rcA8X3TVMST1n3CJeAdGk1RdRCHii7N2h", "ETH"],
  EUROP: ["rMkEuRii9w9uBMQDnWV5AA43gvYZR9JxVK", "4555524F50000000000000000000000000000000"],
  RLUSD: ["rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", "524C555344000000000000000000000000000000"],
  USDC: ["rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE", "5553444300000000000000000000000000000000"],
};
const isHash = value => typeof value === "string" && /^[A-F0-9]{64}$/.test(value);

class EvidenceError extends Error {}

export async function rpc(server, method, params, fetchFn) {
  const response = await fetchFn(server.url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
    headers: {"content-type":"application/json"},
    body: JSON.stringify({method, params:[{...params, api_version:2}]}),
  });
  if (!response.ok) throw new EvidenceError("HTTP");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    if ((size += chunk.byteLength) > 1048576) throw new EvidenceError("SIZE");
    chunks.push(chunk);
  }
  const result = evidenceResult(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  if (!result) throw new EvidenceError("RPC_REJECTED");
  if (result.validated !== true) throw new EvidenceError("UNVALIDATED");
  if (!isHash(result.ledger_hash) ||
      !Number.isSafeInteger(result.ledger_index) || result.ledger_index <= 0)
    throw new EvidenceError("INVALID_LEDGER");
  return result;
}

const tatum = Object.freeze({name:"Tatum", url:"https://ripple-mainnet.gateway.tatum.io"});

export async function measure(symbol, hash, fetchFn = fetch, profile = "default") {
  const unknown = {status:"UNKNOWN", amount:null, authorizationGranted:false};
  if (typeof symbol !== "string" || !Object.hasOwn(assets, symbol) ||
      (hash !== undefined && !isHash(hash))) return unknown;
  if (profile !== "default" && profile !== "tatum") return unknown;
  const servers = profile === "tatum" ? [UPSTREAMS[0], tatum] : UPSTREAMS;
  const [account, currency] = assets[symbol];
  const diagnostics = [];
  async function observe(server, method, params) {
    const entry = {provider:server.name, method};
    diagnostics.push(entry);
    try {
      const result = await rpc(server, method, params, fetchFn);
      entry.status = "VALIDATED_RESPONSE";
      return result;
    } catch (error) {
      entry.status = error instanceof EvidenceError ? error.message :
        error?.name === "TimeoutError" ? "TIMEOUT" :
        error instanceof SyntaxError ? "INVALID_JSON" : "UNAVAILABLE";
      throw error;
    }
  }
  try {
    const pin = await observe(servers[0], "ledger",
      hash === undefined ? {ledger_index:"validated"} : {ledger_hash:hash});
    if (hash !== undefined && pin.ledger_hash !== hash) throw new EvidenceError("PIN_MISMATCH");
    const replies = await Promise.allSettled(servers.map(async (server, index) => {
      const result = await observe(server, "gateway_balances",
        {account, ledger_hash:pin.ledger_hash});
      const value = result.obligations?.[currency];
      if (result.account !== account || result.ledger_hash !== pin.ledger_hash ||
          result.ledger_index !== pin.ledger_index || result.balances !== undefined ||
          typeof value !== "string" || value.length > 96 ||
          !/^(0|[1-9]\d*)(\.\d+)?$/.test(value)) {
        diagnostics[index + 1].status = "INVALID_OBLIGATION";
        throw new EvidenceError("INVALID_OBLIGATION");
      }
      return value;
    }));
    if (replies.some(r => r.status === "rejected"))
      return {...unknown, diagnostics, reason:"INCOMPLETE_EVIDENCE"};
    const amounts = replies.map(r => r.value);
    if (amounts.length !== 2 || amounts[0] !== amounts[1])
      return {...unknown, diagnostics, reason:"AMOUNT_DISAGREEMENT"};
    return {...unknown, status:"CORROBORATED", symbol, account, currency,
      ledgerHash:pin.ledger_hash, ledgerIndex:pin.ledger_index, amount:amounts[0],
      providers:servers.map(s => s.name), hotWalletExclusions:[],
      observedAt:new Date().toISOString()};
  } catch {
    return {...unknown, diagnostics, reason:"PIN_UNAVAILABLE"};
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await measure(process.argv[2], process.argv[3], fetch, process.argv[4]);
  console.log(JSON.stringify(result));
  if (result.status !== "CORROBORATED") process.exitCode = 1;
}

export async function pinnedBooks(symbol, hash, fetchFn) {
  if (typeof symbol !== "string" || !Object.hasOwn(assets,symbol) || !isHash(hash))
    throw new EvidenceError("INVALID_BOOK_REQUEST");
  const [issuer,currency] = assets[symbol];
  const asset = {issuer,currency};
  const servers = [UPSTREAMS[0],tatum];
  const books = await Promise.all(servers.map(server => rpc(server,"book_offers",{
    ledger_hash:hash, taker_gets:{currency:"XRP"}, taker_pays:asset, limit:100,
  },fetchFn)));
  if (books.some(book => book.ledger_hash !== hash)) throw new EvidenceError("PIN_MISMATCH");
  return {books,asset,providers:servers.map(server=>server.name)};
}
