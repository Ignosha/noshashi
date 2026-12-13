import { createHmac, timingSafeEqual } from "node:crypto";
import { canonical, sha256 } from "./guard.ts";
import { rpc } from "./ledger.ts";
import { reconcilePayment } from "./reconcile.ts";
import { reconcileStellarPayment, type stellarEndpoints } from "./stellar-reconcile.ts";
import { type MonitorEvent, type MonitorStore, type Observation, type Payment } from "./monitor-store.ts";

export function operatorEndpoint(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) throw new Error("HTTPS endpoint required");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search) {
    throw new Error("Endpoint must use HTTPS without credentials, fragments or query parameters");
  }
  return url.toString();
}

function signature(body: Buffer, secret: Buffer, timestamp: string) {
  if (secret.length !== 32) throw new Error("A 32-byte webhook secret is required");
  return createHmac("sha256", secret).update(`noshashi.protect.webhook/1\n${timestamp}\n`).update(body).digest();
}

export function signedWebhook(event: MonitorEvent, secret: Buffer, now: number) {
  const body = Buffer.from(JSON.stringify(event));
  const timestamp = String(Math.floor(now / 1000));
  return { body, headers: { "content-type": "application/json", "x-noshashi-timestamp": timestamp,
    "x-noshashi-signature": `v1=${signature(body, secret, timestamp).toString("hex")}` } };
}

/** Verify the exact bytes before parsing. The receiver must atomically deduplicate authenticated event IDs. */
export function verifyMonitorWebhook(body: Buffer, secret: Buffer, timestamp: string, header: string, now = Date.now()) {
  if (body.length > 8192 || !/^[1-9][0-9]{0,11}$/.test(timestamp) || !/^v1=[a-f0-9]{64}$/.test(header) ||
      Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false;
  return timingSafeEqual(signature(body, secret, timestamp), Buffer.from(header.slice(3), "hex"));
}

export function webhookSender(endpoint: string, secret: Buffer, clock = Date.now) {
  const url = operatorEndpoint(endpoint);
  return async (event: MonitorEvent, signal: AbortSignal) => {
    const { body, headers } = signedWebhook(event, secret, clock());
    try {
      const response = await fetch(url, { method: "POST", redirect: "manual", signal, headers, body: new Uint8Array(body) });
      void response.body?.cancel().catch(() => {});
      // A redirect is a failed attempt. The client never follows it.
      return response.ok ? "accepted" : `http_${response.status}`;
    } catch {
      return "transport_unavailable";
    }
  };
}

function unresolved(code: string): Observation {
  return { status: "UNRESOLVED", findings: [code], ledgerHash: null, observationHash: null, receiptHash: null };
}

const directRpc: typeof rpc = (server, method, params, signal) => rpc(server, method, params, signal, "error");

export function ledgerObserver(servers: string[], networkId: number) {
  return async (payment: Payment, signal: AbortSignal): Promise<Observation> => {
    if ("network" in payment || (payment.expectedSigningHash && networkId !== 0)) return unresolved("WATCH_NETWORK_MISMATCH");
    // Bound reconciliation performs its own two-source mainnet check.
    if (!payment.expectedSigningHash) try {
      const networkSignal = AbortSignal.any([signal, AbortSignal.timeout(2000)]);
      const infos = await Promise.all(servers.map(server => directRpc(server, "server_info", {}, networkSignal)));
      if (infos.some(result => result.info?.network_id !== networkId)) return unresolved("XRPL_NETWORK_UNCONFIRMED");
    } catch {
      return unresolved("XRPL_NETWORK_UNAVAILABLE");
    }
    const report = await reconcilePayment(payment, servers, signal, directRpc);
    const status = report.status === "MATCHED" || report.status === "EXCEPTION" ? report.status : "UNRESOLVED";
    const rawObserved: Record<string, unknown> = report.observed ?? {};
    const { ledger_close_time: _displayTime, ...observed } = rawObserved;
    const observationHash = report.corroborated ? sha256(canonical({ ledgerIndex: report.ledger_index, observed, checks: report.checks })) : null;
    return { status, findings: [...new Set<string>(report.findings)].sort(), ledgerHash: report.ledger_hash,
      observationHash, receiptHash: report.receiptHash };
  };
}

export function stellarObserver(config: ReturnType<typeof stellarEndpoints>, fetchImpl = fetch) {
  return async (payment: Payment, signal: AbortSignal): Promise<Observation> => {
    if (!("network" in payment) || payment.network !== config.network) return unresolved("WATCH_NETWORK_MISMATCH");
    const report = await reconcileStellarPayment(payment.intent, config, signal, fetchImpl);
    return { status: report.status, findings: report.findings, ledgerHash: report.observed?.ledgerHash ?? null,
      observationHash: report.observed ? sha256(canonical(report.observed)) : null, receiptHash: report.receiptHash };
  };
}

type Worker = {
  observe: (payment: Payment, signal: AbortSignal) => Promise<Observation>;
  deliver?: (event: MonitorEvent, signal: AbortSignal) => Promise<string>;
  clock?: () => number;
};

/** A bounded tick interleaves polling and delivery so retries cannot wait behind a full polling batch. */
export async function monitorTick(store: MonitorStore, worker: Worker, signal?: AbortSignal) {
  const clock = worker.clock ?? Date.now;
  const deadline = (ms: number) => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
  const stats = { checks: 0, changes: 0, attempted: 0 };
  for (let n = 0; n < 10 && !signal?.aborted; n++) {
    const delivery = worker.deliver && store.claimDelivery(clock());
    if (delivery && worker.deliver) {
      const result = await worker.deliver(delivery.event, deadline(5000));
      store.finishDelivery(delivery, result, clock());
      stats.attempted++;
    }
    const check = signal?.aborted ? null : store.claimCheck(clock());
    if (check) {
      const observation = await worker.observe(check.payment, deadline(10_000));
      if (!signal?.aborted) {
        if (store.finishCheck(check, observation, clock())) stats.changes++;
        stats.checks++;
      }
    }
    if (!delivery && !check) break;
  }
  return stats;
}
