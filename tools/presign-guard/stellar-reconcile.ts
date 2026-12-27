import { requireTlsVerification } from "./ledger.ts";
import { MAX_STELLAR_AMOUNT, STELLAR_USDC_ISSUER, isStellarUint64, stellarAmountUnits } from "../../api/_lib/stellar-payment.js";
import { isStellarAccountId } from "../../api/_lib/stellar-strkey.js";
import { canonical, sha256 } from "./guard.ts";

export const stellarNetworks = {
  "stellar-pubnet": "Public Global Stellar Network ; September 2015",
  "stellar-testnet": "Test SDF Network ; September 2015",
} as const;
export type StellarNetwork = keyof typeof stellarNetworks;
type Network = StellarNetwork;
export type StellarConfig = { network: Network; horizonUrls: string[] };
export type StellarPaymentIntent = {
  destination: string;
  source?: string;
  asset: "XLM" | "USDC";
  amount: string;
  memoId?: string | null;
};
export type StellarSettlementIntent = StellarPaymentIntent & { operationId: string; transactionHash: string };
type Json = Record<string, unknown>;
const hash = /^[a-f0-9]{64}$/;
const operationMask = 0xfffn;
const maxBody = 262_144;

export function stellarEndpoints(config: StellarConfig) {
  if (!config || !Object.hasOwn(stellarNetworks, config.network) || !Array.isArray(config.horizonUrls) || config.horizonUrls.length !== 2) {
    throw new Error("Configure a Stellar network and two Horizon HTTPS endpoints");
  }
  const urls = config.horizonUrls.map(value => {
    if (typeof value !== "string" || value.length > 2048) throw new Error("Invalid Horizon endpoint");
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("Horizon endpoint requires HTTPS and a clean base URL");
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    return url;
  });
  const host = (url: URL) => url.hostname.replace(/\.$/, "");
  if (host(urls[0]) === host(urls[1])) throw new Error("Horizon endpoints must use distinct hostnames");
  return { network: config.network, urls };
}

export function parseStellarPaymentIntent(body: Record<string, unknown>, network: Network) {
  const { destination, source, asset, amount, memoId = null } = body;
  if (Object.keys(body).some(key => !["destination", "source", "asset", "amount", "memoId"].includes(key)) ||
      typeof destination !== "string" || !isStellarAccountId(destination) || (source !== undefined && (typeof source !== "string" || !isStellarAccountId(source))) ||
      (asset !== "XLM" && (asset !== "USDC" || network !== "stellar-pubnet")) || typeof amount !== "string" ||
      (memoId !== null && (typeof memoId !== "string" || !isStellarUint64(memoId)))) throw new Error("Invalid Stellar settlement intent");
  const units = stellarAmountUnits(amount);
  if (!units || units < 0n || units > MAX_STELLAR_AMOUNT) throw new Error("Invalid Stellar payment amount");
  return { destination, ...(source === undefined ? {} : { source }), asset, amount, amountInBaseUnits: units.toString(), memoId };
}

export function parseStellarIntent(body: Record<string, unknown>, network: Network) {
  const { operationId, transactionHash, ...payment } = body;
  if (typeof operationId !== "string" || !isStellarUint64(operationId) || typeof transactionHash !== "string" || !hash.test(transactionHash.toLowerCase())) {
    throw new Error("Invalid Stellar transaction reference");
  }
  const id = BigInt(operationId);
  const opNumber = Number(id & operationMask);
  const ledgerIndex = Number(id >> 32n);
  if (!ledgerIndex || !opNumber || !((id >> 12n) & 0xfffffn)) throw new Error("Invalid Stellar operation ID");
  return {
    ...parseStellarPaymentIntent(payment, network), operationId, transactionHash: transactionHash.toLowerCase(),
    ledgerIndex, operationNumber: opNumber, transactionToken: (id - BigInt(opNumber)).toString(),
  };
}

type Intent = ReturnType<typeof parseStellarIntent>;
type EvidenceFailureCode = "STELLAR_NETWORK_UNCONFIRMED" | "STELLAR_LEDGER_UNCONFIRMED" | "STELLAR_OPERATION_UNCONFIRMED" |
  "STELLAR_TRANSACTION_UNCONFIRMED" | "STELLAR_UNSUPPORTED_OPERATION" | "STELLAR_PAYMENT_EVIDENCE_INCOMPLETE";
class EvidenceFailure extends Error {
  readonly code: EvidenceFailureCode;
  constructor(code: EvidenceFailureCode) { super(code); this.code = code; }
}

function hex(value: unknown) { return typeof value === "string" && hash.test(value); }

export async function horizonJson(base: URL, path: string, signal: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<Json> {
  requireTlsVerification();
  const response = await fetchImpl(new URL(path, base), { method: "GET", headers: { accept: "application/json" }, redirect: "error", cache: "no-store", signal });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("Horizon response unavailable");
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBody) {
        await reader.cancel();
        throw new Error("Horizon response exceeds limit");
      }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const json: unknown = JSON.parse(Buffer.concat(parts).toString("utf8"));
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Invalid Horizon response");
  return json as Json;
}

function memoEvidence(tx: Json) {
  const { memo_type: type, memo } = tx;
  if (type === "none" && (memo === undefined || memo === null)) return { type, id: null };
  if (type === "id" && typeof memo === "string" && isStellarUint64(memo)) return { type, id: memo };
  if (typeof memo === "string" && ((type === "text" && Buffer.byteLength(memo) <= 28) ||
      ((type === "hash" || type === "return") && /^[A-Za-z0-9+/]{43}=$/.test(memo) && Buffer.from(memo, "base64").toString("base64") === memo))) {
    return { type, id: null, digest: sha256(memo) };
  }
  throw new EvidenceFailure("STELLAR_PAYMENT_EVIDENCE_INCOMPLETE");
}

const native = { code: "XLM", issuer: null };
const usdc = { code: "USDC", issuer: STELLAR_USDC_ISSUER };

function observedAsset(operation: Json) {
  const { asset_type: type, asset_code: code, asset_issuer: issuer } = operation;
  if (type === "native" && code === undefined && issuer === undefined) return native;
  if (typeof code === "string" && typeof issuer === "string" && isStellarAccountId(issuer) &&
      ((type === "credit_alphanum4" && /^[A-Za-z0-9]{1,4}$/.test(code)) || (type === "credit_alphanum12" && /^[A-Za-z0-9]{5,12}$/.test(code)))) {
    return { code, issuer };
  }
  throw new EvidenceFailure("STELLAR_PAYMENT_EVIDENCE_INCOMPLETE");
}

/** Performs a read-only Horizon observation using a single configured origin. */
export async function readStellarEvidence(base: URL, network: Network, intent: Intent, signal: AbortSignal, fetchImpl = fetch) {
  const get = (path: string) => horizonJson(base, path, signal, fetchImpl);
  const service = await get("");
  if (service.network_passphrase !== stellarNetworks[network]) throw new EvidenceFailure("STELLAR_NETWORK_UNCONFIRMED");
  const [operation, tx, ledger] = await Promise.all([
    get(`operations/${intent.operationId}`), get(`transactions/${intent.transactionHash}`), get(`ledgers/${intent.ledgerIndex}`),
  ]);
  if (ledger.sequence !== intent.ledgerIndex || !hex(ledger.hash)) throw new EvidenceFailure("STELLAR_LEDGER_UNCONFIRMED");
  if (operation.id !== intent.operationId || operation.paging_token !== intent.operationId || operation.transaction_hash !== intent.transactionHash) {
    throw new EvidenceFailure("STELLAR_OPERATION_UNCONFIRMED");
  }
  if (tx.hash !== intent.transactionHash || tx.paging_token !== intent.transactionToken || tx.ledger !== intent.ledgerIndex ||
      typeof tx.operation_count !== "number" || !Number.isInteger(tx.operation_count) || tx.operation_count < intent.operationNumber ||
      typeof tx.successful !== "boolean" || operation.transaction_successful !== tx.successful) {
    throw new EvidenceFailure("STELLAR_TRANSACTION_UNCONFIRMED");
  }
  const anchor = { ledgerHash: ledger.hash as string, ledgerIndex: intent.ledgerIndex, successful: tx.successful };
  if (operation.type !== "payment" || ["from_muxed", "from_muxed_id", "to_muxed", "to_muxed_id"].some(field => operation[field] != null)) {
    throw new EvidenceFailure("STELLAR_UNSUPPORTED_OPERATION");
  }
  if (!tx.successful) return { ...anchor, payment: null };
  const { from, to } = operation;
  const units = stellarAmountUnits(operation.amount);
  if (typeof from !== "string" || !isStellarAccountId(from) || typeof to !== "string" || !isStellarAccountId(to) || !units || units < 0n || units > MAX_STELLAR_AMOUNT) {
    throw new EvidenceFailure("STELLAR_PAYMENT_EVIDENCE_INCOMPLETE");
  }
  return { ...anchor, payment: { source: from, destination: to, asset: observedAsset(operation), amountInBaseUnits: units.toString(), memo: memoEvidence(tx) } };
}

export async function reconcileStellarPayment(intent: Intent, config: ReturnType<typeof stellarEndpoints>, signal: AbortSignal, fetchImpl = fetch) {
  const { network, urls } = config;
  const assertedAsset = intent.asset === "XLM" ? native : usdc;
  const results = await Promise.all(urls.map(async url => {
    try { return { origin: url.origin, observed: await readStellarEvidence(url, network, intent, signal, fetchImpl), reason: null }; }
    catch (error) { return { origin: url.origin, observed: null, reason: error instanceof EvidenceFailure ? error.code : "STELLAR_HORIZON_UNAVAILABLE" }; }
  }));
  const [first, second] = results;
  const finish = (status: "MATCHED" | "EXCEPTION" | "UNRESOLVED", findings: string[], observed: typeof first.observed = null) => {
    const report = {
      schema: "noshashi.protect.stellar-reconcile/1" as const, network, intent, assertedAsset, status, findings, observed,
      sources: results.map(({ origin, reason }) => ({ origin, reason })), corroborated: observed !== null, authorizationGranted: false as const,
      limitation: "Agreement between two configured Horizon sources covers the specified ledger operation and institutional assertions. It does not establish off-chain credit or recipient ownership.",
    };
    return { ...report, receiptHash: sha256(canonical(report)) };
  };
  if (!first.observed || !second.observed) return finish("UNRESOLVED", [...new Set(results.flatMap(result => result.reason ?? []))].sort());
  if (canonical(first.observed) !== canonical(second.observed)) return finish("UNRESOLVED", ["STELLAR_HORIZON_DISAGREEMENT"]);
  const { payment } = first.observed;
  if (!payment) return finish("EXCEPTION", ["PAYMENT_FAILED"], first.observed);
  const findings = [
    payment.destination !== intent.destination && "DESTINATION_MISMATCH",
    intent.source !== undefined && payment.source !== intent.source && "SOURCE_MISMATCH",
    (payment.asset.code !== assertedAsset.code || payment.asset.issuer !== assertedAsset.issuer) && "ASSET_MISMATCH",
    payment.amountInBaseUnits !== intent.amountInBaseUnits && "DELIVERED_AMOUNT_MISMATCH",
    (intent.memoId === null ? payment.memo.type !== "none" : payment.memo.type !== "id" || payment.memo.id !== intent.memoId) && "MEMO_MISMATCH",
  ].filter((finding): finding is string => typeof finding === "string");
  return findings.length ? finish("EXCEPTION", findings, first.observed) : finish("MATCHED", ["EXACT_LEDGER_MATCH"], first.observed);
}
