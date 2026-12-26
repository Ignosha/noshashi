import { receiptFor } from "../asset-risk-receipt.js";

import { messages } from "./messages.js";
export async function decide(intent, snapshot) {
  const {
    controls: c,
    destination: d,
    liquidity: l,
    context,
    screening,
    fresh,
  } = snapshot;
  const reasons = [];
  function add(code, severity = "review") {
    const title = code.toLowerCase().replaceAll("_", " ");
    reasons.push({
      code,
      severity,
      title,
      localized_message:
        messages[code]?.[
          intent.locale === "fr" ? 2 : intent.locale === "es" ? 1 : 0
        ] ?? title[0].toUpperCase() + title.slice(1) + ".",
    });
  }
  if (!fresh) add("LEDGER_FRESHNESS_UNVERIFIED");
  if (!c) add("CONTROLS_UNAVAILABLE");
  else {
    if (c.canonical === false) add("TOKEN_LOOKALIKE", "block");
    else if (c.canonical !== true) add("UNVERIFIED_TOKEN");
    if (c.paused) add("TRANSFERS_DISABLED", "block");
    for (const key of ["freeze", "clawback", "blacklist", "upgradeable"])
      if (c[key]) add(key.toUpperCase() + "_CAPABILITY", "info");
    if (c.pausable) add("PAUSE_CAPABILITY", "info");
    if (c.mintAuthority) add("MINT_AUTHORITY_ACTIVE", "info");
    if (c.authorization) add("AUTHORIZATION_REQUIRED", "info");
    for (const code of c.review) add(code);
  }
  if (!d) add("DESTINATION_UNAVAILABLE");
  else {
    for (const code of d.blockers) add(code, "block");
    for (const code of d.review) add(code);
    if ((!d.exists || !d.ready) && !d.blockers.length && !d.review.length)
      add("DESTINATION_UNCONFIRMED");
  }
  if (screening === "blocked") add("ADDRESS_FLAGGED", "block");
  else if (screening === "ofac_match") add("OFAC_ADDRESS_MATCH", "block");
  else if (screening === "ofac_ambiguous") add("OFAC_NETWORK_REVIEW");
  else if (screening === "ofac_limited") add("OFAC_LIMITED_COVERAGE");
  else if (screening === "ofac_accepted") add("OFAC_LIST_ONLY", "info");
  else if (screening !== "clear") add("SCREENING_UNAVAILABLE");
  if (!l || !l.fillable || !Number.isFinite(l.slippageBps) || l.slippageBps < 0)
    add("EXIT_DEPTH_UNCONFIRMED");
  else if (l.slippageBps > 100) add("HIGH_SLIPPAGE");
  const score = Math.max(
    0,
    ...reasons.map((r) => ({ block: 100, review: 50, info: 10 })[r.severity]),
  );
  const schema_version = "1.0.0";
  return {
    verdict: score === 100 ? "NO-GO" : score >= 50 ? "HOLD" : "GO",
    risk_score: score,
    reasons,
    ledger_context: context,
    evidence: {
      canonical_payload_hash_sha256: await receiptFor({
        schema_version,
        intent,
        snapshot,
      }),
      schema_version,
    },
  };
}
