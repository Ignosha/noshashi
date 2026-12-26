import { screen as screenParties } from "./screening.js";
import { z } from "zod";
import { chains, chainNames, createAdapter } from "./adapters.js";
import { decide } from "./policy.js";
import { D } from "./common.js";
export const input = z.strictObject({
  chain: z.enum(chainNames),
  asset: z.string().min(1).max(128),
  recipient: z.string().min(1).max(64),
  sender: z.string().min(1).max(64).optional(),
  amount: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,37})(?:\.\d{1,18})?$/)
    .refine((v) => /[1-9]/.test(v)),
  destination_tag: z.number().int().min(0).max(4294967295).optional(),
  memo: z
    .string()
    .min(1)
    .refine((v) => Buffer.byteLength(v) <= 28 || /^[a-fA-F0-9]{64}$/.test(v))
    .optional(),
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
  const valid = (v) => chains[chain].valid(v);
  // Refuse routing data the chain cannot carry rather than ignoring it.
  if (
    (i.destination_tag !== undefined && chain !== "xrpl") ||
    (i.memo !== undefined && chain !== "stellar")
  )
    throw new InputError();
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
  const a = createAdapter(i, env, fetcher);
  const context = await optional(() => a.start());
  const [controls, destination, liquidity, screen] = await Promise.all([
    context && optional(() => a.getAssetControls(asset)),
    context && optional(() => a.verifyDestination(recipient, asset)),
    context && optional(() => a.getLiquidityDepth(asset, amount)),
    optional(() => screenParties(a, now())),
  ]);
  const age = now() - Date.parse(context?.timestamp_utc);
  const fresh = age >= -5000 && age <= chains[chain].maxAge;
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
