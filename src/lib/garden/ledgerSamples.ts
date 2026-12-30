/** Same-origin current-state samples, intentionally not a ledger stream. */
export type LedgerSample = {
  index: number;
  txnCount: number;
  closedAt: number;
  sampledAt: number;
  source: "Ankr XRPL" | "XRPL Stream";
};
export type SampleState = "connecting" | "sampled" | "stale" | "unavailable" | "paused";
const MAX_AGE = 75_000;
const SAMPLE_AGE = 25_000;
export const SAMPLE_INTERVAL = 30_000;

export function parseLedgerSample(raw: unknown, now = Date.now()): LedgerSample | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || r.schema !== "noshashi-ledger-summary-v1" || r.network !== "XRPL" ||
      r.status !== "sampled" || (r.source !== "Ankr XRPL" && r.source !== "XRPL Stream")) return null;
  const index = r.ledgerIndex, txnCount = r.transactionCount, closedAt = r.closedAt, sampledAt = r.sampledAt;
  if (typeof index !== "number" || !Number.isSafeInteger(index) || index <= 0 ||
      typeof txnCount !== "number" || !Number.isSafeInteger(txnCount) || txnCount < 0 || txnCount > 12_000 ||
      typeof closedAt !== "number" || !Number.isSafeInteger(closedAt) || closedAt < 946684800000 ||
      typeof sampledAt !== "number" || !Number.isSafeInteger(sampledAt) ||
      now - sampledAt > SAMPLE_AGE || sampledAt - now > 15_000 ||
      now - closedAt > MAX_AGE || closedAt - now > 15_000 ||
      closedAt - sampledAt > 15_000) return null;
  return { index, txnCount, closedAt, sampledAt, source: r.source };
}

export function followLedgerSamples(
  onSample: (sample: LedgerSample) => void,
  onState: (state: SampleState, sample?: LedgerSample) => void,
): () => void {
  let stopped = false, timer = 0, expiryTimer = 0, inFlight: AbortController | null = null;
  let last: LedgerSample | null = null;
  let nextAllowed = 0;
  const set = (state: SampleState, sample?: LedgerSample) => { if (!stopped) onState(state, sample); };
  function clear() { window.clearTimeout(timer); timer = 0; }
  function clearExpiry() { window.clearTimeout(expiryTimer); expiryTimer = 0; }
  function armExpiry(sample: LedgerSample) {
    clearExpiry();
    expiryTimer = window.setTimeout(() => {
      if (!document.hidden && !stopped && last === sample) set("stale");
    }, Math.max(0, sample.closedAt + MAX_AGE - Date.now() + 1));
  }
  function schedule(delay: number) {
    clear();
    if (!stopped && !document.hidden) timer = window.setTimeout(poll, delay);
  }
  async function poll() {
    if (stopped || document.hidden || inFlight) return;
    const now = Date.now();
    if (now < nextAllowed) { schedule(nextAllowed - now); return; }
    nextAllowed = now + SAMPLE_INTERVAL;
    const controller = new AbortController();
    inFlight = controller;
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch("/api/ledger-summary", {
        method: "GET", credentials: "omit", mode: "same-origin", redirect: "error", signal: controller.signal,
      });
      if (!response.ok) throw new Error("Sample unavailable");
      const sample = parseLedgerSample(await response.json());
      if (stopped || document.hidden || controller.signal.aborted) return;
      if (!sample || (last && (sample.index < last.index || sample.closedAt < last.closedAt ||
        (sample.index === last.index && (sample.txnCount !== last.txnCount || sample.closedAt !== last.closedAt))))) {
        set("stale"); return;
      }
      const isNew = !last || sample.index > last.index;
      last = sample;
      armExpiry(sample);
      set("sampled", sample);
      if (isNew) onSample(sample);
      else if (Date.now() - sample.closedAt > MAX_AGE) set("stale");
    } catch {
      if (!document.hidden && !stopped) set(last ? "stale" : "unavailable");
    } finally {
      window.clearTimeout(timeout);
      if (inFlight === controller) inFlight = null;
      if (!stopped && !document.hidden) schedule(Math.max(0, nextAllowed - Date.now()));
    }
  }
  function visibility() {
    clear(); clearExpiry();
    if (document.hidden) { inFlight?.abort(); set("paused"); }
    else {
      set(last ? "stale" : "connecting");
      if (!inFlight) void poll();
    }
  }
  document.addEventListener("visibilitychange", visibility);
  set(document.hidden ? "paused" : "connecting");
  if (!document.hidden) void poll();
  return () => {
    stopped = true; clear(); clearExpiry(); inFlight?.abort();
    document.removeEventListener("visibilitychange", visibility);
  };
}
