import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { decryptEvidence, encryptEvidence, type EvidenceEnvelope } from "./evidence-encryption.ts";
import { canonical, sha256 } from "./guard.ts";
import type { parseReconciliation } from "./reconcile.ts";
import type { parseStellarIntent, StellarNetwork } from "./stellar-reconcile.ts";
import { assessInvestigation, InvestigationConflict, InvestigationNotFound, type CaseUpdate, type Investigation, type RecoveryCase } from "./recovery.ts";

export type StellarWatch = { network: StellarNetwork; invoiceId: string; intent: ReturnType<typeof parseStellarIntent> };
export type Payment = ReturnType<typeof parseReconciliation> | StellarWatch;
export type MonitorNetwork = number | StellarNetwork;
export type Observation = {
  status: "MATCHED" | "EXCEPTION" | "UNRESOLVED";
  findings: string[];
  ledgerHash: string | null;
  observationHash: string | null;
  receiptHash: string | null;
};
export type MonitorEvent = Observation & {
  schema: "noshashi.protect.monitor-event/1";
  id: string;
  subscriptionId: string;
  networkId: MonitorNetwork;
  observedAt: number;
  severity: "info" | "high" | "review";
};
export type Notify = "off" | "all" | "review" | "high";
export class SubscriptionConflict extends Error {}
export class InvalidSubscription extends Error {}
type Subscription = { id: string; payment: string; interval_ms: number; notify: Notify; fingerprint: string | null };
type Delivery = { id: string; payload: string; attempts: number };
type RecoveryRequest = { credentialId: string; key: string };
type RecoveryRow = { case_id: string; revision: number; payload: string };

const leaseMs = 30_000;
const maxAttempts = 5;
const schema = `
  CREATE TABLE IF NOT EXISTS binding (id INTEGER PRIMARY KEY CHECK(id = 1), proof TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY, payment TEXT NOT NULL, interval_ms INTEGER NOT NULL, expires INTEGER NOT NULL,
    notify TEXT NOT NULL CHECK(notify IN ('off', 'all', 'review', 'high')),
    paused INTEGER NOT NULL DEFAULT 0, next_check INTEGER NOT NULL,
    fingerprint TEXT, last_checked INTEGER, lease TEXT, lease_until INTEGER
  );
  CREATE INDEX IF NOT EXISTS due_subscriptions ON subscriptions (paused, next_check);
  CREATE TABLE IF NOT EXISTS watch_requests (
    scope TEXT PRIMARY KEY, request TEXT NOT NULL, subscription_id TEXT NOT NULL REFERENCES subscriptions(id)
  );
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, subscription_id TEXT NOT NULL REFERENCES subscriptions(id),
    observed_at INTEGER NOT NULL, payload TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS event_history ON events (subscription_id, observed_at DESC);
  CREATE TABLE IF NOT EXISTS deliveries (
    id TEXT PRIMARY KEY REFERENCES events(id), state TEXT NOT NULL DEFAULT 'pending',
    due INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, lease TEXT, lease_until INTEGER,
    last_result TEXT
  );
  CREATE INDEX IF NOT EXISTS due_deliveries ON deliveries (state, due);
  CREATE TABLE IF NOT EXISTS recovery_cases (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS recent_cases ON recovery_cases (updated_at DESC, id);
  CREATE TABLE IF NOT EXISTS recovery_revisions (
    case_id TEXT NOT NULL REFERENCES recovery_cases(id), revision INTEGER NOT NULL, payload TEXT NOT NULL,
    PRIMARY KEY (case_id, revision)
  );
  CREATE TABLE IF NOT EXISTS recovery_requests (
    scope TEXT PRIMARY KEY, request_hash TEXT NOT NULL, case_id TEXT NOT NULL, revision INTEGER NOT NULL,
    FOREIGN KEY (case_id, revision) REFERENCES recovery_revisions(case_id, revision)
  );
`;

/** One operator and one institution per private database. All record payloads use purpose-specific AAD. */
export class MonitorStore {
  private db: DatabaseSync;
  private key: Buffer;
  private keyId: string;
  private context: string;
  private networkId: MonitorNetwork;
  private webhookConfigured: boolean;

  constructor(path: string, settings: { tenant: string; networkId: MonitorNetwork; endpoint: string | null; key: Buffer; keyId: string }, readOnly = false) {
    this.key = settings.key;
    this.keyId = settings.keyId;
    this.networkId = settings.networkId;
    this.webhookConfigured = settings.endpoint !== null;
    this.context = `monitor/1:${sha256(canonical({ tenant: settings.tenant, networkId: settings.networkId, endpoint: settings.endpoint }))}`;
    this.db = new DatabaseSync(path, { readOnly });
    try {
      this.db.exec("PRAGMA busy_timeout = 5000");
      if (!readOnly) {
        this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;");
        this.db.exec(schema);
        this.db.prepare("INSERT OR IGNORE INTO binding VALUES (1, ?)").run(this.seal("binding", "scope", "noshashi.monitor/1"));
      }
      const row = this.db.prepare("SELECT proof FROM binding WHERE id = 1").get() as { proof: string };
      if (this.unseal("binding", "scope", row.proof) !== "noshashi.monitor/1") throw new Error("Invalid monitor binding");
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private seal(purpose: string, id: string, value: unknown) {
    return JSON.stringify(encryptEvidence(value, this.key, this.keyId, `${this.context}:${purpose}:${id}`));
  }

  private unseal(purpose: string, id: string, value: string) {
    return decryptEvidence(JSON.parse(value) as EvidenceEnvelope, this.key, this.keyId, `${this.context}:${purpose}:${id}`);
  }

  private transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  add(payment: Payment, intervalMs: number, expires: number, notify: Notify, now: number, request?: { credentialId: string; key: string }) {
    if ("network" in payment ? payment.network !== this.networkId : typeof this.networkId !== "number") {
      throw new InvalidSubscription("Watch must match the configured ledger network");
    }
    if (!Number.isSafeInteger(intervalMs) || intervalMs < 15_000 || intervalMs > 3_600_000 ||
        !Number.isSafeInteger(expires) || expires < now + intervalMs || expires > now + 30 * 86_400_000) {
      throw new InvalidSubscription("Poll interval must be 15–3600 seconds and lifetime must be between one interval and 30 days");
    }
    if (notify !== "off" && !this.webhookConfigured) throw new InvalidSubscription("Webhook opt-in requires a configured receiver");
    const scope = request && sha256(canonical(request));
    const details = { payment, intervalMs, lifetimeMs: expires - now, notify };
    return this.transaction(() => {
      if (scope) {
        const existing = this.db.prepare("SELECT request, subscription_id FROM watch_requests WHERE scope = ?").get(scope) as
          { request: string; subscription_id: string } | undefined;
        if (existing) {
          if (canonical(this.unseal("request", scope, existing.request)) !== canonical(details)) throw new SubscriptionConflict("Idempotency key already used");
          return existing.subscription_id;
        }
      }
      const id = randomUUID();
      const result = this.db.prepare(`INSERT INTO subscriptions (id, payment, interval_ms, expires, notify, next_check)
        SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM subscriptions WHERE expires > ?) < 1000`)
        .run(id, this.seal("payment", id, payment), intervalMs, expires, notify, now, now);
      if (!result.changes) throw new SubscriptionConflict("Monitoring subscription capacity reached");
      if (scope) this.db.prepare("INSERT INTO watch_requests VALUES (?, ?, ?)").run(scope, this.seal("request", scope, details), id);
      return id;
    });
  }

  setPaused(id: string, paused: boolean, now: number) {
    return this.transaction(() => {
      const current = this.db.prepare("SELECT paused FROM subscriptions WHERE id = ? AND expires > ?").get(id, now);
      if (!current) return false;
      if (current.paused !== Number(paused)) {
        this.db.prepare("UPDATE subscriptions SET paused = ?, next_check = ?, lease = NULL, lease_until = NULL WHERE id = ?")
          .run(Number(paused), now, id);
      }
      return true;
    });
  }

  has(id: string) { return !!this.db.prepare("SELECT 1 FROM subscriptions WHERE id = ?").get(id); }

  claimCheck(now: number) {
    const lease = randomUUID();
    const row = this.db.prepare(`UPDATE subscriptions SET lease = ?, lease_until = ? WHERE id = (
      SELECT id FROM subscriptions WHERE paused = 0 AND expires > ? AND next_check <= ?
      AND (lease_until IS NULL OR lease_until <= ?) ORDER BY next_check, id LIMIT 1
    ) RETURNING id, payment, interval_ms, notify, fingerprint`)
      .get(lease, now + leaseMs, now, now, now) as Subscription | undefined;
    if (!row) return null;
    return { row, lease, payment: this.unseal("payment", row.id, row.payment) as Payment };
  }

  finishCheck(claim: NonNullable<ReturnType<MonitorStore["claimCheck"]>>, observation: Observation, now: number) {
    const { row, lease } = claim;
    const { receiptHash, ...material } = observation;
    const fingerprint = sha256(canonical(material));
    return this.transaction(() => {
      const result = this.db.prepare(`UPDATE subscriptions SET next_check = ?, last_checked = ?, fingerprint = ?,
        lease = NULL, lease_until = NULL WHERE id = ? AND lease = ? AND lease_until > ? AND expires > ?`)
        .run(now + row.interval_ms, now, fingerprint, row.id, lease, now, now);
      if (!result.changes || row.fingerprint === fingerprint) return null;
      const severity = observation.status === "EXCEPTION" ? "high" : observation.status === "UNRESOLVED" ? "review" : "info";
      const event: MonitorEvent = {
        ...material, receiptHash, schema: "noshashi.protect.monitor-event/1", id: randomUUID(), subscriptionId: row.id,
        networkId: this.networkId, observedAt: now, severity,
      };
      this.db.prepare("INSERT INTO events VALUES (?, ?, ?, ?)")
        .run(event.id, row.id, now, this.seal("event", event.id, event));
      if (row.notify === "all" || row.notify === "review" && severity !== "info" || row.notify === "high" && severity === "high") {
        this.db.prepare("INSERT INTO deliveries (id, due) VALUES (?, ?)").run(event.id, now);
      }
      return event;
    });
  }

  claimDelivery(now: number) {
    const lease = randomUUID();
    const row = this.transaction(() => {
      this.db.prepare(`UPDATE deliveries SET state = 'dead', last_result = 'attempt_outcome_unknown', lease = NULL, lease_until = NULL
        WHERE state = 'pending' AND attempts >= ? AND lease_until <= ?`).run(maxAttempts, now);
      return this.db.prepare(`UPDATE deliveries SET attempts = attempts + 1, lease = ?, lease_until = ? WHERE id = (
        SELECT d.id FROM deliveries d JOIN events e ON e.id = d.id JOIN subscriptions s ON s.id = e.subscription_id
        WHERE d.state = 'pending' AND s.paused = 0 AND d.due <= ? AND (d.lease_until IS NULL OR d.lease_until <= ?)
        ORDER BY d.due, d.id LIMIT 1
      ) RETURNING id, attempts, (SELECT payload FROM events WHERE events.id = deliveries.id) AS payload`)
        .get(lease, now + leaseMs, now, now) as Delivery | undefined;
    });
    if (!row) return null;
    return { row, lease, event: this.unseal("event", row.id, row.payload) as MonitorEvent };
  }

  finishDelivery(claim: NonNullable<ReturnType<MonitorStore["claimDelivery"]>>, result: string, now: number) {
    const { row, lease } = claim;
    const state = result === "accepted" ? "delivered" : row.attempts >= maxAttempts ? "dead" : "pending";
    const due = now + 15_000 * 2 ** (row.attempts - 1);
    this.db.prepare(`UPDATE deliveries SET state = ?, due = ?, last_result = ?, lease = NULL, lease_until = NULL
      WHERE id = ? AND lease = ? AND lease_until > ?`).run(state, due, result, row.id, lease, now);
  }

  list(now: number) {
    return this.db.prepare(`SELECT id, interval_ms, expires, last_checked, next_check, notify,
      CASE WHEN expires <= ? THEN 'expired' WHEN paused = 1 THEN 'paused' ELSE 'active' END AS state
      FROM subscriptions ORDER BY expires DESC, id LIMIT 1000`).all(now);
  }

  history(id: string) {
    return this.db.prepare(`SELECT e.id, e.payload, d.state, d.attempts, d.last_result FROM events e
      LEFT JOIN deliveries d ON d.id = e.id WHERE e.subscription_id = ? ORDER BY e.observed_at DESC, e.rowid DESC LIMIT 100`)
      .all(id).map(row => ({ event: this.unseal("event", String(row.id), String(row.payload)) as MonitorEvent,
        delivery: row.state ? { state: row.state, attempts: row.attempts, lastResult: row.last_result } : null }));
  }

  operations(now: number) {
    const watches = this.db.prepare(`SELECT COUNT(*) AS active,
      COUNT(*) FILTER (WHERE next_check + interval_ms <= ?) AS overdue,
      MAX(last_checked) AS latestCheck FROM subscriptions WHERE paused=0 AND expires>?`).get(now, now);
    const notifications = this.db.prepare(`SELECT COUNT(*) FILTER (WHERE state='pending') AS pending,
      COUNT(*) FILTER (WHERE state='dead') AS dead,
      MIN(due) FILTER (WHERE state='pending') AS earliestDue FROM deliveries`).get();
    return { observedAt: now, watches, notifications };
  }

  snapshot(destination: string) {
    this.db.prepare("VACUUM INTO ?").run(destination);
  }

  verifySnapshot() {
    const integrity = this.db.prepare("PRAGMA integrity_check").all();
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok" || this.db.prepare("PRAGMA foreign_key_check").get()) {
      throw new Error("Snapshot integrity check failed");
    }
    let watches = 0, events = 0, revisions = 0;
    for (const row of this.db.prepare("SELECT id,payment FROM subscriptions").iterate()) {
      this.unseal("payment", String(row.id), String(row.payment));
      watches++;
    }
    for (const row of this.db.prepare("SELECT scope,request FROM watch_requests").iterate()) {
      this.unseal("request", String(row.scope), String(row.request));
    }
    for (const row of this.db.prepare("SELECT id,subscription_id,observed_at,payload FROM events").iterate()) {
      const event = this.unseal("event", String(row.id), String(row.payload)) as MonitorEvent;
      if (event.id !== row.id || event.subscriptionId !== row.subscription_id || event.observedAt !== row.observed_at ||
          event.networkId !== this.networkId) throw new Error("Snapshot event binding mismatch");
      events++;
    }
    for (const row of this.db.prepare("SELECT case_id,revision,payload FROM recovery_revisions").iterate()) {
      const entry = this.recoverySnapshot(row as RecoveryRow);
      if (entry.id !== row.case_id || entry.revision !== row.revision) throw new Error("Snapshot case binding mismatch");
      revisions++;
    }
    if (this.db.prepare(`SELECT 1 FROM recovery_cases c LEFT JOIN recovery_revisions r ON c.id=r.case_id
      GROUP BY c.id HAVING COUNT(r.revision)<>c.revision OR MAX(r.revision)<>c.revision OR MIN(r.revision)<>1`).get()) {
      throw new Error("Incomplete recovery history");
    }
    return { watches, events, revisions, deliveries: this.queueStatus() };
  }

  queueStatus() {
    return this.db.prepare("SELECT state, COUNT(*) AS count FROM deliveries GROUP BY state").all();
  }

  deadLetters() {
    return this.db.prepare(`SELECT d.id AS event_id, e.subscription_id, d.attempts, d.last_result FROM deliveries d
      JOIN events e ON e.id = d.id WHERE d.state = 'dead' ORDER BY e.observed_at DESC LIMIT 100`).all();
  }

  private assessRecovery(investigation: Investigation, now: number) {
    const get = this.db.prepare(`SELECT s.payment, s.interval_ms, s.last_checked, s.expires, s.paused,
      e.id AS event_id, e.payload FROM subscriptions s LEFT JOIN events e ON e.id =
      (SELECT id FROM events WHERE subscription_id = s.id ORDER BY observed_at DESC, rowid DESC LIMIT 1) WHERE s.id = ?`);
    const watches = investigation.watchIds.map(id => {
      const row = get.get(id);
      if (!row) throw new InvestigationNotFound("Linked watch unavailable");
      return { id, payment: this.unseal("payment", id, String(row.payment)) as Payment,
        intervalMs: Number(row.interval_ms), lastCheckedAt: row.last_checked === null ? null : Number(row.last_checked),
        active: row.paused === 0 && Number(row.expires) > now,
        event: row.event_id === null ? null : this.unseal("event", String(row.event_id), String(row.payload)) as MonitorEvent };
    });
    return assessInvestigation(investigation, watches, this.networkId, now);
  }

  private recoverySnapshot(row: RecoveryRow): RecoveryCase {
    return this.unseal("recovery", `${row.case_id}:${row.revision}`, row.payload) as RecoveryCase;
  }

  recovery(id: string) {
    const row = this.db.prepare(`SELECT r.case_id, r.revision, r.payload FROM recovery_cases c JOIN recovery_revisions r
      ON c.id = r.case_id AND c.revision = r.revision WHERE c.id = ?`).get(id);
    return row ? this.recoverySnapshot(row as RecoveryRow) : null;
  }

  recoveries() {
    const rows = this.db.prepare(`SELECT r.case_id, r.revision, r.payload FROM recovery_cases c JOIN recovery_revisions r
      ON c.id = r.case_id AND c.revision = r.revision ORDER BY c.updated_at DESC, c.id LIMIT 100`).all();
    return rows.map(row => {
      const { id, revision, investigation, state, disposition, update, assessment } = this.recoverySnapshot(row as RecoveryRow);
      return { id, revision, kind: investigation.kind, state, disposition, updatedAt: update.at, outcome: assessment.outcome };
    });
  }

  recoveryHistory(id: string) {
    const rows = this.db.prepare(`SELECT case_id, revision, payload FROM recovery_revisions WHERE case_id = ? ORDER BY revision DESC LIMIT 100`).all(id);
    return rows.map(row => this.recoverySnapshot(row as RecoveryRow));
  }

  private recordRecovery(request: RecoveryRequest, operation: unknown, apply: () => RecoveryCase) {
    const scope = sha256(canonical(request));
    const requestHash = sha256(canonical(operation));
    return this.transaction(() => {
      const prior = this.db.prepare(`SELECT q.request_hash, r.case_id, r.revision, r.payload FROM recovery_requests q
        JOIN recovery_revisions r ON q.case_id = r.case_id AND q.revision = r.revision WHERE q.scope = ?`).get(scope);
      if (prior) {
        if (prior.request_hash !== requestHash) throw new InvestigationConflict("Idempotency key already used");
        return this.recoverySnapshot(prior as RecoveryRow);
      }
      const snapshot = apply();
      const { id, revision, update } = snapshot;
      this.db.prepare(`INSERT INTO recovery_cases VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET
        revision = excluded.revision, updated_at = excluded.updated_at`).run(id, revision, update.at);
      this.db.prepare("INSERT INTO recovery_revisions VALUES (?, ?, ?)").run(id, revision, this.seal("recovery", `${id}:${revision}`, snapshot));
      this.db.prepare("INSERT INTO recovery_requests VALUES (?, ?, ?, ?)").run(scope, requestHash, id, revision);
      return snapshot;
    });
  }

  openRecovery(investigation: Investigation, now: number, request: RecoveryRequest) {
    return this.recordRecovery(request, { action: "open", investigation }, () => ({
      schema: "noshashi.protect.recovery-case/1", id: randomUUID(), revision: 1, investigation, state: "OPEN", disposition: null,
      update: { action: "open", credentialId: request.credentialId, at: now },
      assessment: this.assessRecovery(investigation, now), authorizationGranted: false,
    }));
  }

  updateRecovery(id: string, input: CaseUpdate, now: number, request: RecoveryRequest) {
    return this.recordRecovery(request, { id, input }, () => {
      const prior = this.recovery(id);
      if (!prior) throw new InvestigationNotFound("Recovery case unavailable");
      if (prior.state === "CLOSED" || prior.revision !== input.revision) throw new InvestigationConflict("Case closed or revision changed");
      if (input.action === "review" && prior.state !== "OPEN" || input.action === "close" && prior.state !== "UNDER_REVIEW") {
        throw new InvestigationConflict("Case action conflicts with its current state");
      }
      return { ...prior, revision: prior.revision + 1,
        state: input.action === "close" ? "CLOSED" : input.action === "review" ? "UNDER_REVIEW" : prior.state,
        disposition: input.action === "close" ? input.disposition : null,
        update: { action: input.action, credentialId: request.credentialId, at: now },
        assessment: this.assessRecovery(prior.investigation, now),
      };
    });
  }

  close() { this.db.close(); }
}
