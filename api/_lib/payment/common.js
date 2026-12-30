import Decimal from "decimal.js";
import { commercialLedger, xrplProviders, horizonProvider, redactProviderCredential, sanitizeProviderError } from "../ledger-provider.js";
export const D = Decimal.clone({ precision: 120 });
export function check(ok) {
  if (!ok) throw Error("Incomplete reading");
}
export function controls(fields) {
  return {
    canonical: null,
    freeze: false,
    clawback: false,
    blacklist: false,
    upgradeable: false,
    paused: false,
    review: [],
    ...fields,
  };
}
export function destination(blockers = [], review = [], exists = true) {
  return {
    exists,
    ready: exists && !blockers.length && !review.length,
    blockers,
    review,
  };
}
export function depth(levels, amount) {
  let left = new D(amount),
    out = new D(0),
    best;
  for (const [qty, price] of levels) {
    const p = new D(price);
    check(p.isFinite() && p.gt(0) && new D(qty).isFinite() && new D(qty).gt(0));
    best ??= p;
    check(p.lte(best));
    const take = D.min(left, qty);
    left = left.minus(take);
    out = out.plus(take.mul(p));
    if (left.eq(0))
      return {
        fillable: true,
        slippageBps: new D(1)
          .minus(out.div(best.mul(amount)))
          .mul(10000)
          .ceil()
          .toNumber(),
      };
  }
  return { fillable: false, slippageBps: null };
}
// Public mainnet defaults for the hosted API. Private endpoints take precedence.
const publicRpc = {
  xrpl: "https://xrplcluster.com",
  solana: "https://api.mainnet-beta.solana.com",
  ethereum: "https://ethereum-rpc.publicnode.com",
  base: "https://mainnet.base.org",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
};
export class Reader {
  constructor(intent, env, fetcher) {
    this.intent = intent;
    this.chainId = intent.chain;
    this.env = env;
    this.fetcher = fetcher;
    this.readings = {};
    if (commercialLedger(env) && ["xrpl", "stellar"].includes(this.chainId)) {
      const provider = this.chainId === "xrpl" ? xrplProviders(env)[0] : horizonProvider(env);
      this.url = provider.url;
      this.sourceUrl = provider.source;
    } else {
      this.url = env[this.chainId.toUpperCase() + "_RPC_URL"] ??
        (!commercialLedger(env) && env.VERCEL_ENV === "production" ? publicRpc[this.chainId] : undefined);
      this.sourceUrl = this.url;
    }
    this.signal = AbortSignal.timeout(15000);
  }
  async read(key, url, body, headers = {}) {
    check(url);
    const send = () =>
      this.fetcher(url, {
        signal: this.signal,
        redirect: "manual",
        ...(body
          ? {
              method: "POST",
              body: JSON.stringify(body),
              headers: { "content-type": "application/json", ...headers },
            }
          : { headers }),
      });
    try {
      let response = await send();
      // Retry briefly within the same deadline, never switch to an unapproved node.
      for (let n = 0; response.status === 429 && n < 3; n++) {
        await response.body?.cancel();
        await new Promise((r) => setTimeout(r, 250 * 2 ** n + Math.random() * 250));
        response = await send();
      }
      check(response.ok);
      const data = redactProviderCredential(await response.json(), this.env);
      this.readings[key] = data;
      return data;
    } catch (error) {
      throw sanitizeProviderError(error, this.env);
    }
  }
  async rpc(key, method, params = []) {
    const data = await this.read(key, this.url, {
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    });
    check(!data.error && data.result != null && !data.result.error);
    return data.result;
  }
  context(index, time, status = "finalized") {
    check(Number.isSafeInteger(index) && index > 0 && Number.isFinite(time));
    this.index = index;
    return {
      chain: this.chainId,
      ledger_index_or_block: String(index),
      timestamp_utc: new Date(time).toISOString(),
      finality_status: status,
    };
  }
}

// A sibling read may still be writing evidence when another one rejects.
// Wait for every RPC before exposing the snapshot to the digest function.
export async function readGroup(reads) {
  await Promise.allSettled(reads);
  return Promise.all(reads);
}
