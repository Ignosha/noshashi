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
 *
 * Every decision is appended to the audit log as one JSON line whose hash
 * chains to the line before, so a deleted or edited line shows.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttps } from "node:https";
import type { KeyObject } from "node:crypto";
import { randomUUID, timingSafeEqual, createPrivateKey, createPublicKey } from "node:crypto";
import { canonical, checks, decide, extract, extractDirect, loadPolicy, sha256, type Decision, type Facts, type Policy } from "./guard.ts";
import { gather, DEFAULT_SERVERS } from "./ledger.ts";
import { parseReconciliation, reconcilePayment } from "./reconcile.ts";
import { classifyResponse } from "./rapid-response.ts";
import { encryptEvidence, decryptEvidence, type EvidenceEnvelope } from "./evidence-encryption.ts";
import { issuePassport, type Passport } from "./passport.ts";
import { issueHybridPassport, type HybridPassport, type HybridKeys } from "./hybrid-passport.ts";
import { privateKey, publicKey, signJwt, verifyJwt } from "./jwt.ts";

// deno-lint-ignore no-explicit-any
type Json = Record<string, any>;

export type Config = {
  listen: { host: string; port: number };
  /** PEM paths. Without them, serve plain HTTP behind your own TLS terminator; Fireblocks requires HTTPS at the edge. */
  tls?: { cert: string; key: string; mode?: "standard" | "hybrid-required" };
  /** PEM paths for the Fireblocks Co-signer routes. Leave both out to run /v1/check only. */
  cosignerPublicKey?: string;
  handlerPrivateKey?: string;
  policy: string;
  auditLog: string;
  /** Optional encrypted audit file. Use a distinct path from legacy plaintext logs. */
  auditEncryption?: { keyEnv: string; keyId: string; context: string; historicalKeys?: { keyId: string; keyEnv: string }[] };
  /** Optional dedicated Ed25519 evidence-signing key PEM; never a transaction key. */
  passportPrivateKey?: string;
  /** Explicit hybrid mode requires both dedicated evidence keys; no fallback. */
  passportMode?: "classical" | "hybrid-required";
  passportMlDsaPrivateKey?: string;
  servers?: string[];
  noshashiApi?: string;
  /** POST /v1/check for signing systems other than Fireblocks. tokenEnv names the environment variable holding its bearer token (never the token itself, so it stays out of config files). */
  check?: { enabled: boolean; tokenEnv?: string };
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
  now: () => Date;
  /** POST /v1/check, when enabled. A token is required unless the guard listens on loopback only. */
  check?: { token: string | null } | null;
  passportKeys?: { privateKey: KeyObject; publicKey: KeyObject };
  hybridPassportKeys?: { privateKeys: HybridKeys; publicKeys: HybridKeys };
  hybridRequired?: boolean;
  reconcile?: (input: ReturnType<typeof parseReconciliation>) => Promise<unknown>;
};

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

/** Whether /v1/check may run with this config, and with which token. Off unless asked for; never open beyond loopback without a token. */
export function checkSettings(config: Pick<Config, "listen" | "check">): Deps["check"] {
  if (!config.check?.enabled) return null;
  const token = config.check.tokenEnv ? process.env[config.check.tokenEnv] ?? "" : "";
  if (config.check.tokenEnv && token.length < 32) throw new Error(`check.tokenEnv names ${config.check.tokenEnv}, which must hold a token of at least 32 characters.`);
  if (!token && !LOOPBACK.has(config.listen.host)) throw new Error("/v1/check listens beyond loopback: set check.tokenEnv to an environment variable holding a bearer token.");
  return { token: token || null };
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
  } catch (e) {
    const findings = [...ex.findings, { id: "ledger_unread", severity: "retry" as const, title: "The ledger could not be read in time", detail: (e as Error).message }];
    return decide(req, findings, policy, { seen: ex, ledgerIndex: null, policyHash: deps.policyHash, decidedAt, tx: ex.tx });
  }
  return decide(req, [...ex.findings, ...checks(ex.tx, facts, policy)], policy, { seen: ex, ledgerIndex: facts.ledgerIndex, policyHash: deps.policyHash, decidedAt, tx: ex.tx });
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
  } catch (e) {
    return decide(req, [...findings, { id: "ledger_unread", severity: "retry", title: "The ledger could not be read in time", detail: (e as Error).message }], policy, { seen, ledgerIndex: null, policyHash: deps.policyHash, decidedAt, tx: seen.tx });
  }
  return decide(req, [...findings, ...checks(seen.tx, facts, policy)], policy, { seen, ledgerIndex: facts.ledgerIndex, policyHash: deps.policyHash, decidedAt, tx: seen.tx });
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
  let prev = "0".repeat(64);
  if (existsSync(path)) {
    const lines = readFileSync(path, "utf8").trim().split("\n").filter(Boolean);
    if (lines.length) prev = String(JSON.parse(lines[lines.length - 1]).entryHash);
  }
  return (line) => {
    const entry = { ...line, prevHash: prev };
    const entryHash = sha256(canonical(entry));
    appendFileSync(path, JSON.stringify({ ...entry, entryHash }) + "\n", { mode: 0o600 });
    prev = entryHash;
  };
}

/** Recompute the chain; returns the first broken line number, or null when intact. */
export function verifyAuditLog(text: string): number | null {
  let prev = "0".repeat(64);
  const lines = text.trim().split("\n").filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const { entryHash, ...entry } = JSON.parse(lines[i]) as Json;
    if (entry.prevHash !== prev || sha256(canonical(entry)) !== entryHash) return i + 1;
    prev = entryHash;
  }
  return null;
}

/** Single-writer encrypted audit log. Context must uniquely identify this log. */
export function encryptedAuditLog(path: string, key: Buffer, keyId: string, context: string, historicalKeys: ReadonlyMap<string, Buffer> = new Map()): (line: Json) => void {
  const keys = new Map(historicalKeys);
  if (keys.has(keyId)) throw new Error("Duplicate active audit key ID");
  keys.set(keyId, key);
  for (const [id, material] of keys) {
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id) || material.length !== 32) throw new Error("Invalid audit key");
  }
  let prev = "0".repeat(64);
  if (existsSync(path)) {
    for (const raw of readFileSync(path, "utf8").split("\n").filter(Boolean)) {
      const envelope = JSON.parse(raw) as EvidenceEnvelope;
      const historical = keys.get(envelope.keyId);
      if (!historical) throw new Error("Unknown audit key ID");
      const entry = decryptEvidence(envelope, historical, envelope.keyId, context) as Json;
      const { entryHash, ...body } = entry;
      if (body.prevHash !== prev || sha256(canonical(body)) !== entryHash) throw new Error("Encrypted audit chain invalid");
      prev = entryHash;
    }
  }
  return line => {
    const body = {...line, prevHash: prev};
    const entryHash = sha256(canonical(body));
    const envelope = encryptEvidence({...body, entryHash}, key, keyId, context);
    appendFileSync(path, JSON.stringify(envelope) + "\n", {mode:0o600});
    prev = entryHash;
  };
}
function configuredAudit(config: Config) {
  if (!config.auditEncryption) return auditLog(config.auditLog);
  const {keyEnv, keyId, context} = config.auditEncryption;
  const raw = process.env[keyEnv] ?? "";
  if (!/^[0-9a-fA-F]{64}$/.test(raw) || !/^[A-Za-z0-9._-]{1,80}$/.test(keyId) || !context || context.length > 256) throw new Error("Invalid encrypted audit configuration");
  const history = new Map<string, Buffer>();
  for (const previous of config.auditEncryption.historicalKeys ?? []) {
    const material = process.env[previous.keyEnv] ?? "";
    if (!/^[0-9a-fA-F]{64}$/.test(material) || previous.keyId === keyId || history.has(previous.keyId)) throw new Error("Invalid historical audit key configuration");
    history.set(previous.keyId, Buffer.from(material, "hex"));
  }
  return encryptedAuditLog(config.auditLog, Buffer.from(raw,"hex"), keyId, context, history);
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
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: string, type = "application/jwt") => {
      res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
      res.end(body);
    };
    if (req.method === "GET" && req.url === "/healthz") return send(200, "ok", "text/plain");
    const path = (req.url ?? "").split("?")[0];

    if (path === "/v1/check" || path === "/v1/protect/diagnose" || path === "/v1/protect/reconcile") {
      if (!deps.check) return send(404, "not found", "text/plain");
      if (req.method !== "POST") return send(405, "POST only", "text/plain");
      const auth = String(req.headers.authorization ?? "");
      if (deps.check.token && !sameSecret(auth, `Bearer ${deps.check.token}`)) {
        deps.log({ kind: "check_unauthenticated", at: deps.now().toISOString() });
        return send(401, JSON.stringify({ error: "unauthorized" }), "application/json");
      }
      let body: Json;
      try {
        body = JSON.parse(await readBody(req));
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
      } catch {
        return send(400, JSON.stringify({ error: "Send a JSON object: { \"tx_json\": {...} } or { \"tx_blob\": \"…\" }." }), "application/json");
      }
      if (path === "/v1/protect/reconcile") {
        if (!deps.reconcile) return send(404, "not found", "text/plain");
        let input: ReturnType<typeof parseReconciliation>;
        try { input = parseReconciliation(body); } catch { return send(400, JSON.stringify({ error: "Invalid reconciliation expectation or transaction hash" }), "application/json"); }
        try {
          const report = await deps.reconcile(input);
          return send(200, JSON.stringify(report), "application/json");
        } catch { return send(503, JSON.stringify({ status: "UNRESOLVED", authorizationGranted: false, error: "Settlement evidence unavailable" }), "application/json"); }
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
      deps.log({ kind: "check", receipt: decision.receipt, receiptHash: decision.receiptHash, findings: decision.findings });
      if (path === "/v1/protect/diagnose") {
        let passport: Passport | HybridPassport | null = null;
        if (deps.hybridRequired || deps.hybridPassportKeys || deps.passportKeys) {
          try {
            if (deps.hybridRequired || deps.hybridPassportKeys) {
              if (!deps.hybridPassportKeys) throw new Error("Hybrid evidence keys missing");
              passport = issueHybridPassport(decision, deps.hybridPassportKeys.privateKeys, deps.hybridPassportKeys.publicKeys);
            } else if (deps.passportKeys) {
              passport = issuePassport(decision, deps.passportKeys.privateKey, deps.passportKeys.publicKey);
            }
          } catch {
            return send(503, JSON.stringify({ action: "ADVISORY", assessedAction: "RETRY", advisoryOnly: true, authorizationGranted: false, error: "assessment evidence unavailable" }), "application/json");
          }
        }
        return send(200, JSON.stringify({ ...checkAnswer(decision), action: "ADVISORY", assessedAction: decision.enforced, advisoryOnly: true, authorizationGranted: false, remediation: decision.findings.map(classifyResponse), passport, passportStatus: passport ? "signed" : "not_configured" }), "application/json");
      }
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
      const action = deps.policy.configChanges.toUpperCase();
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
    deps.log({ kind: "decision", receipt: decision.receipt, receiptHash: decision.receiptHash, findings: decision.findings });
    const body: Json = { action: decision.action, requestId };
    if (decision.rejectionReason) body.rejectionReason = `${decision.rejectionReason} [receipt ${decision.receiptHash.slice(0, 16)}]`;
    return send(200, signJwt(body, handlerKey));
  };
}

export function start(configPath: string) {
  const config = JSON.parse(readFileSync(configPath, "utf8")) as Config;
  const policyText = readFileSync(config.policy, "utf8");
  const deps: Deps = {
    policy: loadPolicy(JSON.parse(policyText)),
    policyHash: sha256(policyText),
    cosignerKey: config.cosignerPublicKey ? publicKey(readFileSync(config.cosignerPublicKey)) : null,
    handlerKey: config.handlerPrivateKey ? privateKey(readFileSync(config.handlerPrivateKey)) : null,
    gather: (tx) => gather(tx, { servers: config.servers, noshashiApi: config.noshashiApi, deadlineMs: DEADLINE_MS }),
    log: configuredAudit(config),
    now: () => new Date(),
    check: checkSettings(config),
    reconcile: input => reconcilePayment(input, config.servers?.length ? config.servers : DEFAULT_SERVERS, AbortSignal.timeout(5000)),
  };
  if (!config.cosignerPublicKey !== !config.handlerPrivateKey) throw new Error("Give both cosignerPublicKey and handlerPrivateKey for the Fireblocks routes, or neither.");
  if (!deps.cosignerKey && !deps.check) throw new Error("Nothing to serve: configure the Fireblocks keys, or set check.enabled.");
  if (config.passportMode !== undefined && config.passportMode !== "classical" && config.passportMode !== "hybrid-required") throw new Error("Unsupported passport mode.");
  if (config.passportMlDsaPrivateKey && config.passportMode !== "hybrid-required") throw new Error("ML-DSA key requires hybrid-required mode.");
  if (config.passportMode === "hybrid-required") {
    if (!deps.check || !config.passportPrivateKey || !config.passportMlDsaPrivateKey) throw new Error("Hybrid evidence requires both key paths and check.enabled.");
    const ed25519 = createPrivateKey(readFileSync(config.passportPrivateKey));
    const mlDsa65 = createPrivateKey(readFileSync(config.passportMlDsaPrivateKey));
    if (ed25519.asymmetricKeyType !== "ed25519" || String(mlDsa65.asymmetricKeyType) !== "ml-dsa-65") throw new Error("Incorrect hybrid evidence key algorithms.");
    deps.hybridRequired = true;
    deps.hybridPassportKeys = { privateKeys: { ed25519, mlDsa65 }, publicKeys: { ed25519: createPublicKey(ed25519), mlDsa65: createPublicKey(mlDsa65) } };
  } else if (config.passportPrivateKey) {
    if (!deps.check) throw new Error("Passport signing requires check.enabled.");
    const key = createPrivateKey(readFileSync(config.passportPrivateKey));
    if (key.asymmetricKeyType !== "ed25519") throw new Error("Passport signing requires a dedicated Ed25519 key.");
    deps.passportKeys = { privateKey: key, publicKey: createPublicKey(key) };
  }
  const h = handler(deps);
  if (config.tls?.mode !== undefined && !["standard","hybrid-required"].includes(config.tls.mode)) throw new Error("Unsupported TLS mode");
  const server = config.tls
    ? createHttps({ cert: readFileSync(config.tls.cert), key: readFileSync(config.tls.key),
        ...(config.tls.mode === "hybrid-required" ? { minVersion: "TLSv1.3" as const, maxVersion: "TLSv1.3" as const, ecdhCurve: "X25519MLKEM768" } : {}) }, h)
    : createHttp(h);
  server.listen(config.listen.port, config.listen.host, () => {
    console.log(`Pre-Sign Guard ${deps.policy.mode} mode, policy ${deps.policy.version} (${deps.policyHash.slice(0, 12)}), on ${config.tls ? "https" : "http"}://${config.listen.host}:${config.listen.port}${deps.check ? `; /v1/check on${deps.check.token ? " (bearer token)" : " (loopback, no token)"}` : ""}`);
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
