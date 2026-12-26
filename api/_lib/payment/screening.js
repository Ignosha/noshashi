import { screenOfac } from "./ofac.js";
import { isAddress } from "viem";
import { isAddress as solanaAddress } from "@solana/addresses";
import { isValidClassicAddress } from "../classic-address.js";
import { isStellarAccountId } from "../stellar.js";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { networks } from "./modern.js";
import { check } from "./common.js";

const snapshot = z.strictObject({
  version: z.string().min(1),
  asOf: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  chain: z.enum(["xrpl", "stellar", "solana", ...Object.keys(networks)]),
  regions: z.array(z.string().regex(/^(?:[A-Z]{2}|\*)$/)).min(1),
  blocked: z.array(z.string().min(1).max(64)).min(1),
});

// A locally provisioned feed must cover the chain and requested jurisdiction.
// Never fall back from a broken external provider to a less restrictive source.
export async function screen(adapter, now) {
  const {
    env,
    intent: { chain, recipient, sender, region },
  } = adapter;
  if (env.SCREENING_URL) {
    const url = new URL(env.SCREENING_URL);
    check(url.protocol === "https:" && !url.username && !url.password);
    return adapter.read(
      "screening",
      env.SCREENING_URL,
      { chain, recipient, sender, region },
      env.SCREENING_TOKEN
        ? { authorization: "Bearer " + env.SCREENING_TOKEN }
        : {},
    );
  }
  if (
    !env.SCREENING_FILE &&
    !env.SCREENING_SHA256 &&
    env.NOSHASHI_OFAC === "1"
  ) {
    return screenOfac(adapter, now);
  }
  check(env.SCREENING_FILE && env.SCREENING_SHA256);
  const bytes = await readFile(env.SCREENING_FILE, { signal: adapter.signal });
  const digest = createHash("sha256").update(bytes).digest("hex");
  check(digest === env.SCREENING_SHA256);
  const feeds = z.array(snapshot).parse(JSON.parse(bytes.toString()));
  const selected = feeds.filter(
    (s) =>
      s.chain === chain &&
      (s.regions.includes("*") || s.regions.includes(region)),
  );
  check(selected.length > 0);
  const normalize = (v) =>
    Object.hasOwn(networks, chain) ? v.toLowerCase() : v;
  const valid =
    {
      xrpl: isValidClassicAddress,
      stellar: isStellarAccountId,
      solana: solanaAddress,
    }[chain] ?? ((v) => isAddress(v, { strict: false }));
  const parties = [recipient, sender].filter(Boolean).map(normalize);
  let status = "clear";
  const sources = selected.map((s) => {
    const start = Date.parse(s.asOf),
      end = Date.parse(s.expiresAt);
    check(start <= now && now < end && end - start <= 86400000);
    check(s.blocked.every((v) => valid(v)));
    if (s.blocked.some((a) => parties.includes(normalize(a))))
      status = "blocked";
    return { version: s.version, asOf: s.asOf, expiresAt: s.expiresAt };
  });
  return (adapter.readings.screening = { digest, sources, status });
}
