import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { getCACertificates } from "node:tls";

const fixturePath = "/etc/noshashi";
const tokenName = "PROTECT_SMOKE_ASSURANCE_TOKEN";
const guardTokenName = "PROTECT_SMOKE_GUARD_TOKEN";
const encryptionName = "PROTECT_SMOKE_AUDIT_KEY";
const auditPath = "/data/protect.jsonl";
const auditContext = "synthetic-container-smoke";
const archiveContext = "synthetic-independent-archive";
const hybridGroup = "X25519MLKEM768";

function runDocker(args, options) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 30_000, ...options });
}

async function runSmoke(image, minimal) {
  assert.ok(image && !image.startsWith("-"), "Pass a locally built Protect image");
  const scratch = mkdtempSync(join(tmpdir(), "protect-docker-smoke-"));
  const fixture = join(scratch, "fixture");
  let container;

  try {
    // The private parent restricts host access. Only the synthetic fixture is mounted.
    mkdirSync(fixture, { mode: 0o755 });
    chmodSync(fixture, 0o755);
    function fixtureFile(name, data) {
      const path = join(fixture, name);
      writeFileSync(path, data);
      chmodSync(path, 0o444);
    }

    for (const algorithm of ["ed25519", "ml-dsa-65"]) {
      const { privateKey, publicKey } = generateKeyPairSync(algorithm);
      fixtureFile(`${algorithm}.key`, privateKey.export({ type: "pkcs8", format: "pem" }));
      fixtureFile(`${algorithm}.pub`, publicKey.export({ type: "spki", format: "pem" }));
    }

    const { auditGenesis } = await import("./audit-chain.ts");
    const { checkpointArchive, checkpointExtension } = await import("./checkpoint-archive.ts");
    const { localHybridEvidenceSigner, signHybridEvidence } = await import("./hybrid-passport.ts");
    const pem = (algorithm, kind) => readFileSync(join(fixture, `${algorithm}.${kind}`));
    const signer = localHybridEvidenceSigner({ ed25519: createPrivateKey(pem("ed25519", "key")), mlDsa65: createPrivateKey(pem("ml-dsa-65", "key")) },
      { ed25519: createPublicKey(pem("ed25519", "pub")), mlDsa65: createPublicKey(pem("ml-dsa-65", "pub")) });
    const archiveDirectory = join(fixture, "archive");
    mkdirSync(archiveDirectory, { mode: 0o755 });
    const previous = auditGenesis(archiveContext);
    const checkpoint = { ...previous, count: 1, headHash: "c".repeat(64) };
    const extension = checkpointExtension(previous, checkpoint);
    const hybridEvidence = await signHybridEvidence("audit-checkpoint-extension", extension, signer);
    checkpointArchive({ directory: archiveDirectory, keys: [{ status: "active", ed25519PublicKey: join(fixture, "ed25519.pub"),
      mlDsa65PublicKey: join(fixture, "ml-dsa-65.pub") }] }, archiveContext).publish({ extension, hybridEvidence });
    chmodSync(join(archiveDirectory, "000000000001.json"), 0o444);

    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-days", "1",
      "-keyout", join(fixture, "tls.key"), "-out", join(fixture, "tls.crt")], { stdio: "ignore", timeout: 10_000 });
    chmodSync(join(fixture, "tls.key"), 0o444);
    chmodSync(join(fixture, "tls.crt"), 0o444);
    copyFileSync(new URL("./policy.example.json", import.meta.url), join(fixture, "policy.json"));
    chmodSync(join(fixture, "policy.json"), 0o444);
    fixtureFile("guard.json", JSON.stringify({
      listen: { host: "127.0.0.1", port: 8443 },
      tls: { cert: `${fixturePath}/tls.crt`, key: `${fixturePath}/tls.key`, mode: "hybrid-required" },
      policy: `${fixturePath}/policy.json`,
      auditLog: auditPath,
      auditEncryption: { keyEnv: encryptionName, keyId: "smoke", context: auditContext },
      check: { enabled: true, tokenEnv: guardTokenName },
      passportMode: "hybrid-required",
      passportPrivateKey: `${fixturePath}/ed25519.key`,
      passportMlDsaPrivateKey: `${fixturePath}/ml-dsa-65.key`,
      quantumAssurance: { tokenEnv: tokenName },
      stellarSettlement: { network: "stellar-testnet", horizonUrls: ["https://127.0.0.1:64510/", "https://127.0.0.2:64510/"] },
    }));

    const secrets = Object.fromEntries([tokenName, guardTokenName, encryptionName]
      .map((name) => [name, randomBytes(32).toString("hex")]));
    container = runDocker([
      "run", "--detach", "--pull", "never", "--network", "none", "--read-only",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--tmpfs", "/data:rw,nosuid,noexec,nodev,uid=1000,gid=1000,mode=0700",
      "--mount", `type=bind,src=${fixture},dst=${fixturePath},readonly`,
      ...Object.keys(secrets).flatMap((name) => ["--env", name]),
      image,
    ], { env: { ...process.env, ...secrets } }).trim();
    const source = readFileSync(new URL(import.meta.url), "utf8");
    const probeArgs = minimal ? ["--probe", "--minimal"] : ["--probe"];
    const result = runDocker(["exec", "-i", container, "node", "--input-type=module", "-", ...probeArgs], { input: source });
    process.stdout.write(result);
  } catch (error) {
    if (container) {
      try { process.stderr.write(runDocker(["logs", "--tail", "25", container], { stdio: ["ignore", "pipe", "pipe"] })); }
      catch { /* The original failure is the actionable error. */ }
    }
    throw error;
  } finally {
    try {
      if (container) runDocker(["rm", "--force", container]);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
}

async function probe(minimal) {
  const { verifyHybridEvidence } = await import("./tools/presign-guard/hybrid-passport.ts");
  const { decryptEvidence } = await import("./tools/presign-guard/evidence-encryption.ts");
  const { inspectEncryptedAudit } = await import("./tools/presign-guard/audit-chain.ts");
  const { checkpointArchive } = await import("./tools/presign-guard/checkpoint-archive.ts");
  const { start } = await import("./tools/presign-guard/server.ts");
  const ca = readFileSync(`${fixturePath}/tls.crt`);

  function call(path, { token, body, group = hybridGroup } = {}) {
    return new Promise((resolve, reject) => {
      const req = request({
        hostname: "127.0.0.1", servername: "localhost", port: 8443, path, ca,
        ecdhCurve: group, minVersion: "TLSv1.3", maxVersion: "TLSv1.3", agent: false,
        method: body ? "POST" : "GET",
        headers: body ? { authorization: `Bearer ${token}`, "content-type": "application/json" } : undefined,
      }, (response) => {
        const protocol = response.socket.getProtocol();
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { text += chunk; });
        response.once("error", reject);
        response.once("end", () => resolve({ status: response.statusCode, protocol, text }));
      });
      req.once("error", reject);
      req.setTimeout(2_000, () => req.destroy(new Error("Container request timed out")));
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  assert.equal(process.getuid(), 1000, "The image must run as its nonroot node user");
  assert.match(readFileSync("/proc/1/status", "utf8"), /^Uid:\s+1000\s+1000\s+1000\s+1000$/m);
  for (const path of ["/usr/local/bin/npm", "/usr/local/bin/npx", "/usr/local/bin/yarn", "/usr/local/bin/corepack", "/usr/local/lib/node_modules/npm"]) {
    assert.equal(existsSync(path), false, `Expected build-only tool to be absent from the runtime: ${path}`);
  }
  assert.ok(getCACertificates("default").length, "The Node runtime must have default TLS trust roots");
  assert.equal(existsSync("/opt/noshashi/node_modules/react"), false, "Website packages must not ship in Guard");
  assert.equal(existsSync("/opt/noshashi/node_modules/@supabase/supabase-js"), false, "Unneeded client packages must not ship in Guard");
  if (minimal) {
    assert.equal(process.env.LANG, "C.UTF-8");
    assert.equal(process.env.LC_ALL, "C.UTF-8");
    assert.equal(process.env.NLSPATH, "");
    assert.equal(process.env.LOCPATH, "");
    assert.match(readFileSync("/etc/ssl/certs/ca-certificates.crt", "utf8"), /-----BEGIN CERTIFICATE-----/);
    for (const path of ["/bin/sh", "/bin/bash", "/usr/bin/apt", "/usr/bin/dpkg"]) {
      assert.equal(existsSync(path), false, `Expected operating system tool to be absent from the minimal runtime: ${path}`);
    }
  }

  const startupDeadline = Date.now() + 10_000;
  let ready;
  for (;;) {
    try { ready = await call("/readyz"); break; }
    catch (error) {
      if (error.code !== "ECONNREFUSED" || Date.now() >= startupDeadline) throw error;
      await delay(100);
    }
  }
  assert.deepEqual(ready, { status: 200, protocol: "TLSv1.3", text: "ready" });
  await assert.rejects(call("/readyz", { group: "X25519" }), /handshake failure/i);

  const body = { inventoryId: "container-fixture", assets: [{ assetId: "edge", purpose: "transport" }] };
  const route = "/v1/protect/quantum/assess";
  assert.equal((await call(route, { token: process.env[guardTokenName], body })).status, 401);
  const response = await call(route, { token: process.env[tokenName], body });
  assert.equal(response.status, 200);
  const { hybridEvidence, ...report } = JSON.parse(response.text);
  assert.equal(report.authorizationGranted, false);
  const evidenceKeys = {
    ed25519: createPublicKey(readFileSync(`${fixturePath}/ed25519.pub`)),
    mlDsa65: createPublicKey(readFileSync(`${fixturePath}/ml-dsa-65.pub`)),
  };
  assert.equal(verifyHybridEvidence("quantum-assurance", report, hybridEvidence, evidenceKeys), true);

  const audit = readFileSync(auditPath, "utf8");
  const key = Buffer.from(process.env[encryptionName], "hex");
  assert.equal(inspectEncryptedAudit(audit, new Map([["smoke", key]]), auditContext).count, 2);
  const last = JSON.parse(audit.trimEnd().split("\n").at(-1));
  assert.equal(last.algorithm, "AES-256-GCM");
  assert.equal(decryptEvidence(last, key, "smoke", auditContext).receiptHash, report.receiptHash);

  const intent = { destination: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", asset: "XLM", amount: "1" };
  const settlement = { ...intent, operationId: String((100n << 32n) + (1n << 12n) + 1n), transactionHash: "a".repeat(64) };
  for (const [path, body, purpose] of [
    ["/v1/protect/stellar/preflight", intent, "stellar-preflight"],
    ["/v1/protect/stellar/reconcile", settlement, "stellar-settlement-reconciliation"],
  ]) {
    const stellar = await call(path, { token: process.env[guardTokenName], body });
    assert.equal(stellar.status, 200);
    const { hybridEvidence: stellarProof, ...stellarReport } = JSON.parse(stellar.text);
    assert.equal(stellarReport.status, "UNRESOLVED");
    assert.equal(stellarReport.authorizationGranted, false);
    assert.deepEqual(stellarReport.findings, ["STELLAR_HORIZON_UNAVAILABLE"]);
    assert.equal(verifyHybridEvidence(purpose, stellarReport, stellarProof, evidenceKeys), true);
  }

  const archive = { directory: `${fixturePath}/archive`, keys: [{ status: "active", ed25519PublicKey: `${fixturePath}/ed25519.pub`,
    mlDsa65PublicKey: `${fixturePath}/ml-dsa-65.pub` }] };
  const archivedHead = checkpointArchive(archive, archiveContext).latest();
  assert.equal(archivedHead.count, 1);
  assert.throws(() => writeFileSync(`${fixturePath}/archive/probe`, "synthetic", { flag: "wx" }), { code: /^(EROFS|EACCES)$/ });
  const deletedAuditConfig = "/data/deleted-audit-guard.json";
  const original = JSON.parse(readFileSync(`${fixturePath}/guard.json`, "utf8"));
  writeFileSync(deletedAuditConfig, JSON.stringify({ ...original, auditLog: "/data/missing-audit.jsonl",
    auditEncryption: { ...original.auditEncryption, context: archiveContext, checkpointArchive: archive } }), { mode: 0o600 });
  assert.throws(() => start(deletedAuditConfig), /shorter than its external checkpoint/);

  const monitorConfig = "/data/monitor.json";
  const monitorKey = "/data/monitor.key";
  const monitorWatch = "/data/monitor-watch.json";
  writeFileSync(monitorKey, randomBytes(32).toString("hex"), { mode: 0o600 });
  writeFileSync(monitorConfig, JSON.stringify({ tenant: "synthetic-smoke", database: "/data/monitor.sqlite", networkId: 1,
    xrpl: ["https://one.invalid/", "https://two.invalid/"], evidenceKeyId: "smoke-monitor", evidenceKeyFile: monitorKey }));
  writeFileSync(monitorWatch, JSON.stringify({ transaction_hash: "A".repeat(64), expectation: { invoice_id: "synthetic",
    destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", expected_amount: "1", asset: { kind: "xrp" } } }));
  const monitorAt = (config, ...args) => JSON.parse(execFileSync(process.execPath, ["tools/presign-guard/monitor-cli.ts", config, ...args],
    { encoding: "utf8", timeout: 5000 }));
  const monitor = (...args) => monitorAt(monitorConfig, ...args);
  const { id } = monitor("add", monitorWatch);
  const [watch] = monitor("list");
  assert.equal(watch.id, id);
  assert.equal(watch.notify, "off");
  assert.equal(watch.state, "active");
  const stellarConfig = "/data/stellar-monitor.json", stellarWatch = "/data/stellar-watch.json", stellarKey = "/data/stellar.key";
  writeFileSync(stellarKey, randomBytes(32).toString("hex"), { mode: 0o600 });
  writeFileSync(stellarConfig, JSON.stringify({ tenant: "synthetic-smoke", database: "/data/stellar.sqlite", stellarSettlement: original.stellarSettlement,
    evidenceKeyId: "smoke-stellar", evidenceKeyFile: stellarKey }), { mode: 0o600 });
  writeFileSync(stellarWatch, JSON.stringify({ invoice_id: "synthetic", stellar: settlement }), { mode: 0o600 });
  const stellarWatchId = monitorAt(stellarConfig, "add", stellarWatch).id;
  assert.deepEqual(monitorAt(stellarConfig, "tick"), { checks: 1, changes: 1, attempted: 0 });
  const [stellarEvent] = monitorAt(stellarConfig, "history", stellarWatchId);
  assert.equal(stellarEvent.event.networkId, "stellar-testnet");
  assert.equal(stellarEvent.event.status, "UNRESOLVED");
  console.log("Nonroot offline container passed hybrid TLS, scoped authentication, hybrid signatures, Stellar preflight, settlement and watch outage handling, encrypted audit readback, read-only checkpoint recovery, and monitoring persistence.");
}

const [target, option, ...extra] = process.argv.slice(2);
assert.ok(!extra.length && (option === undefined || option === "--minimal"), "Only --minimal is supported as an option");
if (target === "--probe") await probe(option === "--minimal");
else await runSmoke(target, option === "--minimal");
