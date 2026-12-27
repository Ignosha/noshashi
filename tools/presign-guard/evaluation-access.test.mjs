import { generateKeyPairSync, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { chmodSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { evaluationAccess, initializeEvaluation, issueEvaluation, listEvaluations, revokeEvaluation } from "./evaluation-access.ts";
import { start } from "./server.ts";
import { inspectEncryptedAudit } from "./audit-chain.ts";
import { sandboxExample } from "./sandbox.ts";

let root, config, servers;
const options = { scope: "diagnose", hours: 1, rpm: 2, budget: 3 };
const read = name => readFileSync(join(root, name), "utf8");
const issue = (name, limits = options) => issueEvaluation(config, join(root, name), limits);
const auth = name => "Bearer " + read(name);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "protect-credentials-"));
  config = { database: join(root, "registry.sqlite"), institution: "synthetic" };
  servers = [];
  initializeEvaluation(config);
});
afterEach(async () => {
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

it("preserves expiry, spent budget and live throttling across atomic rotation and restarts", () => {
  const guard = evaluationAccess(config);
  const { id } = issue("first");
  const [{ issued, expires }] = listEvaluations(config);
  expect(guard.authorize(auth("first"), "diagnose", issued - 1).status).toBe(401);
  expect(guard.authorize(auth("first"), "assess").status).toBe(403);
  expect(guard.authorize(auth("first"), "diagnose").status).toBe(200);
  expect(() => issue("first", { replace: id })).toThrow();
  expect(guard.authorize(auth("first"), "diagnose").status).toBe(200);
  const second = issue("second", { replace: id });
  expect(() => issue("third", { replace: id })).toThrow();
  expect(guard.authorize(auth("first"), "diagnose").status).toBe(401);
  const restarted = evaluationAccess(config);
  expect(restarted.authorize(auth("second"), "diagnose").status).toBe(429);
  expect(restarted.authorize(auth("second"), "diagnose", expires).status).toBe(401);
  expect(restarted.authorize(auth("second"), "diagnose", expires - 2).status).toBe(200);
  expect(restarted.authorize(auth("second"), "diagnose", expires - 1).status).toBe(403);
  expect(listEvaluations(config).find(entry => entry.id === second.id)).toMatchObject({ total: 3, expires });
  revokeEvaluation(config, second.id);
  revokeEvaluation(config, second.id);
  expect(guard.authorize(auth("second"), "diagnose").status).toBe(401);
});

it("restricts issuance, keeps tokens out of operator output and refuses unsafe or foreign files", () => {
  for (const change of [{ scope: "check" }, { scope: "monitor:write" }, { hours: 169 }, { rpm: 61 }, { budget: 0 }]) {
    expect(() => issue("invalid", { ...options, ...change })).toThrow();
  }
  const cli = (...args) => execFileSync(process.execPath, ["tools/presign-guard/evaluation-cli.ts", config.database,
    config.institution, ...args], { encoding: "utf8" });
  const result = cli("issue", "assess", "1", "5", "10", join(root, "token"));
  const token = read("token");
  expect(token).toMatch(/^nshp_[A-Za-z0-9_-]{43}$/);
  expect(statSync(join(root, "token")).mode & 0o777).toBe(0o600);
  expect(result + cli("list") + read("registry.sqlite")).not.toContain(token);
  expect(() => evaluationAccess({ ...config, institution: "other" })).toThrow(/mismatch/);
  expect(() => initializeEvaluation(config)).toThrow();
  cli("revoke", JSON.parse(result).id);
  expect(evaluationAccess(config).authorize(auth("token"), "assess").status).toBe(401);
  chmodSync(config.database, 0o644);
  expect(() => evaluationAccess(config)).toThrow(/Private/);
});

it("serves only shadow evaluations, revokes without restart and fails closed during registry loss", async () => {
  const key = randomBytes(32);
  vi.stubEnv("EVALUATION_TEST_AUDIT", key.toString("hex"));
  const write = (name, text) => {
    const path = join(root, name);
    writeFileSync(path, text, { mode: 0o600 });
    return path;
  };
  const privateKey = algorithm => write(algorithm, generateKeyPairSync(algorithm).privateKey.export({ format: "pem", type: "pkcs8" }));
  const settings = {
    listen: { host: "127.0.0.1", port: 0 }, check: { enabled: true }, shadowOnly: true, evaluationAccess: config,
    auditLog: join(root, "audit"), auditEncryption: { context: config.institution, keyId: "fixture", keyEnv: "EVALUATION_TEST_AUDIT" },
    passportMode: "hybrid-required", passportPrivateKey: privateKey("ed25519"), passportMlDsaPrivateKey: privateKey("ml-dsa-65"),
    policy: new URL("./policy.example.json", import.meta.url).pathname,
  };
  for (const change of [{ shadowOnly: false }, { passportMode: "classical" }, { scopedAccess: {} }, { cosignerPublicKey: "x" }]) {
    expect(() => start(write("invalid.json", JSON.stringify({ ...settings, ...change })))).toThrow(/dedicated hybrid shadow/);
  }
  const server = start(write("guard.json", JSON.stringify(settings)));
  servers.push(server);
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const post = (endpoint, name, body) => fetch(origin + endpoint, { method: "POST",
    headers: { authorization: auth(name), "content-type": "application/json", "x-role": "signer" }, body: JSON.stringify(body) });
  const diagnose = "/v1/protect/diagnose", assess = "/v1/protect/quantum/assess";
  const { input } = await sandboxExample("missing-tag");
  const inventory = (await sandboxExample("inventory")).input;
  const { id } = issue("analyst");
  issue("inventory", { ...options, scope: "assess" });
  expect((await post("/v1/check", "analyst", input)).status).toBe(403);
  expect((await post(assess, "analyst", inventory)).status).toBe(403);
  expect((await post(diagnose, "inventory", input)).status).toBe(403);
  const report = await post(diagnose, "analyst", input);
  expect(await report.json()).toMatchObject({ assessedAction: "RETRY", authorizationGranted: false, passportStatus: "signed" });
  revokeEvaluation(config, id);
  expect((await post(diagnose, "analyst", input)).status).toBe(401);
  const responses = await Promise.all(Array.from({ length: 5 }, () => post(assess, "inventory", inventory)));
  expect(responses.map(r => r.status).sort()).toEqual([200, 200, 429, 429, 429]);
  expect(inspectEncryptedAudit(read("audit"), new Map([["fixture", key]]), config.institution).count).toBe(3);
  renameSync(config.database, config.database + ".offline");
  expect((await fetch(origin + "/readyz")).status).toBe(503);
  expect((await post(assess, "inventory", inventory)).status).toBe(503);
  renameSync(config.database + ".offline", config.database);
  expect((await fetch(origin + "/readyz")).status).toBe(200);
  expect((await post(diagnose, "analyst", input)).status).toBe(401);
  issue("replacement", { ...options, scope: "assess" });
  rmSync(settings.auditLog);
  expect((await fetch(origin + "/readyz")).status).toBe(503);
  expect((await post(assess, "replacement", inventory)).status).toBe(503);
  expect(() => read("audit")).toThrow(/ENOENT/);
  expect((await fetch(origin + "/healthz")).status).toBe(200);
});
