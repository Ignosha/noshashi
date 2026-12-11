import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createPublicKey, generateKeyPairSync, randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const fixturePath = "/etc/noshashi";
const tokenName = "PROTECT_SMOKE_ASSURANCE_TOKEN";
const guardTokenName = "PROTECT_SMOKE_GUARD_TOKEN";
const encryptionName = "PROTECT_SMOKE_AUDIT_KEY";
const auditPath = "/data/protect.jsonl";
const auditContext = "synthetic-container-smoke";
const hybridGroup = "X25519MLKEM768";

function runDocker(args, options) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 30_000, ...options });
}

function runSmoke(image) {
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
    const result = runDocker(["exec", "-i", container, "node", "--input-type=module", "-", "--probe"], { input: source });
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

async function probe() {
  const { verifyHybridEvidence } = await import("./tools/presign-guard/hybrid-passport.ts");
  const { decryptEvidence } = await import("./tools/presign-guard/evidence-encryption.ts");
  const { inspectEncryptedAudit } = await import("./tools/presign-guard/audit-chain.ts");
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
  assert.equal(verifyHybridEvidence("quantum-assurance", report, hybridEvidence, {
    ed25519: createPublicKey(readFileSync(`${fixturePath}/ed25519.pub`)),
    mlDsa65: createPublicKey(readFileSync(`${fixturePath}/ml-dsa-65.pub`)),
  }), true);

  const audit = readFileSync(auditPath, "utf8");
  const key = Buffer.from(process.env[encryptionName], "hex");
  assert.equal(inspectEncryptedAudit(audit, new Map([["smoke", key]]), auditContext).count, 2);
  const last = JSON.parse(audit.trimEnd().split("\n").at(-1));
  assert.equal(last.algorithm, "AES-256-GCM");
  assert.equal(decryptEvidence(last, key, "smoke", auditContext).receiptHash, report.receiptHash);

  const monitorConfig = "/data/monitor.json";
  const monitorKey = "/data/monitor.key";
  const monitorWatch = "/data/monitor-watch.json";
  writeFileSync(monitorKey, randomBytes(32).toString("hex"), { mode: 0o600 });
  writeFileSync(monitorConfig, JSON.stringify({ tenant: "synthetic-smoke", database: "/data/monitor.sqlite", networkId: 1,
    xrpl: ["https://one.invalid/", "https://two.invalid/"], evidenceKeyId: "smoke-monitor", evidenceKeyFile: monitorKey }));
  writeFileSync(monitorWatch, JSON.stringify({ transaction_hash: "A".repeat(64), expectation: { invoice_id: "synthetic",
    destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", expected_amount: "1", asset: { kind: "xrp" } } }));
  const monitor = (...args) => JSON.parse(execFileSync(process.execPath, ["tools/presign-guard/monitor-cli.ts", monitorConfig, ...args],
    { encoding: "utf8", timeout: 5000 }));
  const { id } = monitor("add", monitorWatch);
  const [watch] = monitor("list");
  assert.equal(watch.id, id);
  assert.equal(watch.notify, "off");
  assert.equal(watch.state, "active");
  console.log("Nonroot offline container passed hybrid TLS, scoped authentication, hybrid signature verification, encrypted audit readback and monitoring persistence.");
}

if (process.argv[2] === "--probe") await probe();
else runSmoke(process.argv[2]);
