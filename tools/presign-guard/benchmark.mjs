import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { Agent, createServer, request } from "node:https";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import { initializeMonitorInbox, monitorInbox } from "./monitor-inbox.ts";
import { MonitorStore } from "./monitor-store.ts";
import { monitorTick, webhookSender } from "./monitor.ts";
import { parseReconciliation } from "./reconcile.ts";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { encryptEvidence, decryptEvidence } from "./evidence-encryption.ts";
import { localHybridEvidenceSigner, signHybridEvidence, verifyHybridEvidence } from "./hybrid-passport.ts";
import { recoverRead } from "./rapid-response.ts";
import { start } from "./server.ts";

const dir = mkdtempSync(join(tmpdir(), "protect-bench-"));
const ed = generateKeyPairSync("ed25519"), pq = generateKeyPairSync("ml-dsa-65");
const publicKeys = { ed25519: ed.publicKey, mlDsa65: pq.publicKey };
const signer = localHybridEvidenceSigner({ ed25519: ed.privateKey, mlDsa65: pq.privateKey }, publicKeys);
const auditKey = randomBytes(32);
const token = randomBytes(32).toString("hex");
const assessment = { inventoryId: "benchmark-synthetic", assets: [
  { assetId: "edge", purpose: "transport", algorithm: "rsa", dataLifetimeYears: 8,
    tls: { minimumVersion: "TLSv1.3", keyExchangeGroups: ["X25519MLKEM768"] } },
] };
const payload = JSON.stringify(assessment);
const prefix = "PROTECT_BENCHMARK_";
process.env[prefix + "AUDIT"] = auditKey.toString("hex");
process.env[prefix + "ASSURANCE"] = token;
let server, agent;

function percentile(samples, percent) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(sorted.length * percent) - 1].toFixed(3));
}

async function timed(count, action) {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const before = performance.now();
    await action();
    samples.push(performance.now() - before);
  }
  return { samples: count, p50: percentile(samples, 0.5), p95: percentile(samples, 0.95), p99: percentile(samples, 0.99) };
}

async function notificationLatency(cert, key) {
  const trust = getCACertificates("default");
  const webhookKey = randomBytes(32);
  const inboxPath = join(dir, "inbox.sqlite");
  const inboxSettings = { sender: "synthetic", networkId: 1,
    webhookKey, evidenceKey: randomBytes(32), keyId: "receiver" };
  initializeMonitorInbox(inboxPath, inboxSettings);
  const inbox = monitorInbox(inboxPath, inboxSettings);
  const receiver = createServer({ cert, key }, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.writeHead(inbox.accept(Buffer.concat(chunks), req.headers["x-noshashi-timestamp"], req.headers["x-noshashi-signature"]));
    res.end();
  });
  let store;
  try {
    setDefaultCACertificates([cert.toString()]);
    receiver.listen(0, "127.0.0.1");
    await once(receiver, "listening");
    const endpoint = "https://127.0.0.1:" + receiver.address().port + "/event";
    store = new MonitorStore(join(dir, "watches.sqlite"), { tenant: "synthetic", networkId: 1,
      key: randomBytes(32), keyId: "monitor", endpoint });
    const payment = parseReconciliation({ transaction_hash: "A".repeat(64), expectation: { invoice_id: "synthetic",
      destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", expected_amount: "1", asset: { kind: "xrp" } } });
    const worker = {
      observe: async () => ({ status: "UNRESOLVED", findings: ["RPC_EVIDENCE_CONFLICT"],
        observationHash: null, ledgerHash: null, receiptHash: null }),
      deliver: webhookSender(endpoint, webhookKey),
    };
    return await timed(100, async () => {
      const now = Date.now();
      const id = store.add(payment, 3600000, now + 7200000, "all", now);
      await monitorTick(store, worker);
      const [entry] = store.history(id);
      if (entry?.delivery?.state !== "delivered" || inbox.read(entry.event.id)?.subscriptionId !== id) {
        throw new Error("Notification did not reach the durable receiver");
      }
    });
  } finally {
    store?.close();
    if (receiver.listening) await new Promise(resolve => receiver.close(resolve));
    inbox.close();
    setDefaultCACertificates(trust);
  }
}

try {
  const certPath = join(dir, "cert.pem"), keyPath = join(dir, "tls.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
    "-nodes", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
    "-days", "1", "-keyout", keyPath, "-out", certPath], { stdio: "ignore" });
  const privatePath = (name, key) => {
    const path = join(dir, name + ".pem");
    writeFileSync(path, key.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
    return path;
  };
  const configPath = join(dir, "guard.json");
  writeFileSync(configPath, JSON.stringify({
    listen: { host: "127.0.0.1", port: 0 },
    tls: { cert: certPath, key: keyPath, mode: "hybrid-required" },
    auditLog: join(dir, "audit.jsonl"),
    auditEncryption: { keyEnv: prefix + "AUDIT", keyId: "bench", context: "synthetic" },
    policy: new URL("./policy.example.json", import.meta.url).pathname,
    passportMode: "hybrid-required",
    passportPrivateKey: privatePath("classical-evidence", ed.privateKey),
    passportMlDsaPrivateKey: privatePath("pq-evidence", pq.privateKey),
    check: { enabled: true },
    quantumAssurance: { tokenEnv: prefix + "ASSURANCE", requestsPerMinute: 500 },
  }));
  const bootStart = performance.now();
  server = start(configPath);
  await once(server, "listening");
  const bootMs = performance.now() - bootStart;
  const port = server.address().port;
  const cert = readFileSync(certPath);
  const connection = { ca: cert, servername: "localhost", minVersion: "TLSv1.3", ecdhCurve: "X25519MLKEM768" };
  agent = new Agent({ ...connection, keepAlive: true, maxSockets: 8, maxCachedSessions: 0 });
  const invoke = (body, pooled = true) => new Promise((resolve, reject) => {
    const req = request({ ...connection, hostname: "127.0.0.1", port, agent: pooled ? agent : false,
      path: body ? "/v1/protect/quantum/assess" : "/healthz", method: body ? "POST" : "GET",
      headers: body ? { authorization: `Bearer ${token}`, "content-type": "application/json",
        "content-length": Buffer.byteLength(body) } : undefined,
    }, res => {
      res.resume();
      res.once("end", () => res.statusCode === 200 ? resolve() : reject(new Error(`Unexpected HTTP ${res.statusCode}`)));
    });
    req.once("error", reject);
    req.setTimeout(4_000, () => req.destroy(new Error("Benchmark timed out")));
    req.end(body);
  });
  const cold = await timed(1, () => invoke(payload, false));
  for (let i = 0; i < 10; i++) await invoke(payload);
  const warm = await timed(100, () => invoke(payload));
  const handshake = await timed(40, () => invoke(undefined, false));
  const batchStart = performance.now();
  for (let i = 0; i < 15; i++) await Promise.all(Array.from({ length: 8 }, () => invoke(payload)));
  const batchMs = performance.now() - batchStart;
  const proof = await signHybridEvidence("quantum-assurance", assessment, signer);
  const wrapped = encryptEvidence(assessment, auditKey, "bench", "synthetic");
  const result = {
    runtime: { node: process.version, openssl: process.versions.openssl, arch: process.arch,
      cpus: cpus().length, cpu: cpus()[0]?.model, rssMiB: Math.round(process.memoryUsage().rss / 1048576) },
    milliseconds: {
      listenStartup: Number(bootMs.toFixed(3)), firstAssessment: cold.p50, warmAssessment: warm,
      hybridHandshakeAndHealth: handshake,
      hybridSignIncludingSelfVerification: await timed(150, () => signHybridEvidence("quantum-assurance", assessment, signer)),
      hybridVerification: await timed(150, () => {
        if (!verifyHybridEvidence("quantum-assurance", assessment, proof, publicKeys)) throw new Error("Invalid benchmark proof");
      }),
      encrypt: await timed(150, () => encryptEvidence(assessment, auditKey, "bench", "synthetic")),
      decrypt: await timed(150, () => decryptEvidence(wrapped, auditKey, "bench", "synthetic")),
      syntheticWatchToDurableHttpsInbox: await notificationLatency(cert, readFileSync(keyPath)),
      immediateErrorFailover: await timed(100, () => recoverRead("ledger", ["first", "second"], async endpoint => {
        if (endpoint === "first") throw new Error("synthetic failure");
        return { validated: true };
      }, reply => reply.validated, { budgetMs: 1000, attemptMs: 250 })),
    },
    requestsPerSecondAtConcurrency8: Number((120_000 / batchMs).toFixed(1)),
  };
  console.log(JSON.stringify(result, null, 2));
} finally {
  agent?.destroy();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
}
