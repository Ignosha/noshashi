import { screen as screenParties } from "./screening.js";
import { z } from "zod";
import { isAddress } from "viem";
import { isAddress as solAddress } from "@solana/addresses";
import { isValidClassicAddress } from "../classic-address.js";
import { isStellarAccountId } from "../stellar.js";
import { XrplAdapter, StellarAdapter } from "./legacy.js";
import { SolanaAdapter, EvmAdapter, networks } from "./modern.js";
import { decide } from "./policy.js";
import { D } from "./common.js";
export const input = z.strictObject({
  chain: z.enum(["xrpl", "stellar", "solana", ...Object.keys(networks)]),
  asset: z.string().min(1).max(128),
  recipient: z.string().min(1).max(64),
  sender: z.string().min(1).max(64).optional(),
  amount: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,37})(?:\.\d{1,18})?$/)
    .refine((v) => /[1-9]/.test(v)),
  region: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  locale: z
    .string()
    .regex(/^[a-z]{2}$/)
    .default("en"),
});
export class InputError extends Error {}
export function parse(body) {
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new InputError();
  const i = parsed.data;
  const { chain, asset, recipient, sender, amount } = i;
  const valid =
    {
      xrpl: isValidClassicAddress,
      stellar: isStellarAccountId,
      solana: solAddress,
    }[chain] ?? isAddress;
  const [code, issuer, ...extra] = asset.split(":");
  const ok =
    chain === "xrpl"
      ? /^(?:[A-Za-z0-9]{3}|[A-F0-9]{40})$/.test(code) &&
        code !== "XRP" &&
        valid(issuer) &&
        !extra.length &&
        new D(amount).sd() <= 16
      : chain === "stellar"
        ? /^[a-zA-Z0-9]{1,12}$/.test(code) &&
          !!issuer &&
          valid(issuer) &&
          !extra.length &&
          /^\d{1,12}(\.\d{1,7})?$/.test(amount) &&
          new D(amount).lte("922337203685.4775807")
        : valid(asset);
  if (!ok || !valid(recipient) || (sender && !valid(sender)))
    throw new InputError();
  return i;
}
async function optional(fn) {
  try {
    return await fn();
  } catch {
    return null;
  }
}
export async function verify(
  body,
  { env = process.env, fetcher = fetch, now = Date.now } = {},
) {
  const i = parse(body);
  const { chain, asset, recipient, amount } = i;
  const Adapter =
    { xrpl: XrplAdapter, stellar: StellarAdapter, solana: SolanaAdapter }[
      chain
    ] ?? EvmAdapter;
  const a = new Adapter(i, env, fetcher);
  const context = await optional(() => a.start());
  const [controls, destination, liquidity, screen] = await Promise.all([
    context && optional(() => a.getAssetControls(asset)),
    context && optional(() => a.verifyDestination(recipient, asset)),
    context && optional(() => a.getLiquidityDepth(asset, amount)),
    optional(() => screenParties(a, now())),
  ]);
  const age = now() - Date.parse(context?.timestamp_utc);
  const fresh = age >= -5000 && age <= (chain in networks ? 1800000 : 120000);
  return decide(i, {
    context: context ?? {
      chain,
      ledger_index_or_block: null,
      timestamp_utc: null,
      finality_status: "unknown",
    },
    fresh,
    controls,
    destination,
    liquidity,
    screening: screen?.status ?? null,
    readings: a.readings,
  });
}
