/**
 * NOSHASHI Pre-Sign Guard: the Callback Handler the Fireblocks API
 * Co-signer calls before it signs. Hosted by the institution, next to its
 * Co-signer; NOSHASHI never sees a request, a key or a decision.
 *
 *   node --experimental-strip-types tools/presign-guard/server.ts guard.config.json
 *
 * Endpoints (public key authentication, a JWT each way):
 *   POST /v2/tx_sign_request             the decision, from guard.ts
 *   POST /v2/config_change_sign_request  the policy's configChanges answer
 *   POST /v1/check                       the same checks for any signing system (JSON; off unless enabled)
 *   POST /v1/protect/diagnose            advisory remediation; same opt-in and authentication as /v1/check
 *   GET  /healthz                        200 when the policy and keys loaded
 *   GET  /readyz                         503 after an audit write fails
 *
 * Every decision is appended to the audit log as one JSON line whose hash
 * chains to the line before, so a deleted or edited line shows.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttps } from "node:https";
import type { KeyObject } from "node:crypto";
import { X509Certificate, randomUUID, timingSafeEqual, createPrivateKey, createPublicKey } from "node:crypto";
import { canonical, checks, decide, extract, extractDirect, loadPolicy, sha256, type Decision, type Facts, type Policy } from "./guard.ts";
import { gather, DEFAULT_SERVERS } from "./ledger.ts";
import { parseReconciliation, reconcilePayment } from "./reconcile.ts";
import { parseStellarIntent, parseStellarPaymentIntent, reconcileStellarPayment, stellarEndpoints, type StellarConfig } from "./stellar-reconcile.ts";
import { assessStellarPreflight } from "./stellar-preflight.ts";
import { assessCryptoInventory } from "./quantum-assurance.ts";
import { classifyResponse } from "./rapid-response.ts";
import { openAuditFile } from "./audit-file.ts";
import { encryptEvidence } from "./evidence-encryption.ts";
import { AUDIT_GENESIS, auditRecords, inspectEncryptedAudit, loadAuditKeys, verifyAuditEntry,
  type AuditCheckpoint, type AuditEncryptionConfig } from "./audit-chain.ts";
import { issuePassport, type Passport } from "./passport.ts";
import { issueHybridPassport, issueHybridPassportWithSigner, localHybridEvidenceSigner, signHybridEvidence, type HybridEvidenceSigner,
  type HybridPassport, type HybridKeys } from "./hybrid-passport.ts";
import { privateKey, publicKey, signJwt, verifyJwt } from "./jwt.ts";
import { loadApiAccess, requireScopedTransport, type AccessConfig, type ApiAccess, type Scope } from "./api-access.ts";
import { evaluationAccess, type EvaluationAccess } from "./evaluation-access.ts";
import { managedHybridSigner, type ManagedSignerConfig } from "./managed-signer.ts";
import { expectedAuditCheckpoint } from "./checkpoint-archive.ts";

// deno-lint-ignore no-explicit-any
type Json = Record<string, any>;

export type Config = {
  profile?: "managed-shadow-v1";
  listen: { host: string; port: number };
  /** PEM paths. Without them, serve plain HTTP behind your own TLS terminator; Fireblocks requires HTTPS at the edge. */
  tls?: { cert: string; key: string; clientCa?: string; mode?: "standard" | "hybrid-required" };
  /** PEM paths for the Fireblocks Co-signer routes. Leave both out to run /v1/check only. */
  cosignerPublicKey?: string;
  handlerPrivateKey?: string;
  policy: string;
  auditLog: string;
  /** Optional encrypted audit file. Use a distinct path from legacy plaintext logs. */
  auditEncryption?: AuditEncryptionConfig;
  /** Optional dedicated Ed25519 evidence-signing key PEM; never a transaction key. */
  passportPrivateKey?: string;
  /** Explicit hybrid mode requires both dedicated evidence keys; no fallback. */
  passportMode?: "classical" | "hybrid-required";
  passportMlDsaPrivateKey?: string;
  managedEvidenceSigner?: ManagedSignerConfig;
  scopedAccess?: AccessConfig;
  evaluationAccess?: EvaluationAccess;
  /** Replay target. Signer-facing decisions are withheld even if the policy accepts a fixture. */
  shadowOnly?: boolean;
  /** Offline inventory assessment. Requires token authentication and hybrid evidence signing. */
  quantumAssurance?: { tokenEnv: string; requestsPerMinute?: number };
  servers?: string[];
  /** Optional independently operated Horizon sources for read-only settlement. */
  stellarSettlement?: StellarConfig;
  noshashiApi?: string;
  /** POST /v1/check for signing systems other than Fireblocks. tokenEnv names the environment variable holding its bearer token (never the token itself, so it stays out of config files). */
  check?: { enabled: boolean; tokenEnv?: string; requestsPerMinute?: number };
};

/** Decisions must be back well inside the Co-signer's 30 seconds. */
const DEADLINE_MS = 20_000;
const MAX_BODY = 1_000_000;

export type Deps = {
  policy: Policy;
  policyHash: string;
  /** Null when the Fireblocks routes are off (no keys configured). */
  cosignerKey: KeyObject | null;
  handlerKey: KeyObject | null;
  gather: (tx: Json) => Promise<Facts>;
  log: (line: Json) => void;
  auditHealthy?: () => boolean;
  now: () => Date;
  /** POST /v1/check, when enabled. A token is required unless the guard listens on loopback only. */
  check?: { token: string | null; requestsPerMinute?: number } | null;
  passportKeys?: { privateKey: KeyObject; publicKey: KeyObject };
  hybridPassportKeys?: { privateKeys: HybridKeys; publicKeys: HybridKeys };
  hybridEvidenceSigner?: HybridEvidenceSigner;
  hybridRequired?: boolean;
  quantumAssurance?: { token: string; requestsPerMinute: number };
  apiAccess?: ApiAccess;
  shadowOnly?: boolean;
  reconcile?: (input: ReturnType<typeof parseReconciliation>) => Promise<Json>;
  stellarSettlement?: { network: StellarConfig["network"]; reconcile: (input: ReturnType<typeof parseStellarIntent>) => Promise<Json>;
    preflight?: (input: ReturnType<typeof parseStellarPaymentIntent>) => Promise<Json> };
};

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

/** Whether /v1/check may run with this config, and with which token. Off unless asked for; never open beyond loopback without a token. */
export function checkSettings(config: Pick<Config, "listen" | "check">): Deps["check"] {
  if (!config.check?.enabled) return null;
  const token = config.check.tokenEnv ? process.env[config.check.tokenEnv] ?? "" : "";
  if (config.check.tokenEnv && token.length < 32) throw new Error(`check.tokenEnv names ${config.check.tokenEnv}, which must hold a token of at least 32 characters.`);
  if (!token && !LOOPBACK.has(config.listen.host)) throw new Error("/v1/check listens beyond loopback: set check.tokenEnv to an environment variable holding a bearer token.");
  const requestsPerMinute = config.check.requestsPerMinute;
  validateLimit(requestsPerMinute);
  return { token: token || null, ...(requestsPerMinute === undefined ? {} : { requestsPerMinute }) };
}

function validateLimit(limit: number | undefined) {
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1 || limit > 100_000)) throw new Error("Invalid requestsPerMinute");
}

function minuteLimiter(limit: number | undefined) {
  let resetsAt = 0, used = 0;
  return () => {
    if (limit === undefined) return 0;
    const now = performance.now();
    if (now >= resetsAt) {
      resetsAt = now + 60_000;
      used = 0;
    }
    if (used >= limit) return Math.max(1, Math.ceil((resetsAt - now) / 1000));
    used++;
    return 0;
  };
}

/** One tx_sign_request (the verified JWT payload) to a decision. */
export async function decideRequest(req: Json, deps: Deps): Promise<Decision> {
  const { policy } = deps;
  const decidedAt = deps.now().toISOString();
  const ex = extract(req, policy);
  if (ex.kind === "other") {
    const findings = [{ id: "other_chain", severity: policy.otherAssets === "reject" ? "critical" : "info", title: `${req.asset} is not an XRP Ledger asset`, detail: `This guard inspects XRPL transactions only; policy.otherAssets is "${policy.otherAssets}".` }] as const;
    return decide(req, [...findings], policy, { seen: null, ledgerIndex: null, policyHash: deps.policyHash, decidedAt });
  }
  if (!ex.tx) return decide(req, ex.findings, policy, { seen: null, ledgerIndex: null, policyHash: deps.policyHash, decidedAt });
  let facts: Facts;
  try {
    facts = await deps.gather(ex.tx);
  } catch {
    const findings = [...ex.findings, { id: "ledger_unread", severity: "retry" as const, title: "Ledger evidence unavailable", detail: "A required ledger observation was unavailable or inconsistent." }];
    return decide(req, findings, policy, { seen: ex, ledgerIndex: null, policyHash: deps.policyHash, decidedAt, tx: ex.tx });
  }
  return decide(req, [...ex.findings, ...checks(ex.tx, facts, policy)], policy, { seen: ex, ledgerIndex: facts.ledgerIndex, ledgerHash: facts.ledgerHash, networkId: facts.networkId, policyHash: deps.policyHash, decidedAt, tx: ex.tx });
}

/**
 * POST /v1/check: the same checks for any signing system, without a
 * Fireblocks Co-signer in front. The body is JSON: { tx_json } or { tx_blob },
 * optionally with signingHash (the hash the caller is about to sign) and
 * requestId (the caller's own reference, recorded in the receipt).
 */
export async function checkRequest(body: Json, deps: Deps): Promise<Decision> {
  const { policy } = deps;
  const decidedAt = deps.now().toISOString();
  const req = { requestId: typeof body.requestId === "string" ? body.requestId.slice(0, 128) : randomUUID(), txId: "", asset: "XRPL" };
  const { seen, findings } = extractDirect(body);
  if (!seen) return decide(req, findings, policy, { seen: null, ledgerIndex: null, policyHash: deps.policyHash, decidedAt });
  let facts: Facts;
  try {
    facts = await deps.gather(seen.tx);
  } catch {
    return decide(req, [...findings, { id: "ledger_unread", severity: "retry", title: "Ledger evidence unavailable", detail: "A required ledger observation was unavailable or inconsistent." }], policy, { seen, ledgerIndex: null, policyHash: deps.policyHash, decidedAt, tx: seen.tx });
  }
  return decide(req, [...findings, ...checks(seen.tx, facts, policy)], policy, { seen, ledgerIndex: facts.ledgerIndex, ledgerHash: facts.ledgerHash, networkId: facts.networkId, policyHash: deps.policyHash, decidedAt, tx: seen.tx });
}

/** The answer /v1/check returns: everything a caller needs to act and to keep the record. */
export function checkAnswer(d: Decision): Json {
  return {
    action: d.action,
    enforced: d.enforced,
    mode: d.receipt.mode,
    ...(d.rejectionReason ? { reason: d.rejectionReason } : {}),
    signingHash: d.receipt.signingHash,
    ledgerIndex: d.receipt.ledgerIndex,
    findings: d.findings,
    receipt: d.receipt,
    receiptHash: d.receiptHash,
  };
}

const sameSecret = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The audit log: one JSON line per decision, each hashing the one before. */
export function auditLog(path: string): (line: Json) => void {
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  let prev = AUDIT_GENESIS;
  for (const line of auditRecords(text)) prev = verifyAuditEntry(JSON.parse(line), prev);
  let separator = text && !text.endsWith("\n") ? "\n" : "";
  return (line) => {
    const entry = { ...line, prevHash: prev };
    const entryHash = sha256(canonical(entry));
    appendFileSync(path, separator + JSON.stringify({ ...entry, entryHash }) + "\n", { mode: 0o600, flush: true });
    separator = "";
    prev = entryHash;
  };
}

/** Recompute the chain; returns the first broken line number, or null when intact. */
export function verifyAuditLog(text: string): number | null {
  let prev = AUDIT_GENESIS;
  for (const [index, line] of auditRecords(text).entries()) {
    try { prev = verifyAuditEntry(JSON.parse(line), prev); }
    catch { return index + 1; }
  }
  return null;
}

/** Single-writer encrypted audit log. Context must uniquely identify this log. */
export function encryptedAuditLog(path: string, key: Buffer, keyId: string, context: string, historicalKeys: ReadonlyMap<string, Buffer> = new Map(), checkpoint?: AuditCheckpoint) {
  const keys = new Map(historicalKeys);
  if (keys.has(keyId)) throw new Error("Duplicate active audit key ID");
  keys.set(keyId, key);
  for (const [id, material] of keys) {
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id) || material.length !== 32) throw new Error("Invalid audit key");
  }
  const { text, append, healthy } = openAuditFile(path);
  let prev = inspectEncryptedAudit(text, keys, context, checkpoint).headHash;
  let separator = text && !text.endsWith("\n") ? "\n" : "";
  const write = (line: Json) => {
    const body = {...line, prevHash: prev};
    const entryHash = sha256(canonical(body));
    const envelope = encryptEvidence({...body, entryHash}, key, keyId, context);
    append(separator + JSON.stringify(envelope) + "\n");
    separator = "";
    prev = entryHash;
  };
  return Object.assign(write, { healthy });
}
function configuredAudit(config: Config): ((line: Json) => void) & { healthy?: () => boolean } {
  if (!config.auditEncryption) return auditLog(config.auditLog);
  const { keyId, context } = config.auditEncryption;
  const history = loadAuditKeys(config.auditEncryption);
  const key = history.get(keyId)!;
  history.delete(keyId);
  const checkpoint = expectedAuditCheckpoint(config.auditEncryption);
  return encryptedAuditLog(config.auditLog, key, keyId, context, history, checkpoint);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export function handler(deps: Deps) {
  const limitCheck = minuteLimiter(deps.check?.requestsPerMinute);
  const limitAssurance = minuteLimiter(deps.quantumAssurance?.requestsPerMinute);
  const dispatch = async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: string, type = "application/jwt") => {
      res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
      res.end(body);
    };
    if (req.method === "GET" && req.url === "/healthz") return send(200, "ok", "text/plain");
    if (req.method === "GET" && req.url === "/readyz") {
      return deps.auditHealthy?.() === false ? send(503, "unavailable", "text/plain") : send(200, "ready", "text/plain");
    }
    if (deps.auditHealthy?.() === false) return send(503, JSON.stringify({ authorizationGranted: false, error: "Protection evidence unavailable" }), "application/json");
    const path = (req.url ?? "").split("?")[0];

    const quantum = path === "/v1/protect/quantum/assess";
    const stellar = path === "/v1/protect/stellar/reconcile";
    const stellarPreflight = path === "/v1/protect/stellar/preflight";
    if (path === "/v1/check" || path === "/v1/protect/diagnose" || path === "/v1/protect/reconcile" || quantum || stellar || stellarPreflight) {
      if (!deps.check) return send(404, "not found", "text/plain");
      if (quantum && !deps.quantumAssurance && !deps.apiAccess?.capabilities.has("assess")) return send(404, "not found", "text/plain");
      if (stellar && !deps.stellarSettlement) return send(404, "not found", "text/plain");
      if (stellarPreflight && !deps.stellarSettlement?.preflight) return send(404, "not found", "text/plain");
      if (req.method !== "POST") return send(405, "POST only", "text/plain");
      let actor = {};
      if (deps.apiAccess) {
        const scope: Scope = quantum ? "assess" : path.endsWith("/diagnose") || stellarPreflight ? "diagnose" : path.endsWith("/reconcile") ? "reconcile" : "check";
        const access = deps.apiAccess.authorize(req.headers.authorization, scope);
        if (access.status !== 200) {
          if (access.status === 429) res.setHeader("retry-after", String(access.retryAfter));
          return send(access.status, JSON.stringify({ error: "Request denied" }), "application/json");
        }
        actor = { institution: access.institution, credentialId: access.id };
      } else {
        const auth = String(req.headers.authorization ?? "");
        const token = quantum ? deps.quantumAssurance?.token : deps.check.token;
        if (token && !sameSecret(auth, `Bearer ${token}`)) {
          deps.log({ kind: "check_unauthenticated", at: deps.now().toISOString() });
          return send(401, JSON.stringify({ error: "unauthorized" }), "application/json");
        }
        const wait = quantum ? limitAssurance() : limitCheck();
        if (wait) {
          res.setHeader("retry-after", String(wait));
          return send(429, JSON.stringify({ error: "Request limit reached" }), "application/json");
        }
      }
      let body: Json;
      try {
        body = JSON.parse(await readBody(req));
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
      } catch {
        return send(400, JSON.stringify({ error: quantum ? "Send a JSON inventory object." : "Send a JSON object: { \"tx_json\": {...} } or { \"tx_blob\": \"…\" }." }), "application/json");
      }
      if (quantum) {
        const signer = deps.hybridEvidenceSigner;
        if (!signer) return send(503, JSON.stringify({ error: "Quantum assurance evidence unavailable" }), "application/json");
        let report: ReturnType<typeof assessCryptoInventory>;
        try { report = assessCryptoInventory(body, deps.now()); }
        catch { return send(400, JSON.stringify({ error: "Invalid cryptographic inventory" }), "application/json"); }
        const hybridEvidence = await signHybridEvidence("quantum-assurance", report, signer);
        deps.log({ ...actor, kind: "quantum_assurance", receiptHash: report.receiptHash, assetCount: report.assets.length,
          evidenceKeyIds: hybridEvidence.keyIds, at: report.evaluatedAt });
        return send(200, JSON.stringify({ ...report, hybridEvidence }), "application/json");
      }
      if (path === "/v1/protect/reconcile" || stellar || stellarPreflight) {
        const xrpl = stellar || stellarPreflight ? undefined : deps.reconcile;
        const horizon = stellar || stellarPreflight ? deps.stellarSettlement : undefined;
        let evaluate: () => Promise<Json>;
        let fields: Json;
        try {
          if (stellarPreflight && horizon?.preflight) {
            const input = parseStellarPaymentIntent(body, horizon.network);
            const preflight = horizon.preflight;
            evaluate = () => preflight(input);
            fields = { network: horizon.network, asset: input.asset };
          } else if (horizon) {
            const input = parseStellarIntent(body, horizon.network);
            evaluate = () => horizon.reconcile(input);
            fields = { network: horizon.network, operationId: input.operationId, transactionHash: input.transactionHash };
          } else if (xrpl) {
            const input = parseReconciliation(body);
            evaluate = () => xrpl(input);
            fields = { transactionHash: input.hash };
          } else return send(404, "not found", "text/plain");
        } catch {
          const error = stellarPreflight ? "Invalid Stellar preflight intent" : stellar ? "Invalid Stellar settlement intent" : "Invalid reconciliation expectation or transaction hash";
          return send(400, JSON.stringify({ error }), "application/json");
        }
        try {
          const report = await evaluate();
          const requiresProof = deps.hybridRequired || !!deps.hybridPassportKeys || !!deps.hybridEvidenceSigner;
          const signer = deps.hybridEvidenceSigner;
          const schema = stellarPreflight ? "noshashi.protect.stellar-preflight/1" : stellar ? "noshashi.protect.stellar-reconcile/1" : "noshashi.protect.reconcile/1";
          const purpose = stellarPreflight ? "stellar-preflight" : stellar ? "stellar-settlement-reconciliation" : "settlement-reconciliation";
          if (requiresProof && !signer) throw new Error("Hybrid evidence signer unavailable");
          if (signer && (report.authorizationGranted !== false || report.schema !== schema)) {
            throw new Error("Invalid payment evidence");
          }
          const proof = signer ? await signHybridEvidence(purpose, report, signer) : undefined;
          deps.log({ ...actor, ...fields, kind: stellarPreflight ? "stellar_preflight" : "settlement_reconciliation", status: report.status ?? null,
            receiptHash: report.receiptHash ?? null, evidenceKeyIds: proof?.keyIds ?? null, at: deps.now().toISOString() });
          return send(200, JSON.stringify(proof ? { ...report, hybridEvidence: proof } : report), "application/json");
        } catch { return send(503, JSON.stringify({ status: "UNRESOLVED", authorizationGranted: false,
          error: stellarPreflight ? "Preflight evidence unavailable" : "Settlement evidence unavailable" }), "application/json"); }
      }
      let decision: Decision;
      try {
        decision = await Promise.race([
          checkRequest(body, deps),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("deadline")), DEADLINE_MS + 2_000).unref()),
        ]);
      } catch (e) {
        deps.log({ kind: "check_undecided", error: (e as Error).message, at: deps.now().toISOString() });
        return send(200, JSON.stringify(path === "/v1/protect/diagnose" ? { action: "ADVISORY", assessedAction: "RETRY", advisoryOnly: true, authorizationGranted: false, reason: "Not decided in time; ask again.", remediation: [] } : { action: "RETRY", reason: "Not decided in time; ask again." }), "application/json");
      }
      deps.log({ ...actor, kind: "check", receipt: decision.receipt, receiptHash: decision.receiptHash, findings: decision.findings,
        ...(deps.shadowOnly ? { shadowOnly: true } : {}) });
      if (path === "/v1/protect/diagnose") {
        let passport: Passport | HybridPassport | null = null;
        if (deps.hybridRequired || deps.hybridPassportKeys || deps.hybridEvidenceSigner || deps.passportKeys) {
          try {
            if (deps.hybridRequired || deps.hybridPassportKeys || deps.hybridEvidenceSigner) {
              if (deps.hybridEvidenceSigner) passport = await issueHybridPassportWithSigner(decision, deps.hybridEvidenceSigner);
              else if (deps.hybridPassportKeys) passport = issueHybridPassport(decision, deps.hybridPassportKeys.privateKeys, deps.hybridPassportKeys.publicKeys);
              else throw new Error("Hybrid evidence keys missing");
            } else if (deps.passportKeys) {
              passport = issuePassport(decision, deps.passportKeys.privateKey, deps.passportKeys.publicKey);
            }
          } catch {
            return send(503, JSON.stringify({ action: "ADVISORY", assessedAction: "RETRY", advisoryOnly: true, authorizationGranted: false, error: "assessment evidence unavailable" }), "application/json");
          }
        }
        return send(200, JSON.stringify({ ...checkAnswer(decision), action: "ADVISORY", assessedAction: decision.enforced, advisoryOnly: true, authorizationGranted: false, remediation: decision.findings.map(classifyResponse), passport, passportStatus: passport ? "signed" : "not_configured" }), "application/json");
      }
      if (deps.shadowOnly) return send(200, JSON.stringify({ action: "RETRY", shadowOnly: true, authorizationGranted: false }), "application/json");
      return send(200, JSON.stringify(checkAnswer(decision)), "application/json");
    }

    if (req.method !== "POST" || (path !== "/v2/tx_sign_request" && path !== "/v2/config_change_sign_request")) return send(404, "not found", "text/plain");
    const cosignerKey = deps.cosignerKey, handlerKey = deps.handlerKey;
    if (!cosignerKey || !handlerKey) return send(404, "not found", "text/plain");

    let payload: Json;
    try {
      payload = verifyJwt(await readBody(req), cosignerKey);
    } catch (e) {
      deps.log({ kind: "unauthenticated", path, error: (e as Error).message, at: deps.now().toISOString() });
      return send(401, "unauthorized", "text/plain");
    }
    const requestId = String(payload.requestId ?? "");

    if (path === "/v2/config_change_sign_request") {
      const action = deps.shadowOnly ? "REJECT" : deps.policy.configChanges.toUpperCase();
      deps.log({ kind: "config_change", requestId, action, type: payload.type ?? null, at: deps.now().toISOString() });
      return send(200, signJwt({ action, requestId, ...(action === "REJECT" ? { rejectionReason: "Configuration changes are refused by the Pre-Sign Guard policy." } : {}) }, handlerKey));
    }

    let decision: Decision;
    try {
      decision = await Promise.race([
        decideRequest(payload, deps),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("deadline")), DEADLINE_MS + 2_000).unref()),
      ]);
    } catch (e) {
      // Not decided in time: ask the Co-signer to come back, never sign blind.
      deps.log({ kind: "undecided", requestId, error: (e as Error).message, at: deps.now().toISOString() });
      return send(200, signJwt({ action: "RETRY", requestId }, handlerKey));
    }
    deps.log({ kind: "decision", receipt: decision.receipt, receiptHash: decision.receiptHash, findings: decision.findings,
      ...(deps.shadowOnly ? { shadowOnly: true } : {}) });
    if (deps.shadowOnly) return send(200, signJwt({ action: "RETRY", requestId }, handlerKey));
    const body: Json = { action: decision.action, requestId };
    if (decision.rejectionReason) body.rejectionReason = `${decision.rejectionReason} [receipt ${decision.receiptHash.slice(0, 16)}]`;
    return send(200, signJwt(body, handlerKey));
  };
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      await dispatch(req, res);
    } catch {
      // A failed evidence write or an internal error must not issue an approval.
      if (res.headersSent) return res.destroy();
      res.writeHead(503, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ authorizationGranted: false, error: "Protection evidence unavailable" }));
    }
  };
}

export function start(configPath: string) {
  const config = JSON.parse(readFileSync(configPath, "utf8")) as Config;
  if (config.profile !== undefined) throw new Error("Use the dedicated profile entry point");
  return serveGuard(config);
}

export function serveGuard(config: Config, dependencyHealthy?: () => boolean) {
  if (config.profile && !dependencyHealthy) throw new Error("Managed dependencies required");
  const evaluation = config.evaluationAccess;
  if (evaluation !== undefined && (!evaluation || config.shadowOnly !== true || config.scopedAccess !== undefined ||
      config.passportMode !== "hybrid-required" || config.cosignerPublicKey || config.handlerPrivateKey || config.stellarSettlement)) {
    throw new Error("Evaluation access requires a dedicated hybrid shadow Guard without other credentials or callbacks");
  }
  let apiAccess: ApiAccess | undefined;
  if (evaluation) apiAccess = evaluationAccess(evaluation);
  else if (config.scopedAccess !== undefined) apiAccess = loadApiAccess(config.scopedAccess);
  if (config.shadowOnly !== undefined && typeof config.shadowOnly !== "boolean") throw new Error("Invalid shadow-only setting");
  if (apiAccess) {
    requireScopedTransport(config.listen, config.tls);
    if (!config.check?.enabled || config.check.tokenEnv || config.check.requestsPerMinute !== undefined || config.quantumAssurance ||
        config.auditEncryption?.context !== apiAccess.institution) {
      throw new Error("Scoped access requires check.enabled and institution-bound encrypted audit; configure limits and credentials in a single access profile");
    }
  }
  const policyText = readFileSync(config.policy, "utf8");
  const writeAudit = configuredAudit(config);
  let auditHealthy = true;
  const deps: Deps = {
    policy: loadPolicy(JSON.parse(policyText)),
    policyHash: sha256(policyText),
    cosignerKey: config.cosignerPublicKey ? publicKey(readFileSync(config.cosignerPublicKey)) : null,
    handlerKey: config.handlerPrivateKey ? privateKey(readFileSync(config.handlerPrivateKey)) : null,
    gather: async (tx) => {
      if (evaluation && (!config.servers?.length || !config.noshashiApi)) {
        throw new Error("Evaluation ledger sources are offline");
      }
      return gather(tx, { servers: config.servers, noshashiApi: config.noshashiApi, deadlineMs: DEADLINE_MS });
    },
    log: line => {
      if (!auditHealthy) throw new Error("Audit writer unavailable");
      try { writeAudit(line); }
      catch {
        auditHealthy = false;
        console.error("Audit write failed. Verify the audit chain before restarting the guard.");
        throw new Error("Audit writer unavailable");
      }
    },
    auditHealthy: () => {
      if (!auditHealthy || writeAudit.healthy?.() === false || dependencyHealthy?.() === false) return false;
      if (evaluation) {
        try { evaluationAccess(evaluation); }
        catch { return false; }
      }
      return true;
    },
    now: () => new Date(),
    check: apiAccess ? { token: null } : checkSettings(config), apiAccess, shadowOnly: config.shadowOnly,
    reconcile: input => reconcilePayment(input, config.servers?.length ? config.servers : DEFAULT_SERVERS, AbortSignal.timeout(12000)),
  };
  if (!config.cosignerPublicKey !== !config.handlerPrivateKey) throw new Error("Give both cosignerPublicKey and handlerPrivateKey for the Fireblocks routes, or neither.");
  if (!deps.cosignerKey && !deps.check) throw new Error("Nothing to serve: configure the Fireblocks keys, or set check.enabled.");
  if (config.stellarSettlement !== undefined) {
    if (!deps.check) throw new Error("Stellar settlement requires check.enabled");
    const horizon = stellarEndpoints(config.stellarSettlement);
    deps.stellarSettlement = { network: horizon.network, reconcile: input => reconcileStellarPayment(input, horizon, AbortSignal.timeout(6500)),
      preflight: input => assessStellarPreflight(input, horizon, AbortSignal.timeout(6500)) };
  }
  if (config.passportMode !== undefined && config.passportMode !== "classical" && config.passportMode !== "hybrid-required") throw new Error("Unsupported passport mode.");
  if (config.passportMlDsaPrivateKey && config.passportMode !== "hybrid-required") throw new Error("ML-DSA key requires hybrid-required mode.");
  if (config.managedEvidenceSigner !== undefined && (config.passportMode !== "hybrid-required" || config.passportPrivateKey || config.passportMlDsaPrivateKey ||
      (apiAccess && config.managedEvidenceSigner?.institution !== apiAccess.institution))) {
    throw new Error("Managed signing requires hybrid mode, matching institution, and no local passport private keys");
  }
  if (config.passportMode === "hybrid-required") {
    if (!deps.check) throw new Error("Hybrid evidence requires check.enabled.");
    deps.hybridRequired = true;
    if (config.managedEvidenceSigner !== undefined) deps.hybridEvidenceSigner = managedHybridSigner(config.managedEvidenceSigner);
    else {
      if (!config.passportPrivateKey || !config.passportMlDsaPrivateKey) throw new Error("Hybrid evidence requires both key paths or a managed signer.");
      const ed25519 = createPrivateKey(readFileSync(config.passportPrivateKey));
      const mlDsa65 = createPrivateKey(readFileSync(config.passportMlDsaPrivateKey));
      if (ed25519.asymmetricKeyType !== "ed25519" || String(mlDsa65.asymmetricKeyType) !== "ml-dsa-65") throw new Error("Incorrect hybrid evidence key algorithms.");
      const privateKeys = { ed25519, mlDsa65 };
      const publicKeys = { ed25519: createPublicKey(ed25519), mlDsa65: createPublicKey(mlDsa65) };
      deps.hybridEvidenceSigner = localHybridEvidenceSigner(privateKeys, publicKeys);
    }
  } else if (config.passportPrivateKey) {
    if (!deps.check) throw new Error("Passport signing requires check.enabled.");
    const key = createPrivateKey(readFileSync(config.passportPrivateKey));
    if (key.asymmetricKeyType !== "ed25519") throw new Error("Passport signing requires a dedicated Ed25519 key.");
    deps.passportKeys = { privateKey: key, publicKey: createPublicKey(key) };
  }
  if (apiAccess?.capabilities.has("assess") && !deps.hybridEvidenceSigner) throw new Error("Assurance scope requires hybrid signing");
  if (config.quantumAssurance !== undefined) {
    const { tokenEnv, requestsPerMinute = 60 } = config.quantumAssurance;
    const token = typeof tokenEnv === "string" ? process.env[tokenEnv] ?? "" : "";
    validateLimit(requestsPerMinute);
    if (token.length < 32 || /\s/.test(token) || token === deps.check?.token || !deps.hybridEvidenceSigner) {
      throw new Error("Quantum Assurance requires a separate bearer token and hybrid-required passport mode.");
    }
    deps.quantumAssurance = { token, requestsPerMinute };
  }
  const h = handler(deps);
  if (config.tls?.mode !== undefined && !["standard","hybrid-required"].includes(config.tls.mode)) throw new Error("Unsupported TLS mode");
  // Pin one dedicated client CA, never the system Web PKI.
  const clientCa = config.tls?.clientCa === undefined ? undefined : new X509Certificate(readFileSync(config.tls.clientCa));
  if (clientCa && !clientCa.ca) throw new Error("Client trust anchor must be a CA");
  const server = config.tls
    ? createHttps({ cert: readFileSync(config.tls.cert), key: readFileSync(config.tls.key),
        ...(clientCa ? { ca: clientCa.toString(), requestCert: true, rejectUnauthorized: true, handshakeTimeout: 5000,
          headersTimeout: 10_000, requestTimeout: 30_000, connectionsCheckingInterval: 1000 } : {}),
        ...(config.tls.mode === "hybrid-required" ? { minVersion: "TLSv1.3" as const, maxVersion: "TLSv1.3" as const, ecdhCurve: "X25519MLKEM768" } : {}) }, h)
    : createHttp(h);
  server.listen(config.listen.port, config.listen.host, () => {
    console.log(`Pre-Sign Guard ${deps.shadowOnly ? "shadow-only" : deps.policy.mode} mode, policy ${deps.policy.version} (${deps.policyHash.slice(0, 12)}), on ${config.tls ? "https" : "http"}://${config.listen.host}:${config.listen.port}${deps.check ? `; /v1/check on${apiAccess ? " (scoped access)" : deps.check.token ? " (bearer token)" : " (loopback, no token)"}` : ""}`);
  });
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!process.argv[2]) {
    console.error("Usage: node --experimental-strip-types tools/presign-guard/server.ts <guard.config.json>");
    process.exit(2);
  }
  start(process.argv[2]);
}
