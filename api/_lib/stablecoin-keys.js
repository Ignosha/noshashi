/*
 * Paid access to the Stablecoin Desk API, without a database.
 *
 * Same model as the Rippling Exposure API (rippling-keys.js): keys are
 * issued by hand after an invoice is paid, and only their SHA-256 hashes
 * are stored, in the STABLECOIN_API_KEYS environment variable:
 *
 *   STABLECOIN_API_KEYS="team:9f86d0…,institution:2c26b4…"
 *
 * A caller sends `Authorization: Bearer nsh_stc_…`. With no variable set,
 * the paid routes answer 402 with how to buy, and the free routes keep
 * working. Per-minute limits are per warm instance (see rate-limit.js).
 *
 * Prices here are the ones the page shows. Change them in one place.
 */

import { createHash, timingSafeEqual } from "node:crypto";

export const STABLECOIN_PLANS = {
  free: { label: "Free", monthly_usd: 0, per_minute: 12, reconcile: 0, report: false },
  builder: { label: "Builder", monthly_usd: 299, per_minute: 60, reconcile: 25, report: true },
  team: { label: "Team", monthly_usd: 1250, per_minute: 120, reconcile: 100, report: true },
  institution: { label: "Institution", monthly_usd: 3500, per_minute: 300, reconcile: 250, report: true },
};

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

export function parseKeys(value = "") {
  return String(value)
    .split(",")
    .map((entry) => entry.trim().split(":"))
    .filter(([plan, hash]) => STABLECOIN_PLANS[plan] && plan !== "free" && /^[0-9a-f]{64}$/.test(hash ?? ""))
    .map(([plan, hash]) => ({ plan, hash }));
}

/** "free" without a key; null for a key that is not valid. */
export function stablecoinPlanFor(req, env = process.env) {
  const header = String(req.headers?.authorization ?? "");
  if (!header) return "free";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!/^nsh_stc_[A-Za-z0-9_-]{24,}$/.test(token)) return null;
  const hash = Buffer.from(sha256(token), "hex");
  for (const k of parseKeys(env.STABLECOIN_API_KEYS)) {
    if (timingSafeEqual(hash, Buffer.from(k.hash, "hex"))) return k.plan;
  }
  return null;
}

export const BUY = "This needs a paid Stablecoin Desk plan (Builder, Team or Institution). Compare plans at https://www.noshashi.app/stablecoins/#plans and email institutions@noshashi.app to confirm scope, payment terms and when API access can start.";

export function upgradeOffer(current = "free") {
  const order = ["free", "builder", "team", "institution"];
  return {
    current,
    plans: order
      .filter((id) => order.indexOf(id) > order.indexOf(current))
      .map((id) => {
        const p = STABLECOIN_PLANS[id];
        return {
          id, label: p.label, monthly_usd: p.monthly_usd,
          unlocks: [`${p.per_minute} calls a minute`, `reconcile up to ${p.reconcile} payments a call`, "evidence reports", "month-end holder statements"],
          buy_url: "https://www.noshashi.app/stablecoins/#plans",
          order_url: `mailto:institutions@noshashi.app?subject=${encodeURIComponent(`Stablecoin Desk API: ${p.label} plan`)}`,
        };
      }),
    compare_url: "https://www.noshashi.app/stablecoins/#plans",
    contact: "institutions@noshashi.app",
  };
}
