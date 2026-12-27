import { isAddress } from "viem";
import { isAddress as solanaAddress } from "@solana/addresses";
import { isValidClassicAddress } from "../classic-address.js";
import { isStellarAccountId } from "../stellar.js";
import { XrplAdapter, StellarAdapter } from "./legacy.js";
import { SolanaAdapter, EvmAdapter, networks } from "./modern.js";

// The only list of supported chains. Input validation, screening, the
// verifier and the live smoke check all read it, so a new chain is one entry
// here plus a class that satisfies ChainAdapter.ts.
// maxAge is how far a finalized head may lag behind the clock, in ms.
const evm = {
  Adapter: EvmAdapter,
  valid: (v, strict = true) => isAddress(v, { strict }),
  normalize: (v) => v.toLowerCase(),
  maxAge: 1800000,
};
const exact = (v) => v;
export const chains = Object.freeze({
  xrpl: {
    Adapter: XrplAdapter,
    valid: isValidClassicAddress,
    normalize: exact,
    maxAge: 120000,
  },
  stellar: {
    Adapter: StellarAdapter,
    valid: isStellarAccountId,
    normalize: exact,
    maxAge: 120000,
  },
  solana: {
    Adapter: SolanaAdapter,
    valid: solanaAddress,
    normalize: exact,
    maxAge: 120000,
  },
  ...Object.fromEntries(Object.keys(networks).map((name) => [name, evm])),
});
export const chainNames = Object.freeze(Object.keys(chains));

/** @returns {import('./ChainAdapter').ChainAdapter} */
export function createAdapter(intent, env = process.env, fetcher = fetch) {
  if (!Object.hasOwn(chains, intent.chain)) throw Error("Unsupported chain");
  return new chains[intent.chain].Adapter(intent, env, fetcher);
}
