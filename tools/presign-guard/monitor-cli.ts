import { timingSafeEqual } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";
import { setTimeout } from "node:timers/promises";
import { parseReconciliation } from "./reconcile.ts";
import { MonitorStore, type Notify } from "./monitor-store.ts";
import { ledgerObserver, monitorTick, operatorEndpoint, webhookSender } from "./monitor.ts";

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

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

function readConfig(path: string): unknown {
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

function privateDatabase(path: unknown) {
  const filename = absolutePath(path);
  const directory = lstatSync(dirname(filename));
  if (!directory.isDirectory() || directory.mode & 0o077 || directory.uid !== process.getuid?.()) {
    throw new Error("Monitor database parent must be a private directory owned by the service user");
  }
  const fd = openSync(filename, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.mode & 0o077 || stat.uid !== process.getuid?.()) throw new Error("Monitor database must be a private regular file owned by the service user");
  } finally { closeSync(fd); }
  return filename;
}

function configure(path: string) {
  const config = object(readConfig(path), ["tenant", "database", "networkId", "xrpl", "evidenceKeyFile", "evidenceKeyId", "webhook"]);
  const { tenant, networkId, evidenceKeyId } = config;
  if (typeof tenant !== "string" || !/^[A-Za-z0-9._-]{1,80}$/.test(tenant) ||
      typeof evidenceKeyId !== "string" || !/^[A-Za-z0-9._-]{1,80}$/.test(evidenceKeyId) ||
      typeof networkId !== "number" || !Number.isInteger(networkId) || networkId < 0 || networkId > 0xffffffff) {
    throw new Error("Valid monitor tenant, evidence key ID and numeric XRPL network ID required");
  }
  if (!Array.isArray(config.xrpl) || config.xrpl.length !== 2) throw new Error("Configure two XRPL HTTPS endpoints");
  const xrpl = config.xrpl.map(operatorEndpoint);
  if (new URL(xrpl[0]).hostname === new URL(xrpl[1]).hostname) throw new Error("Configure two distinct XRPL hostnames");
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
  const store = new MonitorStore(privateDatabase(config.database), { tenant, networkId, endpoint, key, keyId: evidenceKeyId });
  return { store, worker: { observe: ledgerObserver(xrpl, networkId), deliver } };
}

async function main([config, command, argument, ...extra]: string[]) {
  const commands = ["add", "pause", "resume", "list", "history", "queue", "dead-letters", "tick", "run"];
  const needsArgument = ["add", "pause", "resume", "history"].includes(command);
  if (!config || !commands.includes(command) || needsArgument !== Boolean(argument) || extra.length) {
    throw new Error("Usage: node tools/presign-guard/monitor-cli.ts CONFIG {add JSON|pause ID|resume ID|list|history ID|queue|dead-letters|tick|run}");
  }
  const { store, worker } = configure(config);
  const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
  const now = Date.now();
  try {
    switch (command) {
      case "add": {
        const input = object(readJson(argument), ["transaction_hash", "expectation", "interval_seconds", "lifetime_seconds", "notify"]);
        const { interval_seconds: interval = 60, lifetime_seconds: lifetime = 604_800, notify = "off" } = input;
        if (typeof interval !== "number" || typeof lifetime !== "number" || !Number.isSafeInteger(interval) ||
            !Number.isSafeInteger(lifetime) || typeof notify !== "string" || !["off", "all", "review", "high"].includes(notify)) {
          throw new Error("Invalid subscription settings");
        }
        print({ id: store.add(parseReconciliation(input), interval * 1000, now + lifetime * 1000, notify as Notify, now) });
        break;
      }
      case "pause":
      case "resume": store.setPaused(argument, command === "pause", now); break;
      case "list": print(store.list(now)); break;
      case "history": print(store.history(argument)); break;
      case "queue": print(store.queueStatus()); break;
      case "dead-letters": print(store.deadLetters()); break;
      case "tick": print(await monitorTick(store, worker)); break;
      case "run": {
        const shutdown = new AbortController();
        const stop = () => shutdown.abort();
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
        try {
          while (!shutdown.signal.aborted) {
            const stats = await monitorTick(store, worker, shutdown.signal);
            if (stats.changes || stats.attempted) print(stats);
            await setTimeout(1000, undefined, { signal: shutdown.signal });
          }
        } catch (error) {
          if (!(error instanceof Error && error.name === "AbortError" && shutdown.signal.aborted)) throw error;
        } finally {
          process.off("SIGINT", stop);
          process.off("SIGTERM", stop);
        }
        break;
      }
    }
  } finally { store.close(); }
}

main(process.argv.slice(2)).catch(error => {
  const message = error instanceof SyntaxError ? "Invalid monitor JSON" : error instanceof Error ? error.message : "Monitor failed";
  console.error(message);
  process.exitCode = 1;
});
