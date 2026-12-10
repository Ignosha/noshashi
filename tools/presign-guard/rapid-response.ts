/**
 * Rapid response classification for Pre-Sign Guard.
 * Advisory only: never changes a payment or grants signing permission.
 */
import type { Finding } from "./guard.ts";

export type ResponseAction = "BLOCK" | "REAPPROVE" | "RETRY_READ" | "REVIEW" | "INFORMATION";
export type ResponsePlan = Readonly<{ action: ResponseAction; reason: string; automatic: boolean }>;

export function classifyResponse(finding: Finding): ResponsePlan {
  // Severity dominates identifiers: a critical finding must never be retried away.
  if (finding.severity === "critical") return { action: "BLOCK", reason: finding.id, automatic: false };
  if (finding.severity === "retry") return { action: "RETRY_READ", reason: finding.id, automatic: false };
  if (finding.severity === "warn") return { action: "REVIEW", reason: finding.id, automatic: false };
  return { action: "INFORMATION", reason: finding.id, automatic: false };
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
