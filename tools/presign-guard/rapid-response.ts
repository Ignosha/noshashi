/**
 * Rapid response classification for Pre-Sign Guard.
 * Advisory only: never changes a payment or grants signing permission.
 */
import type { Finding } from "./guard.ts";

export type ResponseAction = "BLOCK" | "REAPPROVE" | "RETRY_READ" | "REVIEW" | "INFORMATION";
export type ResponsePlan = Readonly<{ action: ResponseAction; reason: string; automatic: boolean; nextStep: string; requiresFreshApproval: boolean }>;

const STEPS: Readonly<Record<string, string>> = Object.freeze({
  hash_mismatch: "Discard the signing request and independently rebuild the approved intent.",
  destination_mismatch: "Verify the beneficiary through a trusted channel; rebuild the intent.",
  tag_mismatch: "Obtain the recipient's authenticated destination tag; rebuild the intent.",
  will_fail_tag: "Obtain the recipient's authenticated destination tag; rebuild the intent.",
  amount_mismatch: "Compare with the approved invoice or payment instruction; rebuild the intent.",
  counterfeit_issuer: "Verify the exact issuer against the approved asset registry; do not substitute automatically.",
  issuer_frozen: "Escalate to the issuer or authorized asset operations team; do not bypass the freeze.",
  sanctions_unread: "Restore the approved sanctions evidence source before reassessment.",
  registry_unread: "Restore the approved threat evidence source before reassessment.",
  ledger_unread: "Re-establish fresh corroborated ledger observations before reassessment.",
  simulation_disagrees: "Investigate node divergence; repeat independent simulation before reassessment.",
  simulation_unavailable: "Restore independent simulation availability before reassessment.",
  fee_below_open_ledger: "If changing the fee, create a new intent and obtain approval before signing.",
  already_signed: "Do not resubmit blindly; investigate the existing transaction status.",
});
const CHANGES = new Set(["hash_mismatch", "destination_mismatch", "tag_mismatch", "will_fail_tag", "amount_mismatch", "counterfeit_issuer", "fee_below_open_ledger"]);
export function classifyResponse(finding: Finding): ResponsePlan {
  const action: ResponseAction = finding.severity === "critical" ? "BLOCK" :
    finding.severity === "retry" ? "RETRY_READ" : finding.severity === "warn" ? "REVIEW" : "INFORMATION";
  const fallback = action === "BLOCK" ? "Stop signing and escalate to the authorized policy owner." :
    action === "RETRY_READ" ? "Restore required evidence and reassess; do not sign while unknown." :
    action === "REVIEW" ? "Route to an authorized reviewer before proceeding under policy." :
    "Record the observation and follow the existing signing policy.";
  return { action, reason: finding.id, automatic: false,
    nextStep: Object.hasOwn(STEPS, finding.id) ? STEPS[finding.id] : fallback,
    requiresFreshApproval: CHANGES.has(finding.id) };
}

/** Explicitly read-only failover; callers must validate ledger provenance/freshness.
 * No submission or signing method is accepted. Each attempt has its own deadline.
 */
const READ_METHODS = new Set(["ledger", "server_info", "account_info", "account_lines", "book_offers", "tx", "account_tx", "fee"]);
export async function recoverRead<T>(
  method: string,
  servers: readonly string[],
  read: (server: string, signal: AbortSignal) => Promise<T>,
  validate: (result: T) => boolean,
  options: { budgetMs: number; attemptMs: number; signal?: AbortSignal },
): Promise<T> {
  if (!READ_METHODS.has(method)) throw new Error("Unsupported recovery method");
  if (!Number.isFinite(options.budgetMs) || !Number.isFinite(options.attemptMs) || options.budgetMs <= 0 || options.attemptMs <= 0) throw new Error("Invalid deadline");
  const deadline = performance.now() + options.budgetMs;
  for (const server of new Set(servers)) {
    if (options.signal?.aborted) throw new Error("Recovery cancelled");
    const remaining = deadline - performance.now();
    if (remaining < 1) break;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    options.signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, Math.min(remaining, options.attemptMs));
    let onAbort: (() => void) | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        onAbort = () => reject(new Error("Read deadline exceeded"));
        controller.signal.addEventListener("abort", onAbort, { once: true });
        if (controller.signal.aborted) onAbort();
      });
      const result = await Promise.race([timeout, Promise.resolve().then(() => read(server, controller.signal))]);
      if (!controller.signal.aborted && !options.signal?.aborted && performance.now() < deadline && validate(result)) return result;
    } catch {
      // Failed or unvalidated read: try another configured endpoint.
    } finally {
      clearTimeout(timer);
      if (onAbort) controller.signal.removeEventListener("abort", onAbort);
      options.signal?.removeEventListener("abort", cancel);
      controller.abort();
    }
  }
  throw new Error("No validated read within recovery budget; HOLD");
}
