/** Wallet-side evidence correlation. This module has no signing or payout capability. */
import { DatabaseSync } from "node:sqlite";
import { privateDatabase } from "./secure-files.ts";
import { comparePaymentAmounts, sameAsset, HASH, RULE_VERSION } from "../../api/_lib/settlement-exceptions.js";
import { canonical, sha256 } from "./guard.ts";
import { verifyTrustedHybridEvidence, type HybridEvidenceProof, type TrustedHybridPair } from "./hybrid-passport.ts";
import { readRecordedHandoff, type Bundle, type Trial } from "./intent.ts";
import type { SettlementInput, Settlement } from "./client.ts";

export type CreditObservation = {
  value: {
    schema: "noshashi.protect.provider-credit/1";
    audience: string;
    provider: string;
    reference: string;
    beneficiaryHash: string;
    transactionHash: string;
    settlementHash: string;
    status: "credited" | "pending" | "declined";
    observedAt: number;
  };
  proof: HybridEvidenceProof;
};
type Context = Trial & { creditProvider?: string; creditKeys?: TrustedHybridPair[] };

/** Only an operator-recorded handoff can supply the invoice and signing hash.
 * The wallet provides the final transaction ID from its own execution record.
 */
export function settlementRequest(path: string, bundle: Bundle, trial: Trial, transactionHash: string): SettlementInput {
  if (typeof transactionHash !== "string" || !HASH.test(transactionHash)) throw new Error("HOLD: invalid transaction ID");
  const recorded = readRecordedHandoff(path, bundle, trial);
  const tx = bundle.intent.value.payment;
  const amount = tx.Amount as string | { issuer: string; currency: string; value: string };
  const drops = typeof amount === "string" ? amount.padStart(7, "0") : "";
  return {
    transaction_hash: transactionHash.toUpperCase(), expected_signing_hash: recorded.signingHash,
    expectation: {
      invoice_id: sha256(canonical([bundle.passport.receipt.requestId, recorded.receiptHash])),
      destination: tx.Destination as string, source: tx.Account as string,
      ...(tx.DestinationTag !== undefined ? { destination_tag: tx.DestinationTag as number } : {}),
      asset: typeof amount === "string" ? { kind: "xrp" } :
        { kind: "issued", currency: amount.currency, issuer: amount.issuer },
      expected_amount: typeof amount === "string" ? drops.slice(0, -6) + "." + drops.slice(-6) : amount.value,
    },
  };
}

function creditStatus(path: string, credit: CreditObservation, context: Context, bundle: Bundle,
  settlementHash: string, txId: string, closed: number) {
  const { value, proof } = credit;
  const origins = [bundle.intent.proof.keyIds, bundle.beneficiary.proof.keyIds, bundle.passport.keyIds];
  const now = Date.now();
  if (!context.creditProvider || !context.creditKeys?.length || value.provider !== context.creditProvider ||
      value.schema !== "noshashi.protect.provider-credit/1" || value.audience !== context.audience ||
      typeof value.reference !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(value.reference) ||
      value.transactionHash !== txId || value.settlementHash !== settlementHash ||
      value.beneficiaryHash !== bundle.intent.value.beneficiaryHash ||
      !Number.isSafeInteger(value.observedAt) || !Number.isFinite(closed) || closed > value.observedAt || value.observedAt > now || now - value.observedAt > 300000 ||
      !["credited", "pending", "declined"].includes(value.status) ||
      !verifyTrustedHybridEvidence("provider-credit-observation", value, proof,
        context.creditKeys.filter(k => k.status === "active"), context.revoked) ||
      origins.some(id => id.ed25519 === proof.keyIds.ed25519 || id.mlDsa65 === proof.keyIds.mlDsa65)) {
    throw new Error("HOLD: stale or untrusted provider observation");
  }
  // One stable provider reference per transaction. Repeated identical observations
  // are idempotent. An older status must never supersede a newer observation.
  const db = new DatabaseSync(privateDatabase(path, true));
  try {
    db.exec(`PRAGMA synchronous=FULL;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS credit_heads (
        payment TEXT PRIMARY KEY, reference TEXT UNIQUE NOT NULL, observed_at INTEGER NOT NULL, digest TEXT NOT NULL
      ) STRICT;`);
    const payment = sha256(canonical([context.audience, txId]));
    const reference = sha256(canonical([context.audience, context.creditProvider, value.reference]));
    const digest = sha256(canonical(value));
    const previous = db.prepare("SELECT * FROM credit_heads WHERE payment=?").get(payment);
    if (previous && (previous.reference !== reference || Number(previous.observed_at) > value.observedAt ||
        (previous.observed_at === value.observedAt && previous.digest !== digest))) {
      throw new Error("HOLD: conflicting or outdated credit observation");
    }
    if (previous?.digest !== digest) {
      db.prepare(`INSERT INTO credit_heads VALUES (?, ?, ?, ?) ON CONFLICT(payment)
        DO UPDATE SET observed_at=excluded.observed_at, digest=excluded.digest`).run(payment, reference, value.observedAt, digest);
    }
    db.exec("COMMIT");
    return value.status;
  } finally { db.close(); }
}

/** A ledger match alone leaves off-chain credit unknown. Never interpret a
 * provider statement as independent proof of credit or instruction to pay.
 */
export function inspectSettlement(path: string, bundle: Bundle, context: Context, transactionHash: string,
  response: Settlement, credit?: CreditObservation) {
  const request = settlementRequest(path, bundle, context, transactionHash);
  const { hybridEvidence, ...report } = response;
  const { receiptHash, ...body } = report;
  if (!hybridEvidence || !verifyTrustedHybridEvidence("settlement-reconciliation", report, hybridEvidence,
      context.guardKeys.filter(k => k.status === "active"), context.revoked) ||
      hybridEvidence.keyIds.ed25519 !== bundle.passport.keyIds.ed25519 ||
      hybridEvidence.keyIds.mlDsa65 !== bundle.passport.keyIds.mlDsa65 ||
      receiptHash !== sha256(canonical(body)) || report.schema !== "noshashi.protect.reconcile/1" ||
      report.rule_version !== RULE_VERSION || report.authorizationGranted !== false ||
      report.transaction_hash !== request.transaction_hash || canonical(report.expectation) !== canonical(request.expectation) ||
      report.payment_binding?.network !== "xrpl-mainnet" ||
      report.payment_binding.expected_signing_hash !== request.expected_signing_hash) {
    throw new Error("HOLD: settlement evidence does not bind the recorded payment");
  }
  const observed = report.observed;
  const expected = request.expectation;
  const matched = report.status === "MATCHED" && report.network_id === 0 && report.validated === true && report.corroborated === true &&
    typeof report.ledger_hash === "string" && HASH.test(report.ledger_hash) &&
    report.ledger_index !== null && Number.isSafeInteger(report.ledger_index) && report.ledger_index > context.ledgerIndex &&
    report.ledger_index <= Number(bundle.intent.value.payment.LastLedgerSequence) &&
    report.payment_binding.result === "MATCH" && report.payment_binding.observed_signing_hash === request.expected_signing_hash &&
    observed?.transaction_type === "Payment" && observed.transaction_result === "tesSUCCESS" &&
    observed.ledger_index === report.ledger_index && observed.partial_payment_flag === false &&
    observed.destination === expected.destination && observed.source === expected.source &&
    observed.destination_tag === (expected.destination_tag ?? null) &&
    report.delivered && canonical(observed.delivered) === canonical(report.delivered) &&
    sameAsset(report.delivered.asset, expected.asset) && comparePaymentAmounts(report.delivered.value, expected.expected_amount) === 0 &&
    canonical(report.findings) === canonical(["EXACT_LEDGER_MATCH"]);
  if (credit && !matched) throw new Error("HOLD: credit requires matching ledger evidence");
  return {
    authorizationGranted: false as const, ledger: matched ? "MATCHED" : "HOLD",
    providerCredit: credit ? creditStatus(path, credit, context, bundle, receiptHash,
      request.transaction_hash, Date.parse(observed?.ledger_close_time ?? "")) : "UNKNOWN",
    transactionHash: request.transaction_hash, passportHash: bundle.passport.receiptHash, settlementHash: receiptHash,
  };
}
