import { timingSafeEqual } from "node:crypto";
import { privateDatabase, readConfig, secret } from "./secure-files.ts";
export { privateDatabase, readConfig } from "./secure-files.ts";
import { ledgerHostname } from "./ledger.ts";
import { parseReconciliation } from "./reconcile.ts";
import { MonitorStore, type MonitorNetwork, type Notify } from "./monitor-store.ts";
import { ledgerObserver, operatorEndpoint, stellarObserver, webhookSender } from "./monitor.ts";
import { parseStellarIntent, stellarEndpoints, type StellarConfig } from "./stellar-reconcile.ts";

function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) {
    throw new Error(`Expected an object containing only ${keys.join(", ")}`);
  }
  return value as Record<string, unknown>;
}

export function configureMonitor(path: string, expectedInstitution?: string, snapshot?: string) {
  const config = object(readConfig(path), ["tenant", "database", "networkId", "xrpl", "stellarSettlement", "evidenceKeyFile", "evidenceKeyId", "webhook"]);
  const { tenant, evidenceKeyId } = config;
  if (expectedInstitution !== undefined && expectedInstitution !== tenant) throw new Error("Monitor and API institution must match");
  if (typeof tenant !== "string" || !/^[A-Za-z0-9._-]{1,80}$/.test(tenant) ||
      typeof evidenceKeyId !== "string" || !/^[A-Za-z0-9._-]{1,80}$/.test(evidenceKeyId)) {
    throw new Error("Valid monitor tenant and evidence key ID required");
  }
  const stellar = config.stellarSettlement === undefined ? null : stellarEndpoints(config.stellarSettlement as StellarConfig);
  const xrpl = () => {
    const { networkId } = config;
    if (typeof networkId !== "number" || !Number.isInteger(networkId) || networkId < 0 || networkId > 0xffffffff) throw new Error("Numeric XRPL network ID required");
    if (!Array.isArray(config.xrpl) || config.xrpl.length !== 2) throw new Error("Configure two XRPL HTTPS endpoints");
    const urls = config.xrpl.map(operatorEndpoint);
    if (ledgerHostname(urls[0]) === ledgerHostname(urls[1])) throw new Error("Configure two distinct XRPL hostnames");
    return { networkId, observe: ledgerObserver(urls, networkId) };
  };
  if (stellar && (config.networkId !== undefined || config.xrpl !== undefined)) throw new Error("Use one ledger network per monitoring database");
  const { networkId, observe } = stellar ? { networkId: stellar.network, observe: stellarObserver(stellar) } : xrpl();
  const key = secret(config.evidenceKeyFile);
  let endpoint = null;
  let deliver;
  if (config.webhook !== undefined) {
    const webhook = object(config.webhook, ["endpoint", "secretFile"]);
    endpoint = operatorEndpoint(webhook.endpoint);
    const webhookKey = secret(webhook.secretFile);
    if (timingSafeEqual(key, webhookKey)) throw new Error("Use separate storage and webhook keys");
    deliver = webhookSender(endpoint, webhookKey);
  }
  const store = new MonitorStore(privateDatabase(snapshot ?? config.database, snapshot !== undefined),
    { tenant, networkId, endpoint, key, keyId: evidenceKeyId }, snapshot !== undefined);
  return { store, tenant, networkId, worker: { observe, deliver } };
}

export function parseWatch(value: unknown, network: MonitorNetwork = 0) {
  const fields = typeof network === "number" ? ["transaction_hash", "expectation", ...(network === 0 ? ["expected_signing_hash"] : [])] : ["stellar", "invoice_id"];
  const input = object(value, [...fields, "interval_seconds", "lifetime_seconds", "notify"]);
  const { interval_seconds: interval = 60, lifetime_seconds: lifetime = 604_800, notify = "off" } = input;
  if (typeof interval !== "number" || typeof lifetime !== "number" || !Number.isSafeInteger(interval) ||
      !Number.isSafeInteger(lifetime) || typeof notify !== "string" || !["off", "all", "review", "high"].includes(notify)) {
    throw new Error("Invalid subscription settings");
  }
  const payment = typeof network === "number" ? parseReconciliation(input) : (() => {
    const { invoice_id } = input;
    if (typeof invoice_id !== "string" || !invoice_id.trim() || invoice_id.length > 80 || /[\x00-\x1f]/.test(invoice_id)) throw new Error("Invalid invoice reference");
    const intent = object(input.stellar, ["operationId", "transactionHash", "destination", "source", "asset", "amount", "memoId"]);
    return { network, invoiceId: invoice_id.trim(), intent: parseStellarIntent(intent, network) };
  })();
  return { payment, intervalMs: interval * 1000, lifetimeMs: lifetime * 1000, notify: notify as Notify };
}
