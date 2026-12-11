// Reuse the existing exact-decimal settlement evaluator. No submission or custody.
import { evaluateSettlement, validateExpectation, unresolvedSettlement, HASH } from "../../api/_lib/settlement-exceptions.js";
import { rpc } from "./ledger.ts";
import { recoverRead } from "./rapid-response.ts";
import { canonical, sha256 } from "./guard.ts";

export function parseReconciliation(body: Record<string, unknown>) {
  if (typeof body.transaction_hash !== "string" || !HASH.test(body.transaction_hash)) throw new Error("Valid transaction hash required");
  return { hash: body.transaction_hash.toUpperCase(), expectation: validateExpectation(body.expectation) };
}
export async function reconcilePayment(input: ReturnType<typeof parseReconciliation>, servers: string[], signal: AbortSignal, read = rpc) {
  const origins = [...new Map(servers.map(s => [new URL(s).origin,s])).values()].slice(0,2);
  const finish = (report: ReturnType<typeof unresolvedSettlement>, ledgerHash: string | null) => {
    const evidence = { schema:"noshashi.protect.reconcile/1", ...report, ledger_hash: ledgerHash,
      corroborated: ledgerHash !== null, authorizationGranted:false,
      limitation:"Caller-asserted expectation; RPC agreement is not validator consensus, beneficiary identity, or off-chain credit confirmation." };
    return {...evidence, receiptHash:sha256(canonical(evidence))};
  };
  const unknown = (reason: string) => finish(unresolvedSettlement(input.expectation,input.hash,reason),null);
  if (origins.length !== 2) return unknown("TWO_ENDPOINTS_REQUIRED");
  try {
    const observations = await Promise.all(origins.map(async server => {
      const result = await recoverRead("tx",[server],(endpoint,attempt)=>read(endpoint,"tx",{transaction:input.hash,binary:false},attempt),
        r=>r.validated===true,{budgetMs:4000,attemptMs:3500,signal});
      const report = evaluateSettlement(input.expectation,result,input.hash);
      if (report.status === "UNRESOLVED") return { report, ledgerHash: null };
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
      return { report, ledgerHash: typeof ledgerHash === "string" && HASH.test(ledgerHash) ? ledgerHash.toUpperCase() : null };
    }));
    const [first, second] = observations;
    if (!first.ledgerHash || !second.ledgerHash) return unknown("INCOMPLETE_LEDGER_EVIDENCE");
    // Compare material observations, not optional close-time formatting across RPC versions.
    const comparable = ({ report, ledgerHash }: typeof first) => {
      const { ledger_close_time: _displayTime, ...observed } = report.observed ?? {};
      return { ledgerHash, status: report.status, findings: report.findings, ledgerIndex: report.ledger_index,
        checks: report.checks, delivered: report.delivered, observed };
    };
    if (canonical(comparable(first)) !== canonical(comparable(second))) return unknown("RPC_EVIDENCE_CONFLICT");
    return finish(first.report,first.ledgerHash);
  } catch { return unknown("LEDGER_EVIDENCE_UNAVAILABLE"); }
}
