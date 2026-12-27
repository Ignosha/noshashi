import type { HybridEvidenceProof } from "./hybrid-passport.ts";
import type { assessCryptoInventory } from "./quantum-assurance.ts";
import type { reconcileStellarPayment, StellarPaymentIntent, StellarSettlementIntent } from "./stellar-reconcile.ts";
import type { assessStellarPreflight } from "./stellar-preflight.ts";

export type Inventory = { inventoryId: string; assets: {
  assetId: string; purpose: "signature" | "key-establishment" | "transport" | "other";
  algorithm?: string; certificatePem?: string; dataLifetimeYears?: number;
  tls?: { minimumVersion?: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3"; keyExchangeGroups?: string[] };
}[] };
export type SettlementInput = { transaction_hash: string; expected_signing_hash?: string; expectation: {
  invoice_id: string; destination: string; destination_tag?: number; expected_amount: string; source?: string;
  asset: { kind: "xrp" } | { kind: "issued"; currency: string; issuer: string };
} };
export type Unsigned = ({ tx_json: Record<string, unknown> } | { tx_blob: string }) & { requestId?: string; signingHash?: string };
type Advice = { action: "ADVISORY"; assessedAction: "APPROVE" | "REJECT" | "RETRY"; authorizationGranted: false;
  passportStatus?: "signed" | "not_configured"; passport?: unknown };
type Delivery = { asset: SettlementInput["expectation"]["asset"]; value: string };
export type Settlement = {
  schema: string; rule_version: string; transaction_hash: string; expectation: SettlementInput["expectation"];
  ledger_index: number | null; network_id: number | null; validated: boolean; findings: string[]; delivered: Delivery | null;
  observed: { transaction_type: string; transaction_result: string; ledger_index: number;
    source: string | null; destination: string | null; destination_tag: number | null;
    partial_payment_flag: boolean; delivered: Delivery | null; ledger_close_time: string | null } | null;
  payment_binding?: { network: "xrpl-mainnet"; expected_signing_hash: string;
    observed_signing_hash: string | null; result: "MATCH" | "MISMATCH" | "UNAVAILABLE" };
  status: "MATCHED" | "EXCEPTION" | "UNRESOLVED"; corroborated: boolean; ledger_hash: string | null;
  authorizationGranted: false; receiptHash: string; hybridEvidence?: HybridEvidenceProof };
export type Assessment = ReturnType<typeof assessCryptoInventory> & { hybridEvidence: HybridEvidenceProof };
type StellarSettlement = Awaited<ReturnType<typeof reconcileStellarPayment>> & { hybridEvidence?: HybridEvidenceProof };
type StellarPreflight = Awaited<ReturnType<typeof assessStellarPreflight>> & { hybridEvidence?: HybridEvidenceProof };

export class ProtectRequestError extends Error {
  readonly status: number;
  readonly retryAfter: number | null;

  constructor(status: number, retryAfter: number | null) {
    super(`Protect request failed (HTTP ${status})`);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function createProtectClient(options: {
  baseUrl: string; guardToken?: string; assuranceToken?: string; allowLoopbackHttp?: boolean;
}) {
  const base = new URL(options.baseUrl);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
  const allowsHttp = base.protocol === "http:" && loopback && options.allowLoopbackHttp === true;
  if ((base.protocol !== "https:" && !allowsHttp) || base.username || base.password || base.search || base.hash ||
      base.pathname !== "/") throw new Error("Use the HTTPS origin of your institution-hosted guard");

  async function post<T>(path: string, body: unknown, token: string | undefined, signal?: AbortSignal): Promise<T> {
    if (!token && !allowsHttp) throw new Error("Missing endpoint credential");
    const deadline = AbortSignal.timeout(25_000);
    const response = await fetch(new URL(path, base), {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
    if (!response.ok) {
      const retryAfter = response.headers.get("retry-after");
      await response.body?.cancel();
      throw new ProtectRequestError(response.status, retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : null);
    }
    // A successful response can still be unresolved. Verify proof independently before relying on it.
    return response.json() as Promise<T>;
  }

  return {
    diagnose: (input: Unsigned, signal?: AbortSignal) => post<Advice>("/v1/protect/diagnose", input, options.guardToken, signal),
    reconcile: (input: SettlementInput, signal?: AbortSignal) => post<Settlement>("/v1/protect/reconcile", input, options.guardToken, signal),
    reconcileStellar: (input: StellarSettlementIntent, signal?: AbortSignal) => post<StellarSettlement>("/v1/protect/stellar/reconcile", input, options.guardToken, signal),
    preflightStellar: (input: StellarPaymentIntent, signal?: AbortSignal) => post<StellarPreflight>("/v1/protect/stellar/preflight", input, options.guardToken, signal),
    assess: (input: Inventory, signal?: AbortSignal) => post<Assessment>("/v1/protect/quantum/assess", input, options.assuranceToken, signal),
  };
}
