// Server-side TypeScript client. For browser use, route through your own authenticated backend.
export type Chain =
  "xrpl" | "stellar" | "ethereum" | "base" | "arbitrum" | "polygon" | "solana";
export interface Payment {
  chain: Chain;
  asset: string;
  amount: string;
  recipient: string;
  sender?: string;
  region?: string;
  locale?: string;
}
export interface Verification {
  verdict: "GO" | "HOLD" | "NO-GO";
  risk_score: number;
  reasons: Array<{
    code: string;
    severity: "info" | "review" | "block";
    title: string;
    localized_message: string;
  }>;
  ledger_context: {
    chain: Chain;
    ledger_index_or_block: string | null;
    timestamp_utc: string | null;
    finality_status: "unknown" | "finalized" | "validated";
  };
  evidence: { schema_version: string; canonical_payload_hash_sha256: string };
}
export async function verifyPayment(
  payment: Payment,
  key: string,
  request: typeof fetch = fetch,
): Promise<Verification> {
  if (!key || typeof payment.amount !== "string")
    throw Error("Expected a bearer key and decimal string");
  const r = await request("https://www.noshashi.app/v1/verify-payment", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: {
      authorization: "Bearer " + key,
      "content-type": "application/json",
    },
    body: JSON.stringify(payment),
  });
  if (r.status !== 200) throw Error("Verification HTTP " + r.status);
  const v: Verification = await r.json();
  if (
    !["GO", "HOLD", "NO-GO"].includes(v.verdict) ||
    v.ledger_context?.chain !== payment.chain ||
    !Number.isInteger(v.risk_score) ||
    v.risk_score < 0 ||
    v.risk_score > 100 ||
    !Array.isArray(v.reasons) ||
    v.evidence?.schema_version !== "1.0.0" ||
    !/^[0-9A-F]{64}$/.test(v.evidence.canonical_payload_hash_sha256) ||
    (v.verdict === "GO" &&
      (v.risk_score >= 50 ||
        !v.ledger_context.timestamp_utc ||
        !v.ledger_context.ledger_index_or_block ||
        !["validated", "finalized"].includes(
          v.ledger_context.finality_status,
        ) ||
        v.reasons.some((x) => x.severity !== "info")))
  )
    throw Error("Invalid verification");
  return v;
}
