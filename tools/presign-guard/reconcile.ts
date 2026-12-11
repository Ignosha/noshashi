// Reuse the existing exact-decimal settlement evaluator. No submission or custody.
import { evaluateSettlement, validateExpectation, unresolvedSettlement, HASH } from "../../api/_lib/settlement-exceptions.js";
import { rpc } from "./ledger.ts";
import { recoverRead } from "./rapid-response.ts";
import { canonical, sha256 } from "./guard.ts";

export function parseReconciliation(body: Record<string, unknown>) {
  if (typeof body.transaction_hash !== "string" || !HASH.test(body.transaction_hash)) throw new Error("Valid transaction hash required");
  return { hash: body.transaction_hash.toUpperCase(), expectation: validateExpectation(body.expectation) };
}
export async function reconcilePayment(input: ReturnType<typeof parseReconciliation>, servers: string[], signal: AbortSignal) {
  const origins = [...new Map(servers.map(s => [new URL(s).origin,s])).values()].slice(0,2);
  const finish = (report: ReturnType<typeof unresolvedSettlement>, corroborated: boolean) => {
    const evidence = { schema:"noshashi.protect.reconcile/1", ...report, corroborated, authorizationGranted:false,
      limitation:"Caller-asserted expectation; RPC agreement is not validator consensus, beneficiary identity, or off-chain credit confirmation." };
    return {...evidence, receiptHash:sha256(canonical(evidence))};
  };
  const unknown = (reason: string) => finish(unresolvedSettlement(input.expectation,input.hash,reason),false);
  if (origins.length !== 2) return unknown("TWO_ENDPOINTS_REQUIRED");
  try {
    const reports = await Promise.all(origins.map(async server => {
      const result = await recoverRead("tx",[server],(endpoint,attempt)=>rpc(endpoint,"tx",{transaction:input.hash,binary:false},attempt),
        r=>r.validated===true,{budgetMs:4000,attemptMs:3500,signal});
      return evaluateSettlement(input.expectation,result,input.hash);
    }));
    if (reports.some(r=>r.status==="UNRESOLVED")) return unknown("INCOMPLETE_LEDGER_EVIDENCE");
    // Compare material observations, not optional close-time formatting across RPC versions.
    const comparable = (r: typeof reports[number]) => ({status:r.status,findings:r.findings,ledger_index:r.ledger_index,checks:r.checks,
      transaction_result:r.observed?.transaction_result,transaction_type:r.observed?.transaction_type,partial:r.observed?.partial_payment_flag});
    if (canonical(comparable(reports[0])) !== canonical(comparable(reports[1]))) return unknown("RPC_EVIDENCE_CONFLICT");
    return finish(reports[0],true);
  } catch { return unknown("LEDGER_EVIDENCE_UNAVAILABLE"); }
}
