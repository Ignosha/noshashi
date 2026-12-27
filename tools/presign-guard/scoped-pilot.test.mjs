import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { accessDigest, loadApiAccess } from "./api-access.ts";
import { inspectEncryptedAudit } from "./audit-chain.ts";
import { verifyHybridEvidence, verifyHybridPassport } from "./hybrid-passport.ts";
import { signJwt, verifyJwt } from "./jwt.ts";
import { startMonitorApi } from "./monitor-api.ts";
import { start } from "./server.ts";

const token = () => `nshp_${randomBytes(32).toString("base64url")}`;
const expiresAt = "2090-01-01T00:00:00.000Z";
const watch = { transaction_hash: "A".repeat(64), expectation: {
  invoice_id: "synthetic-pilot", destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", expected_amount: "1", asset: { kind: "xrp" },
} };
let dir, servers;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "protect-pilot-")); servers = []; });
afterEach(async () => {
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

function file(name, data, mode = 0o600) {
  const path = join(dir, name);
  writeFileSync(path, typeof data === "string" ? data : JSON.stringify(data), { mode });
  return path;
}

function access(institution, credentials, limit = 250) {
  return { institution, requestsPerMinute: limit, keys: Object.entries(credentials).map(([role, secret]) => ({
    id: `${role}-fixture`, role, digest: accessDigest(institution, secret), expiresAt,
  })) };
}

async function register(server) {
  servers.push(server);
  await once(server, "listening");
  return typeof server.address() === "string" ? "" : `http://127.0.0.1:${server.address().port}`;
}

function request(origin, path, { secret, body, headers = {} } = {}) {
  return fetch(`${origin}${path}`, { method: body === undefined ? "GET" : "POST", headers: {
    ...(secret ? { authorization: `Bearer ${secret}` } : {}),
    ...(typeof body === "object" ? { "content-type": "application/json" } : {}), ...headers,
  }, ...(body === undefined ? {} : { body: typeof body === "object" ? JSON.stringify(body) : body }) });
}

it("binds credentials to one institution and enforces scope, expiry, and quota", () => {
  const signer = token();
  const config = access("one", { signer }, 1);
  const primary = loadApiAccess(config);
  const wrongInstitution = loadApiAccess({ ...config, institution: "two" });
  expect(wrongInstitution.authorize(`Bearer ${signer}`, "check").status).toBe(401);
  expect(primary.authorize(`Bearer ${signer}`, "assess").status).toBe(403);
  expect(primary.authorize(`Bearer ${signer}`, "check", Date.parse(expiresAt)).status).toBe(401);
  expect(primary.authorize(`Bearer ${signer}`, "check")).toMatchObject({ status: 200, id: "signer-fixture", institution: "one" });
  expect(primary.authorize(`Bearer ${signer}`, "check")).toMatchObject({ status: 429, retryAfter: 60 });
  expect(() => loadApiAccess({ ...config, keys: [...config.keys, ...config.keys] })).toThrow(/duplicate/);
});

it("keeps monitor stores and credentials isolated and creates watches idempotently across concurrent calls", async () => {
  const credentials = { monitor_operator: token(), monitor_reader: token(), analyst: token() };
  const other = { monitor_operator: token() };
  function monitor(institution, keys) {
    const dbDir = join(dir, institution);
    mkdirSync(dbDir, { mode: 0o700 });
    const config = file(`${institution}-monitor.json`, { tenant: institution, database: join(dbDir, "monitor.sqlite"), networkId: 1,
      xrpl: ["https://a.invalid/", "https://b.invalid/"], evidenceKeyId: `${institution}-fixture`,
      evidenceKeyFile: file(`${institution}-monitor.key`, randomBytes(32).toString("hex")) });
    return startMonitorApi(file(`${institution}-api.json`, { listen: { host: "127.0.0.1", port: 0 }, monitorConfig: config, scopedAccess: access(institution, keys) }));
  }
  const first = await register(monitor("first", credentials));
  const second = await register(monitor("second", other));
  const path = "/v1/protect/monitor/watches";
  const headers = { "idempotency-key": "pilot-watch-fixture-01" };
  const create = (body, secret = credentials.monitor_operator) => request(first, path, { secret, body, headers });
  expect((await create(watch, credentials.monitor_reader)).status).toBe(403);
  expect((await request(first, path, { secret: credentials.analyst })).status).toBe(403);
  expect((await request(first, path, { headers: { "x-institution": "first" } })).status).toBe(401);
  expect((await create({ ...watch, webhookUrl: "https://receiver.invalid/" })).status).toBe(400);
  const responses = await Promise.all(Array.from({ length: 5 }, () => create(watch)));
  const [{ id }, ...duplicates] = await Promise.all(responses.map(response => response.json()));
  expect(id).toMatch(/^[a-f0-9-]{36}$/);
  expect(duplicates).toEqual(Array(4).fill({ id }));
  expect((await create({ ...watch, interval_seconds: 120 })).status).toBe(409);
  const operations = "/v1/protect/monitor/operations";
  expect((await request(first, operations, { secret: credentials.analyst })).status).toBe(403);
  expect((await request(second, operations, { secret: credentials.monitor_reader })).status).toBe(401);
  const summary = await (await request(first, operations, { secret: credentials.monitor_reader })).json();
  expect(summary).toMatchObject({ watches: { active: 1, overdue: 0 }, notifications: { pending: 0, dead: 0 } });
  expect(JSON.stringify(summary)).not.toContain(id);
  const history = `${path}/${id}/history`;
  expect((await request(first, history, { secret: credentials.monitor_reader })).status).toBe(200);
  expect((await request(second, history, { secret: credentials.monitor_reader, headers: { "x-institution": "first" } })).status).toBe(401);
  expect((await request(second, history, { secret: other.monitor_operator })).status).toBe(404);
  expect((await request(first, `${path}/${id}/pause`, { secret: credentials.monitor_reader, body: {} })).status).toBe(403);
  expect(await (await request(first, `${path}/${id}/pause`, { secret: credentials.monitor_operator, body: {} })).json()).toEqual({ id, state: "paused" });
  expect(await (await request(first, path, { secret: credentials.monitor_reader })).json()).toMatchObject({ watches: [{ id, state: "paused" }] });
});

it("issues verifier-compatible managed hybrid evidence and withholds signer approvals during a synthetic replay", async () => {
  const institution = "shadow-fixture";
  const credentials = { analyst: token(), assurance: token(), signer: token(), monitor_operator: token() };
  const ed = generateKeyPairSync("ed25519"), ml = generateKeyPairSync("ml-dsa-65");
  const coSigner = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const callback = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicPem = key => key.export({ type: "spki", format: "pem" });
  const socketPath = join(dir, "fixture.sock");
  const calls = [];
  let brokerBehavior = "normal";
  await register(createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const envelope = JSON.parse(Buffer.concat(chunks));
    const message = Buffer.from(envelope.message, "base64url");
    calls.push({ path: req.url, institution: envelope.institution, purpose: envelope.purpose, size: message.length, key: envelope.keyPairRef });
    if (brokerBehavior === "timeout") return;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ed25519: sign(null, message, ed.privateKey).toString("base64url"),
      mlDsa65: sign(null, brokerBehavior === "wrong-message" ? Buffer.from("wrong") : message, ml.privateKey).toString("base64url") }));
  }).listen(socketPath));
  const auditKey = randomBytes(32);
  vi.stubEnv("PROTECT_SCOPED_PILOT_AUDIT", auditKey.toString("hex"));
  const auditLog = join(dir, "pilot-audit.jsonl");
  const config = {
    listen: { host: "127.0.0.1", port: 0 }, shadowOnly: true, check: { enabled: true }, scopedAccess: access(institution, credentials),
    policy: new URL("./policy.example.json", import.meta.url).pathname, auditLog,
    auditEncryption: { context: institution, keyId: "shadow", keyEnv: "PROTECT_SCOPED_PILOT_AUDIT" }, passportMode: "hybrid-required",
    managedEvidenceSigner: { socketPath, institution, keyPairRef: "fixture-pair", timeoutMs: 500,
      ed25519PublicKey: file("evidence-ed.pem", publicPem(ed.publicKey)), mlDsa65PublicKey: file("evidence-ml.pem", publicPem(ml.publicKey)) },
    cosignerPublicKey: file("cosigner.pem", publicPem(coSigner.publicKey)),
    handlerPrivateKey: file("callback.pem", callback.privateKey.export({ type: "pkcs8", format: "pem" })),
  };
  expect(() => start(file("wrong-context.json", { ...config, auditEncryption: { ...config.auditEncryption, context: "other" } }))).toThrow(/institution-bound/);
  expect(() => start(file("bad-signer.json", { ...config, managedEvidenceSigner: { ...config.managedEvidenceSigner, institution: "other" } }))).toThrow(/matching institution/);
  const configPath = file("guard.json", config);
  const origin = await register(start(configPath));
  const diagnose = "/v1/protect/diagnose", assess = "/v1/protect/quantum/assess";
  const post = (path, secret, body = {}) => request(origin, path, { secret, body });
  expect((await post(diagnose, credentials.assurance)).status).toBe(403);
  expect((await post(assess, credentials.analyst)).status).toBe(403);
  expect((await post(diagnose, credentials.monitor_operator)).status).toBe(403);
  expect((await post(diagnose)).status).toBe(401);
  const advisory = await (await post(diagnose, credentials.analyst)).json();
  const publicKeys = { ed25519: ed.publicKey, mlDsa65: ml.publicKey };
  expect(advisory).toMatchObject({ authorizationGranted: false, passportStatus: "signed" });
  expect(verifyHybridPassport(advisory.passport, publicKeys)).toBe(true);
  const inventory = { inventoryId: "pilot", assets: [{ assetId: "receiver", purpose: "transport" }] };
  const { hybridEvidence, ...report } = await (await post(assess, credentials.assurance, inventory)).json();
  expect(verifyHybridEvidence("quantum-assurance", report, hybridEvidence, publicKeys)).toBe(true);
  expect(calls).toEqual([
    { path: "/v1/hybrid-sign", institution, purpose: "protection-passport-v2", size: expect.any(Number), key: "fixture-pair" },
    { path: "/v1/hybrid-sign", institution, purpose: "quantum-assurance", size: 64, key: "fixture-pair" },
  ]);
  brokerBehavior = "wrong-message";
  const failed = await post(assess, credentials.assurance, inventory);
  expect(failed.status).toBe(503);
  expect(await failed.json()).toMatchObject({ authorizationGranted: false });
  brokerBehavior = "timeout";
  expect((await post(diagnose, credentials.analyst)).status).toBe(503);
  expect(await (await post("/v1/check", credentials.signer)).json()).toEqual({ action: "RETRY", shadowOnly: true, authorizationGranted: false });
  const replay = (path, payload) => request(origin, path, { body: signJwt(payload, coSigner.privateKey) });
  const cfg = await replay("/v2/config_change_sign_request", { requestId: "configuration-fixture", type: "ADD_USER" });
  expect(verifyJwt(await cfg.text(), callback.publicKey)).toMatchObject({ action: "REJECT" });
  for (let batch = 0; batch < 10; batch++) {
    await Promise.all(Array.from({ length: 10 }, async (_, index) => {
      const requestId = `synthetic-${batch}-${index}`;
      const response = await replay("/v2/tx_sign_request", { requestId, asset: index % 2 ? "XRP" : "ETH", operation: "RAW" });
      expect(verifyJwt(await response.text(), callback.publicKey)).toEqual({ action: "RETRY", requestId });
    }));
  }
  const audit = readFileSync(auditLog, "utf8");
  const keys = new Map([["shadow", auditKey]]);
  expect(inspectEncryptedAudit(audit, keys, institution).count).toBeGreaterThan(100);
  expect(audit).not.toContain("analyst-fixture");
  brokerBehavior = "normal";
  const { stdout } = await promisify(execFile)(process.execPath,
    [fileURLToPath(new URL("./audit-tool.ts", import.meta.url)), "attest", configPath], { timeout: 3000 });
  const attestation = JSON.parse(stdout);
  expect(verifyHybridEvidence("audit-checkpoint", attestation.checkpoint, attestation.hybridEvidence, publicKeys)).toBe(true);
  expect(attestation.checkpoint).toEqual(inspectEncryptedAudit(audit, keys, institution));
  expect(() => inspectEncryptedAudit("", keys, institution, attestation.checkpoint)).toThrow(/shorter/);

  const directory = join(dir, "archive");
  mkdirSync(directory);
  const archive = { directory, keys: [{ status: "active", ed25519PublicKey: config.managedEvidenceSigner.ed25519PublicKey,
    mlDsa65PublicKey: config.managedEvidenceSigner.mlDsa65PublicKey }] };
  const archivedConfig = { ...config, auditEncryption: { ...config.auditEncryption, checkpointArchive: archive } };
  const invoke = (tool, ...args) => promisify(execFile)(process.execPath,
    [fileURLToPath(new URL(tool, import.meta.url)), ...args], { timeout: 3000 });
  const brokerCheck = JSON.parse((await invoke("./broker-check.ts", configPath)).stdout);
  expect(verifyHybridEvidence("quantum-assurance", brokerCheck.report, brokerCheck.hybridEvidence, publicKeys)).toBe(true);
  expect(verifyHybridPassport(brokerCheck.passport, publicKeys)).toBe(true);
  expect(brokerCheck.passport.receipt.requestId).toBe(brokerCheck.report.inventoryId);
  expect(brokerCheck.passport.assessedAction).toBe("REJECT");
  brokerBehavior = "wrong-message";
  await expect(invoke("./broker-check.ts", configPath)).rejects.toThrow();
  brokerBehavior = "normal";
  await expect(invoke("./broker-check.ts", file("enforcing.json", { ...config, shadowOnly: false }))).rejects.toThrow();
  const publisherPath = file("publisher.json", { context: institution, archive });
  const archivedConfigPath = file("guard-with-archive.json", archivedConfig);
  const extension = await invoke("./audit-tool.ts", "attest-extension", archivedConfigPath);
  const publication = await invoke("./checkpoint-tool.ts", "publish", publisherPath, file("extension.json", extension.stdout));
  expect(JSON.parse(publication.stdout)).toEqual(attestation.checkpoint);
  await expect(invoke("./audit-tool.ts", "attest-extension", archivedConfigPath)).rejects.toThrow();
  const restoredConfig = file("guard-with-deleted-audit.json", { ...archivedConfig, auditLog: join(dir, "missing.jsonl") });
  expect(() => start(restoredConfig)).toThrow(/shorter than its external checkpoint/);
  rmSync(directory, { recursive: true });
  expect(() => start(archivedConfigPath)).toThrow(/ENOENT/);
}, 15_000);
