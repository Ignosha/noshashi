import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { once } from "node:events";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createHttps, request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { auditGenesis, inspectEncryptedAudit, loadAuditKeys } from "./audit-chain.ts";
import { checkpointArchive, checkpointExtension } from "./checkpoint-archive.ts";
import { localHybridEvidenceSigner, signHybridEvidence } from "./hybrid-passport.ts";
import { initializeEvaluation, issueEvaluation } from "./evaluation-access.ts";
import { createManagedClient } from "./managed-client.ts";
import { canonical, sha256 } from "./guard.ts";
import { startManaged } from "./managed-guard.ts";
import { sandboxExample } from "./sandbox.ts";
import { start } from "./server.ts";

const root = mkdtempSync(join(tmpdir(), "nsh-mtls-"));
const path = name => join(root, name);
const write = (name, text) => {
  writeFileSync(path(name), text, { mode: 0o600 });
  return path(name);
};
function identity(name) {
  const key = path(name + ".key"), cert = path(name + ".pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
    "-nodes", "-subj", "/CN=" + name, "-addext", "subjectAltName=IP:127.0.0.1",
    "-addext", "basicConstraints=critical,CA:TRUE", "-days", "1", "-keyout", key, "-out", cert], { stdio: "ignore" });
  chmodSync(key, 0o600);
  return { key, cert };
}
const servers = new Set();
async function listen(server) {
  servers.add(server);
  await once(server, "listening");
  return server.address().port;
}
async function stop(server) {
  await new Promise(resolve => server.close(resolve));
  servers.delete(server);
}
afterEach(async () => {
  await Promise.all([...servers].map(stop));
  rmSync(root, { recursive: true, force: true });
});

it("gates a private shadow service on mTLS, a verified broker, pinned audit history and a single writer", async () => {
  const institution = "fixture", socketPath = path("broker.sock");
  const ed = generateKeyPairSync("ed25519"), pq = generateKeyPairSync("ml-dsa-65");
  const keys = { ed25519PublicKey: write("ed.pem", ed.publicKey.export({ type: "spki", format: "pem" })),
    mlDsa65PublicKey: write("pq.pem", pq.publicKey.export({ type: "spki", format: "pem" })) };
  let corrupt = true;
  const broker = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const message = Buffer.from(JSON.parse(body).message, "base64url");
    res.end(JSON.stringify({ ed25519: sign(null, message, ed.privateKey).toString("base64url"),
      mlDsa65: sign(null, corrupt ? Buffer.from("wrong") : message, pq.privateKey).toString("base64url") }));
  });
  await listen(broker.listen(socketPath));
  const access = { institution, database: path("access.sqlite") };
  initializeEvaluation(access);
  issueEvaluation(access, path("token"), { scope: "assess", hours: 1, rpm: 5, budget: 5 });
  const client = identity("client"), server = identity("server"), foreign = identity("foreign");
  const tls = { ...server, clientCa: client.cert, mode: "hybrid-required" };
  const directory = path("archive");
  mkdirSync(directory);
  const archive = { directory, keys: [{ status: "active", ...keys }], minimumCheckpoint: auditGenesis(institution) };
  const keyFile = write("aes", randomBytes(32).toString("hex"));
  const audit = { context: institution, keyId: "first", keyFile, checkpointArchive: archive };
  const template = JSON.parse(readFileSync(new URL("./managed.example.json", import.meta.url)));
  const config = { ...template, listen: { host: "127.0.0.1", port: 0 }, check: { enabled: true }, tls,
    shadowOnly: true, evaluationAccess: access, passportMode: "hybrid-required",
    managedEvidenceSigner: { institution, keyPairRef: "mock", socketPath, ...keys },
    policy: new URL("./policy.example.json", import.meta.url).pathname, auditLog: path("events"), auditEncryption: audit };
  const file = change => write("guard.json", JSON.stringify({ ...config, ...change }));
  expect(() => start(file())).toThrow(/dedicated profile/);
  for (const change of [{ shadowOnly: false }, { tls: { ...tls, clientCa: undefined } }, { tls: { ...tls, mode: "standard" } },
    { auditEncryption: { ...audit, keyEnv: "TEST" } }, { auditEncryption: { ...audit, checkpointArchive: { ...archive, minimumCheckpoint: undefined } } },
    { managedEvidenceSigner: undefined }, { servers: ["https://a.invalid", "https://a.invalid:443"], noshashiApi: "https://api.invalid" }]) {
    await expect(startManaged(file(change))).rejects.toThrow();
  }
  const configPath = file();
  await expect(startManaged(configPath)).rejects.toThrow(/signing failed/i);
  corrupt = false;
  chmodSync(keyFile, 0o644);
  await expect(startManaged(configPath)).rejects.toThrow(/permissions/);
  chmodSync(keyFile, 0o600);
  symlinkSync(keyFile, path("linked"));
  expect(() => loadAuditKeys({ ...audit, keyFile: path("linked") })).toThrow();
  const instance = await startManaged(configPath);
  let port = await listen(instance);
  await expect(startManaged(configPath)).rejects.toThrow(/writer/);
  const payload = JSON.stringify((await sandboxExample("inventory")).input);
  function call(pair = client, curve = "X25519MLKEM768", token) {
    return new Promise((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, ca: readFileSync(server.cert), agent: false,
        ...(pair && { cert: readFileSync(pair.cert), key: readFileSync(pair.key) }),
        ecdhCurve: curve, method: token ? "POST" : "GET", path: token ? "/v1/protect/quantum/assess" : "/readyz",
        headers: token ? { authorization: "Bearer " + token, "content-type": "application/json" } : {} },
      res => { res.resume(); resolve(res.statusCode); });
      req.on("error", reject);
      req.end(token ? payload : undefined);
    });
  }
  expect(await call()).toBe(200);
  await expect(call(null)).rejects.toThrow();
  await expect(call(foreign)).rejects.toThrow();
  await expect(call(client, "X25519")).rejects.toThrow();
  expect(await call(client, undefined, "invalid")).toBe(401);
  expect(await call(client, undefined, readFileSync(path("token"), "utf8"))).toBe(200);
  issueEvaluation(access, path("diagnose"), { scope: "diagnose", hours: 1, rpm: 5, budget: 5 });
  const clientOptions = {
    baseUrl: "https://127.0.0.1:" + port, ca: readFileSync(server.cert), cert: readFileSync(client.cert), key: readFileSync(client.key),
    policyHash: sha256(readFileSync(config.policy, "utf8")), revoked: new Set(),
    pairs: [{ status: "active", keys: { ed25519: ed.publicKey, mlDsa65: pq.publicKey } }],
    guardToken: readFileSync(path("diagnose"), "utf8"), assuranceToken: readFileSync(path("token"), "utf8"),
  };
  const sdk = createManagedClient(clientOptions);
  const settlementInput = { transaction_hash: "1".repeat(64), expected_signing_hash: "2".repeat(64),
    expectation: { source: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", destination: "rrpNnNLKrartuEqfJGpqyDwPj1AFPg9vn1",
      invoice_id: "synthetic", expected_amount: "1", asset: { kind: "xrp" } } };
  await expect(createManagedClient({ ...clientOptions, analystToken: clientOptions.guardToken })
    .reconcile(settlementInput)).rejects.toMatchObject({ status: 403 });
  await expect(sdk.reconcile({ ...settlementInput, expected_signing_hash: undefined })).rejects.toThrow(/binding/);
  const adviceInput = (await sandboxExample("missing-tag")).input;
  const passport = await sdk.diagnose(adviceInput);
  expect(passport).toMatchObject({ assessedAction: "RETRY", authorizationGranted: false });
  const intent = { schema: "noshashi.protect.xrpl-intent/1", payment: adviceInput.tx_json, id: "fixture" };
  const bound = await sdk.diagnoseIntent(intent);
  expect(bound.receipt.requestId).toBe(sha256(canonical(intent)));
  expect(bound.authorizationGranted).toBe(false);
  const assessment = await sdk.assess(JSON.parse(payload));
  expect(assessment.readiness).toBe("ASSESSMENT_ONLY");
  await expect(createManagedClient({ ...clientOptions, policyHash: "f".repeat(64) }).diagnose(adviceInput)).rejects.toThrow(/mismatched/);
  await expect(createManagedClient({ ...clientOptions, assuranceToken: clientOptions.guardToken }).assess(JSON.parse(payload))).rejects.toMatchObject({ status: 403 });
  // A valid prior response is still wrong for a different request.
  const signer = localHybridEvidenceSigner({ ed25519: ed.privateKey, mlDsa65: pq.privateKey },
    { ed25519: ed.publicKey, mlDsa65: pq.publicKey });
  const { parseReconciliation, reconcilePayment } = await import("./reconcile.ts");
  const held = await reconcilePayment(parseReconciliation(settlementInput), [], AbortSignal.timeout(2000));
  const heldResponse = { ...held, hybridEvidence: await signHybridEvidence("settlement-reconciliation", held, signer) };
  const replay = createHttps({ cert: readFileSync(server.cert), key: readFileSync(server.key),
    ca: readFileSync(client.cert), requestCert: true, rejectUnauthorized: true,
    minVersion: "TLSv1.3", ecdhCurve: "X25519MLKEM768" }, (req, res) => {
    req.resume();
    res.end(JSON.stringify(req.url.endsWith("/diagnose") ? { passport } : req.url.endsWith("/reconcile") ? heldResponse : assessment));
  });
  const malicious = createManagedClient({ ...clientOptions, analystToken: clientOptions.guardToken, baseUrl: "https://127.0.0.1:" + await listen(replay.listen(0, "127.0.0.1")) });
  await expect(malicious.diagnose(adviceInput)).rejects.toThrow(/mismatched/);
  await expect(malicious.assess({ ...JSON.parse(payload), inventoryId: "unrelated" })).rejects.toThrow(/mismatched/);
  expect(await malicious.reconcile(settlementInput)).toMatchObject({ status: "UNRESOLVED", authorizationGranted: false });
  await expect(malicious.reconcile({ ...settlementInput, expected_signing_hash: "3".repeat(64) })).rejects.toThrow(/mismatched/);
  await stop(replay);
  clientOptions.revoked.add(passport.keyIds.mlDsa65);
  await expect(sdk.assess(JSON.parse(payload))).rejects.toThrow(/Untrusted/);
  await expect(sdk.diagnose(adviceInput)).rejects.toThrow(/Untrusted/);
  const head = inspectEncryptedAudit(readFileSync(config.auditLog, "utf8"), loadAuditKeys(audit), institution);
  expect(head.count).toBe(7);
  renameSync(directory, path("offline"));
  expect(await call()).toBe(503);
  renameSync(path("offline"), directory);
  await stop(instance);
  await expect(startManaged(file({ auditEncryption: { ...audit, checkpointArchive: { ...archive, minimumCheckpoint: head } } }))).rejects.toThrow(/pinned minimum/);
  port = await listen(await startManaged(file()));
  expect(await call()).toBe(200);
  const extension = checkpointExtension(archive.minimumCheckpoint, head);
  checkpointArchive(archive, institution).publish({ extension,
    hybridEvidence: await signHybridEvidence("audit-checkpoint-extension", extension, signer) });
  expect(await call()).toBe(200);
  const generation = join(directory, "000000000001.json");
  renameSync(generation, path("deleted"));
  expect(await call()).toBe(503);
  renameSync(path("deleted"), generation);
  expect(await call()).toBe(200);
  await stop(broker);
  expect(await call()).toBe(503);
});
