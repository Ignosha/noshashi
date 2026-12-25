// Reuse the existing exact-decimal settlement evaluator. No submission or custody.
import { evaluateSettlement, validateExpectation, unresolvedSettlement, HASH } from "../../api/_lib/settlement-exceptions.js";
import { rpc } from "./ledger.ts";
import { recoverRead } from "./rapid-response.ts";
import { canonical, sha256, signedTransactionId, signingHash, withoutApiFields } from "./guard.ts";

export function parseReconciliation(body: Record<string, unknown>) {
  if (typeof body.transaction_hash !== "string" || !HASH.test(body.transaction_hash)) throw new Error("Valid transaction hash required");
  const expected = body.expected_signing_hash;
  if (expected !== undefined && (typeof expected !== "string" || !HASH.test(expected))) throw new Error("Invalid expected signing hash");
  const expectation = validateExpectation(body.expectation);
  if (expected && !expectation.source) throw new Error("Bound settlement requires an expected sender");
  return { hash: body.transaction_hash.toUpperCase(), expectation, ...(expected ? { expectedSigningHash: expected.toUpperCase() } : {}) };
}
export async function reconcilePayment(input: ReturnType<typeof parseReconciliation>, servers: string[], signal: AbortSignal, read = rpc, networkId = 0) {
  const origins = [...new Map(servers.map(s => [new URL(s).hostname.replace(/\.$/, ""), s])).values()].slice(0, 2);
  const expected = input.expectedSigningHash;
  let verifiedNetworkId: number | null = null;
  const finish = (report: ReturnType<typeof unresolvedSettlement>, ledgerHash: string | null, observedSigningHash: string | null = null) => {
    const evidence = { schema:"noshashi.protect.reconcile/1", ...report, network_id: verifiedNetworkId, ledger_hash: ledgerHash,
      corroborated: ledgerHash !== null, authorizationGranted:false,
      ...(expected ? { payment_binding: { network: "xrpl-mainnet", expected_signing_hash: expected,
        observed_signing_hash: observedSigningHash, result: !observedSigningHash ? "UNAVAILABLE" :
          expected === observedSigningHash ? "MATCH" : "MISMATCH" } } : {}),
      limitation:"Caller-asserted expectation; RPC agreement is not validator consensus, beneficiary identity, or off-chain credit confirmation." };
    return {...evidence, receiptHash:sha256(canonical(evidence))};
  };
  const unknown = (reason: string) => finish(unresolvedSettlement(input.expectation,input.hash,reason),null);
  if (origins.length !== 2) return unknown("TWO_ENDPOINTS_REQUIRED");
  if (!Number.isSafeInteger(networkId) || networkId < 0 || networkId > 0xffffffff || (expected && networkId !== 0)) {
    return unknown("XRPL_NETWORK_UNCONFIRMED");
  }
  // Always verify the same two hosts that will supply transaction evidence.
  // The Guard defaults to mainnet; only the operator-owned monitor may select
  // another network. An HTTP request cannot override it.
  try {
    const networkSignal = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
    const info = await Promise.all(origins.map(server => read(server, "server_info", {}, networkSignal)));
    if (info.some(r => r.info?.network_id !== networkId)) return unknown("XRPL_NETWORK_UNCONFIRMED");
    verifiedNetworkId = networkId;
  } catch { return unknown("XRPL_NETWORK_UNAVAILABLE"); }
  try {
    const observations = await Promise.all(origins.map(async server => {
      const result = await recoverRead("tx",[server],(endpoint,attempt)=>read(endpoint,"tx",{transaction:input.hash,binary:false, ...(expected ? { api_version: 2 } : {})},attempt),
        r=>r.validated===true,{budgetMs:4000,attemptMs:3500,signal});
      const payment = result.tx_json ?? result;
      if (payment.TransactionType === "Payment" &&
          ((payment.Flags !== undefined && (!Number.isSafeInteger(payment.Flags) || payment.Flags < 0 || payment.Flags > 0xffffffff)) ||
           (payment.DestinationTag !== undefined && (!Number.isSafeInteger(payment.DestinationTag) || payment.DestinationTag < 0 || payment.DestinationTag > 0xffffffff)) ||
           (result.tx_json && ((payment.hash !== undefined && payment.hash !== result.hash) ||
              (payment.ledger_index !== undefined && payment.ledger_index !== result.ledger_index))))) {
        throw new Error("Inconsistent payment evidence");
      }
      let observedSigningHash: string | null = null;
      if (expected) {
        // Require API v2. Rebuild the TXN ID before comparing the single-signing
        // hash. No invoice details or pre-sign hashes go to either provider.
        const tx = result.tx_json;
        if (!tx || tx.Signers !== undefined || typeof tx.SigningPubKey !== "string" ||
            !/^(ED|02|03)[a-f0-9]{64}$/i.test(tx.SigningPubKey) || typeof tx.TxnSignature !== "string" ||
            !/^(?:[a-f0-9]{2}){64,72}$/i.test(tx.TxnSignature) ||
            (tx.Amount !== undefined && tx.DeliverMax !== undefined && canonical(tx.Amount) !== canonical(tx.DeliverMax))) {
          throw new Error("Missing single-signed transaction");
        }
        const normalized = withoutApiFields(tx);
        if (signedTransactionId(normalized) !== input.hash) throw new Error("Inconsistent transaction bytes");
        observedSigningHash = signingHash(normalized);
      }
      const report = evaluateSettlement(input.expectation,result,input.hash);
      if (report.status === "UNRESOLVED") return { report, ledgerHash: null, observedSigningHash: null };
      let ledgerHash: unknown = result.ledger_hash;
      if (ledgerHash === undefined) {
        // Older RPC transaction replies omit the hash. Resolve the same historical index on that very node.
        const index = report.ledger_index;
        const ledger = await recoverRead("ledger", [server],
          (endpoint, attempt) => read(endpoint, "ledger", { ledger_index: index }, attempt),
          r => r.validated === true && Number(r.ledger_index ?? r.ledger?.ledger_index) === index,
          { budgetMs: 1500, attemptMs: 1500, signal });
        ledgerHash = ledger.ledger_hash ?? ledger.ledger?.ledger_hash;
      }
      return { report, observedSigningHash, ledgerHash: typeof ledgerHash === "string" && HASH.test(ledgerHash) ? ledgerHash.toUpperCase() : null };
    }));
    const [first, second] = observations;
    if (!first.ledgerHash || !second.ledgerHash) return unknown("INCOMPLETE_LEDGER_EVIDENCE");
    // Compare material observations, not optional close-time formatting across RPC versions.
    const comparable = ({ report, ledgerHash, observedSigningHash }: typeof first) => {
      const { ledger_close_time: _displayTime, ...observed } = report.observed ?? {};
      return { ledgerHash, observedSigningHash, status: report.status, findings: report.findings, ledgerIndex: report.ledger_index,
        checks: report.checks, delivered: report.delivered, observed };
    };
    if (canonical(comparable(first)) !== canonical(comparable(second))) return unknown("RPC_EVIDENCE_CONFLICT");
    if (expected && first.observedSigningHash !== expected) {
      const findings = first.report.findings.filter((f: string) => f !== "EXACT_LEDGER_MATCH");
      return finish({ ...first.report, status: "EXCEPTION", findings: [...findings, "SIGNING_HASH_MISMATCH"] },
        first.ledgerHash, first.observedSigningHash);
    }
    return finish(first.report, first.ledgerHash, first.observedSigningHash);
  } catch { return unknown("LEDGER_EVIDENCE_UNAVAILABLE"); }
}
