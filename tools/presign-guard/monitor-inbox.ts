import { DatabaseSync } from "node:sqlite";
import { decryptEvidence, encryptEvidence } from "./evidence-encryption.ts";
import { canonical, sha256 } from "./guard.ts";
import { privateDatabase } from "./monitor-config.ts";
import type { MonitorEvent, MonitorNetwork } from "./monitor-store.ts";
import { verifyMonitorWebhook } from "./monitor.ts";
import { uuidPattern } from "./recovery.ts";

const uuid = new RegExp("^" + uuidPattern + "$");
const severity = { MATCHED: "info", EXCEPTION: "high", UNRESOLVED: "review" } as const;

function validEvent(event: MonitorEvent, network: MonitorNetwork) {
  return event?.schema === "noshashi.protect.monitor-event/1" && event.networkId === network &&
    typeof event.id === "string" && uuid.test(event.id) &&
    typeof event.subscriptionId === "string" && uuid.test(event.subscriptionId) &&
    Number.isSafeInteger(event.observedAt) && event.observedAt > 0 &&
    typeof event.status === "string" && Object.hasOwn(severity, event.status) && severity[event.status] === event.severity &&
    Array.isArray(event.findings) && event.findings.every(code => typeof code === "string" && code.length <= 128) &&
    [event.ledgerHash, event.observationHash, event.receiptHash].every(value =>
      value === null || (typeof value === "string" && /^[a-f0-9]{64}$/i.test(value)));
}

// Receiver-side durable handoff. One private store and independent HMAC key per sender.
export function monitorInbox(path: string, settings: {
  sender: string; networkId: MonitorNetwork; webhookKey: Buffer; evidenceKey: Buffer; keyId: string;
}) {
  const { sender, networkId, webhookKey, evidenceKey, keyId } = settings;
  const validNetwork = networkId === "stellar-testnet" || networkId === "stellar-pubnet" ||
    (typeof networkId === "number" && Number.isSafeInteger(networkId) && networkId >= 0 && networkId <= 0xffffffff);
  if (!validNetwork || typeof sender !== "string" || !/^[a-zA-Z0-9._-]{1,80}$/.test(sender) ||
      typeof keyId !== "string" || webhookKey.length !== 32 || evidenceKey.length !== 32 ||
      webhookKey.equals(evidenceKey)) throw new Error("A sender and separate receiver keys are required");
  const context = "inbox/1:" + sha256(canonical({ sender, networkId }));
  const seal = (id: string, value: unknown) => JSON.stringify(encryptEvidence(value, evidenceKey, keyId, context + ":" + id));
  const open = (id: string, value: string) => decryptEvidence(JSON.parse(value), evidenceKey, keyId, context + ":" + id);
  const db = new DatabaseSync(privateDatabase(path, false));
  try {
    db.exec(`PRAGMA busy_timeout=1000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS inbox_binding (id INTEGER PRIMARY KEY CHECK(id=1), proof TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, received INTEGER NOT NULL, payload TEXT NOT NULL);`);
    db.prepare("INSERT OR IGNORE INTO inbox_binding VALUES(1,?)").run(seal("binding", "monitor-inbox"));
    const binding = db.prepare("SELECT proof FROM inbox_binding WHERE id=1").get();
    if (open("binding", String(binding?.proof)) !== "monitor-inbox") throw new Error("Invalid receiver binding");
  } catch (error) {
    db.close();
    throw error;
  }
  function read(id: string) {
    const row = db.prepare("SELECT payload FROM inbox WHERE id=?").get(id);
    if (!row) return null;
    const event = open(id, String(row.payload)) as MonitorEvent;
    if (event.id !== id || !validEvent(event, networkId)) throw new Error("Invalid receiver record");
    return event;
  }
  return {
    read,
    accept(body: Buffer, timestamp: string, signature: string, now = Date.now()) {
      if (typeof timestamp !== "string" || typeof signature !== "string" ||
          !verifyMonitorWebhook(body, webhookKey, timestamp, signature, now)) return 401;
      let event: MonitorEvent;
      try { event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)); }
      catch { return 400; }
      if (!validEvent(event, networkId)) return 400;
      const inserted = db.prepare("INSERT INTO inbox VALUES(?,?,?) ON CONFLICT(id) DO NOTHING")
        .run(event.id, now, seal(event.id, event));
      if (inserted.changes) return 201;
      return canonical(read(event.id)) === canonical(event) ? 200 : 409;
    },
    close() { db.close(); },
  };
}
