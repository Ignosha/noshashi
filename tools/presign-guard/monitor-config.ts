import { timingSafeEqual } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";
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

function absolutePath(value: unknown) {
  if (typeof value !== "string" || !isAbsolute(value)) throw new Error("Local file paths must be absolute");
  return value;
}

export function readConfig(path: string): unknown {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o022) || (stat.uid !== 0 && stat.uid !== process.getuid?.()) || stat.size > 16_384) {
      throw new Error("Use a regular config file writable only by root or the service user");
    }
    return JSON.parse(readFileSync(fd, "utf8"));
  } finally { closeSync(fd); }
}

function secret(path: unknown) {
  const fd = openSync(absolutePath(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) || stat.size > 66) throw new Error("Key files require private permissions and 64 hex characters");
    const value = readFileSync(fd, "utf8").trim();
    if (!/^[a-fA-F0-9]{64}$/.test(value)) throw new Error("Key files require 64 hex characters");
    return Buffer.from(value, "hex");
  } finally { closeSync(fd); }
}

export function privateDatabase(path: unknown, readOnly: boolean) {
  const filename = absolutePath(path);
  const directory = lstatSync(dirname(filename));
  if (!directory.isDirectory() || directory.mode & 0o077 || directory.uid !== process.getuid?.()) {
    throw new Error("Monitor database parent must be a private directory owned by the service user");
  }
  const fd = openSync(filename, (readOnly ? constants.O_RDONLY : constants.O_CREAT | constants.O_RDWR) | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.mode & 0o077 || stat.uid !== process.getuid?.()) throw new Error("Monitor database must be a private regular file owned by the service user");
  } finally { closeSync(fd); }
  return filename;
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
    if (new URL(urls[0]).hostname === new URL(urls[1]).hostname) throw new Error("Configure two distinct XRPL hostnames");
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
  const fields = typeof network === "number" ? ["transaction_hash", "expectation"] : ["stellar", "invoice_id"];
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
