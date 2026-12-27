import { randomBytes, randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { accessDigest, type ApiAccess, type Scope } from "./api-access.ts";

export type EvaluationAccess = { institution: string; database: string };
const scopes = new Set<Scope>(["diagnose", "assess"]);

function privateParent(path: string) {
  if (!isAbsolute(path)) throw new Error("Absolute evaluation path required");
  const parent = lstatSync(dirname(path));
  if (!parent.isDirectory() || parent.uid !== process.getuid?.() || parent.mode & 0o077) {
    throw new Error("Use a private directory owned by the operator");
  }
}

// Each operation reopens the configured file. A removed or replaced registry
// cannot leave a running process authorizing from a stale connection.
function registry<T>(config: EvaluationAccess, operation: (db: DatabaseSync) => T, initialize = false): T {
  const { database, institution } = config;
  if (typeof institution !== "string" || !/^[A-Za-z0-9._-]{1,80}$/.test(institution)) throw new Error("Invalid institution");
  privateParent(database);
  const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite") | undefined;
  if (!sqlite) throw new Error("Use Node 24 for evaluation access");
  const flags = constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK;
  const fd = openSync(database, initialize ? flags | constants.O_CREAT | constants.O_EXCL : flags, 0o600);
  try {
    const file = fstatSync(fd);
    if (!file.isFile() || file.uid !== process.getuid?.() || file.mode & 0o077 || file.nlink !== 1) {
      throw new Error("Private evaluation registry required");
    }
  } finally { closeSync(fd); }
  const db = new sqlite.DatabaseSync(database);
  try {
    db.exec("PRAGMA busy_timeout=250; PRAGMA synchronous=FULL; BEGIN IMMEDIATE");
    if (initialize) {
      db.exec(`
        CREATE TABLE binding (id INTEGER PRIMARY KEY CHECK (id=1), institution TEXT NOT NULL) STRICT;
        CREATE TABLE credentials (
          id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('diagnose','assess')),
          issued INTEGER NOT NULL, expires INTEGER NOT NULL, revoked INTEGER,
          rpm INTEGER NOT NULL CHECK(rpm BETWEEN 1 AND 60), budget INTEGER NOT NULL CHECK(budget BETWEEN 1 AND 10000),
          window_start INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
          replaced_by TEXT REFERENCES credentials(id)
        ) STRICT;
      `);
      db.prepare("INSERT INTO binding VALUES(1, ?)").run(institution);
    }
    if (!db.prepare("SELECT 1 FROM binding WHERE id=1 AND institution=?").get(institution)) {
      throw new Error("Evaluation institution mismatch");
    }
    const result = operation(db);
    db.exec("COMMIT");
    return result;
  } finally { db.close(); } // Closing rolls back any uncommitted change.
}

export function initializeEvaluation(config: EvaluationAccess) {
  registry(config, () => {}, true);
}

export function listEvaluations(config: EvaluationAccess) {
  return registry(config, db => db.prepare(`SELECT id,scope,issued,expires,revoked,rpm,budget,total,replaced_by
    FROM credentials ORDER BY issued DESC, id`).all());
}

export function revokeEvaluation(config: EvaluationAccess, id: string) {
  return registry(config, db => {
    const result = db.prepare("UPDATE credentials SET revoked=COALESCE(revoked,?) WHERE id=?").run(Date.now(), id);
    if (!result.changes) throw new Error("Unknown evaluation credential");
  });
}

type Limits = { scope: Scope; hours: number; rpm: number; budget: number };
export function issueEvaluation(config: EvaluationAccess, output: string, options: Limits | { replace: string }) {
  privateParent(output);
  const token = "nshp_" + randomBytes(32).toString("base64url");
  const digest = accessDigest(config.institution, token);
  const id = randomUUID();
  let created = false;
  try {
    return registry(config, db => {
      const now = Date.now();
      if ("replace" in options) {
        // Rotation preserves the original deadline, total budget and current rate window.
        const inserted = db.prepare(`INSERT INTO credentials(id,digest,scope,issued,expires,rpm,budget,window_start,used,total)
          SELECT ?,?,scope,?,expires,rpm,budget,window_start,used,total FROM credentials
          WHERE id=? AND revoked IS NULL AND issued<=? AND expires>?`).run(id, digest, now, options.replace, now, now);
        if (!inserted.changes) throw new Error("Active credential required for rotation");
        db.prepare("UPDATE credentials SET revoked=?, replaced_by=? WHERE id=?").run(now, id, options.replace);
      } else {
        const { scope, hours, rpm, budget } = options;
        if (!scopes.has(scope) || ![hours, rpm, budget].every(Number.isSafeInteger) ||
            hours < 1 || hours > 168 || rpm < 1 || rpm > 60 || budget < 1 || budget > 10000) {
          throw new Error("Invalid evaluation scope, lifetime or quota");
        }
        db.prepare("INSERT INTO credentials(id,digest,scope,issued,expires,rpm,budget) VALUES(?,?,?,?,?,?,?)")
          .run(id, digest, scope, now, now + hours * 3600000, rpm, budget);
      }
      const fd = openSync(output, "wx", 0o600);
      created = true;
      try {
        writeFileSync(fd, token);
        fsyncSync(fd);
      } finally { closeSync(fd); }
      return { id };
    });
  } catch (error) {
    if (created) unlinkSync(output);
    throw error;
  }
}

export function evaluationAccess(config: EvaluationAccess): ApiAccess {
  registry(config, db => db.prepare("SELECT id FROM credentials LIMIT 1").get());
  return {
    institution: config.institution, capabilities: new Set(scopes),
    authorize(header, scope, now = Date.now()) {
      if (!header || !/^Bearer nshp_[A-Za-z0-9_-]{43}$/.test(header)) return { status: 401 };
      const digest = accessDigest(config.institution, header.slice(7));
      return registry(config, db => {
        const row = db.prepare(`SELECT id,scope,rpm,budget,window_start,used,total FROM credentials
          WHERE digest=? AND revoked IS NULL AND issued<=? AND expires>?`).get(digest, now, now);
        if (!row) return { status: 401 as const };
        if (!scopes.has(scope) || scope !== row.scope) return { status: 403 as const };
        if (Number(row.total) >= Number(row.budget)) return { status: 403 as const };
        const reset = Number(row.window_start) + 60000;
        const used = now >= reset ? 0 : Number(row.used);
        if (used >= Number(row.rpm)) return { status: 429 as const, retryAfter: Math.ceil((reset - now) / 1000) };
        db.prepare("UPDATE credentials SET window_start=?,used=?,total=total+1 WHERE id=?")
          .run(now >= reset ? now : row.window_start, used + 1, row.id);
        return { status: 200 as const, id: String(row.id), institution: config.institution };
      });
    },
  };
}
