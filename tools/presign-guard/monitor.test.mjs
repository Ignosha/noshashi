import { execFile, execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initializeMonitorInbox, monitorInbox } from "./monitor-inbox.ts";
import { monitorBackup } from "./monitor-backup.ts";
import { configureMonitor, parseWatch } from "./monitor-config.ts";
import { MonitorStore } from "./monitor-store.ts";
import { ledgerObserver, monitorTick, operatorEndpoint, signedWebhook, verifyMonitorWebhook, webhookSender } from "./monitor.ts";
import { parseReconciliation } from "./reconcile.ts";

const time = 1_800_000_000_000;
const webhookKey = Buffer.alloc(32, 7);
const config = { tenant: "synthetic", networkId: 1, endpoint: "https://receive.invalid/", key: Buffer.alloc(32, 8), keyId: "fixture" };
const destination = "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh";
const source = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const input = { transaction_hash: "A".repeat(64), expectation: {
  invoice_id: "synthetic-private-invoice", destination, source, expected_amount: "1", asset: { kind: "xrp" },
} };
const payment = parseReconciliation(input);
const match = { status: "MATCHED", findings: ["EXACT_LEDGER_MATCH"], ledgerHash: "B".repeat(64),
  observationHash: "1".repeat(64), receiptHash: "2".repeat(64) };
const conflict = { status: "UNRESOLVED", findings: ["RPC_EVIDENCE_CONFLICT"], ledgerHash: null, observationHash: null, receiptHash: null };
let dir, path, stores;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "protect-monitor-"));
  path = join(dir, "monitor.sqlite");
  stores = new Set();
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const store of stores) store.close();
  rmSync(dir, { recursive: true, force: true });
});

function open(settings = config) {
  const store = new MonitorStore(path, settings);
  stores.add(store);
  return store;
}

function add(store, notify = "all", expiry = time + 300_000) {
  return store.add(payment, 15_000, expiry, notify, time);
}

it("persists ciphertext, event transitions and an opt-in outbox across restarts", async () => {
  const store = open();
  const id = add(store);
  let now = time;
  const deliver = vi.fn(async () => "accepted");
  const observe = vi.fn().mockResolvedValueOnce(match).mockResolvedValueOnce({ ...match, receiptHash: "3".repeat(64) })
    .mockResolvedValueOnce(conflict).mockResolvedValueOnce(match);
  const worker = { observe, deliver, clock: () => now };
  expect(await monitorTick(store, worker)).toEqual({ checks: 1, changes: 1, attempted: 1 });
  now += 15_000;
  expect(await monitorTick(store, worker)).toEqual({ checks: 1, changes: 0, attempted: 0 });
  for (const name of readdirSync(dir)) {
    const bytes = readFileSync(join(dir, name));
    expect(bytes.includes(input.expectation.invoice_id)).toBe(false);
    expect(bytes.includes(payment.hash)).toBe(false);
    expect(bytes.includes(destination)).toBe(false);
    expect(bytes.includes(match.ledgerHash)).toBe(false);
  }
  store.close();
  stores.delete(store);
  const reopened = open();
  now += 15_000;
  await monitorTick(reopened, worker);
  now += 15_000;
  await monitorTick(reopened, worker);
  const history = reopened.history(id);
  expect(history.map(row => row.event.status)).toEqual(["MATCHED", "UNRESOLVED", "MATCHED"]);
  expect(history.map(row => row.event.severity)).toEqual(["info", "review", "info"]);
  expect(new Set(history.map(row => row.event.id)).size).toBe(3);
  expect(history.every(row => row.delivery.state === "delivered")).toBe(true);
});

it("rejects another tenant, network, endpoint or storage key against an existing database", () => {
  open();
  for (const settings of [ { tenant: "other" }, { networkId: 0 }, { endpoint: "https://other.invalid/" }, { key: webhookKey } ]) {
    expect(() => open({ ...config, ...settings })).toThrow();
  }
});

it("leases checks to one worker and rejects a stale completion after recovery or pause", () => {
  const first = open(), second = open();
  const id = add(first);
  const stale = first.claimCheck(time);
  expect(second.claimCheck(time + 10_000)).toBeNull();
  const recovered = second.claimCheck(time + 30_000);
  expect(first.finishCheck(stale, match, time + 30_001)).toBeNull();
  second.setPaused(id, true, time + 30_002);
  expect(second.finishCheck(recovered, match, time + 30_003)).toBeNull();
  expect(first.claimCheck(time + 60_000)).toBeNull();
  second.setPaused(id, false, time + 60_000);
  const claim = first.claimCheck(time + 60_000);
  expect(first.finishCheck(claim, match, time + 60_001)).toMatchObject({ status: "MATCHED" });
  expect(first.claimCheck(time + 300_000)).toBeNull();
  expect(first.history(id)).toHaveLength(1);
});

it("retries the same ID after a worker crash, stops after five attempts and retains the dead letter", () => {
  const first = open(), second = open();
  const id = add(first);
  const event = first.finishCheck(first.claimCheck(time), match, time);
  const crashed = first.claimDelivery(time);
  expect(crashed.event.id).toBe(event.id);
  expect(second.claimDelivery(time + 20_000)).toBeNull();
  let now = time + 30_000;
  for (let attempt = 2; attempt <= 5; attempt++) {
    const retry = second.claimDelivery(now);
    expect(retry.row.attempts).toBe(attempt);
    expect(retry.event.id).toBe(event.id);
    first.finishDelivery(crashed, "accepted", now);
    second.finishDelivery(retry, "http_503", now);
    const delay = 15_000 * 2 ** (attempt - 1);
    expect(first.claimDelivery(now + delay - 1)).toBeNull();
    now += delay;
  }
  expect(first.claimDelivery(now + 1_000_000)).toBeNull();
  expect(first.deadLetters()).toEqual([{ event_id: event.id, subscription_id: id, attempts: 5, last_result: "http_503" }]);
});

it("retains a dead letter when the final delivery attempt has an unknown outcome", () => {
  const store = open();
  add(store);
  const event = store.finishCheck(store.claimCheck(time), match, time);
  let now = time;
  for (let attempt = 1; attempt <= 4; attempt++) {
    store.finishDelivery(store.claimDelivery(now), "http_503", now);
    now += 15_000 * 2 ** (attempt - 1);
  }
  expect(store.claimDelivery(now).event.id).toBe(event.id);
  expect(store.claimDelivery(now + 30_000)).toBeNull();
  expect(store.deadLetters()).toEqual([expect.objectContaining({ event_id: event.id, attempts: 5, last_result: "attempt_outcome_unknown" })]);
});

it("defaults delivery off and honors a minimum severity and a paused queue", () => {
  const store = open();
  const quiet = add(store, "off");
  const review = add(store, "review");
  for (let index = 0; index < 2; index++) store.finishCheck(store.claimCheck(time), match, time);
  expect(store.claimDelivery(time)).toBeNull();
  for (let index = 0; index < 2; index++) store.finishCheck(store.claimCheck(time + 15_000), conflict, time + 15_000);
  store.setPaused(review, true, time + 15_000);
  expect(store.claimDelivery(time + 15_000)).toBeNull();
  store.setPaused(review, false, time + 15_000);
  expect(store.claimDelivery(time + 15_000).event.subscriptionId).toBe(review);
  expect(store.history(quiet).every(row => row.delivery === null)).toBe(true);
});

it("rejects altered bytes, keys, versions and stale signed webhook timestamps", () => {
  const store = open();
  add(store);
  const event = store.finishCheck(store.claimCheck(time), match, time);
  const { body, headers } = signedWebhook(event, webhookKey, time);
  const timestamp = headers["x-noshashi-timestamp"], signature = headers["x-noshashi-signature"];
  const verify = (bytes, key, ts, sig, now) => verifyMonitorWebhook(bytes, key, ts, sig, now);
  expect(verify(body, webhookKey, timestamp, signature, time)).toBe(true);
  expect(verify(Buffer.from(body.toString().replace(event.id, "other-id")), webhookKey, timestamp, signature, time)).toBe(false);
  expect(verify(body, config.key, timestamp, signature, time)).toBe(false);
  expect(verify(body, webhookKey, "1800000001", signature, time)).toBe(false);
  expect(verify(body, webhookKey, timestamp, signature.replace("v1=", "v0="), time)).toBe(false);
  expect(verify(body, webhookKey, timestamp, signature, time + 301_000)).toBe(false);
});

it("sends signed bytes over trusted HTTPS, lets the receiver deduplicate, and refuses redirects", async () => {
  const key = join(dir, "key.pem"), cert = join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
    "-subj", "/CN=local receiver", "-addext", "subjectAltName=IP:127.0.0.1", "-days", "1", "-keyout", key, "-out", cert], { stdio: "ignore" });
  const hits = [];
  const inbox = new DatabaseSync(join(dir, "inbox.sqlite"));
  inbox.exec("CREATE TABLE received (id TEXT PRIMARY KEY); CREATE TABLE actions (id TEXT NOT NULL);");
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const verified = verifyMonitorWebhook(body, webhookKey, request.headers["x-noshashi-timestamp"],
      request.headers["x-noshashi-signature"], time);
    hits.push({ path: request.url, verified });
    if (verified && request.url === "/event") {
      const { id } = JSON.parse(body);
      inbox.exec("BEGIN IMMEDIATE");
      if (inbox.prepare("INSERT INTO received VALUES (?) ON CONFLICT(id) DO NOTHING").run(id).changes) {
        inbox.prepare("INSERT INTO actions VALUES (?)").run(id);
      }
      inbox.exec("COMMIT");
    }
    if (request.url === "/redirect") response.writeHead(307, { location: "/unexpected" });
    else response.writeHead(verified ? 204 : 401);
    response.end();
  }).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const code = `import { webhookSender } from ${JSON.stringify(new URL("./monitor.ts", import.meta.url).href)};
      for (const path of ["/event", "/event", "/redirect"]) console.log(await webhookSender(process.argv[1] + path,
        Buffer.alloc(32, 7), () => ${time})({id: "synthetic"}, AbortSignal.timeout(2000)));`;
    const result = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", code, `https://127.0.0.1:${server.address().port}`],
      { env: { ...process.env, NODE_EXTRA_CA_CERTS: cert }, timeout: 4000 });
    expect(result.stdout.trim().split("\n")).toEqual(["accepted", "accepted", "http_307"]);
    expect(hits).toEqual([{ path: "/event", verified: true }, { path: "/event", verified: true }, { path: "/redirect", verified: true }]);
    expect(inbox.prepare("SELECT id FROM actions").all()).toEqual([{ id: "synthetic" }]);
  } finally {
    await new Promise(resolve => server.close(resolve));
    inbox.close();
  }
});

it("requires the configured network before reconciling and holds on conflicting or unavailable ledger evidence", async () => {
  const servers = ["https://a.invalid", "https://b.invalid"];
  const observe = ledgerObserver(servers, 1);
  const bound = { ...input, expected_signing_hash: "B".repeat(64), expectation: { ...input.expectation, source } };
  expect(parseWatch(bound, 0).payment.expectedSigningHash).toBe(bound.expected_signing_hash);
  expect(() => parseWatch(bound, 1)).toThrow();
  const signal = AbortSignal.timeout(3_000);
  let network = 0, amount = "1000000", otherAmount = "1000000", outage = false;
  const rpc = vi.fn(async (url, options) => {
    const { method } = JSON.parse(options.body);
    if (outage) throw new Error("Synthetic outage");
    return new Response(JSON.stringify({ result: method === "server_info" ? { info: { network_id: network } } : {
      hash: payment.hash, ledger_hash: match.ledgerHash, ledger_index: 100, validated: true, TransactionType: "Payment",
      Account: source, Destination: destination, meta: { TransactionResult: "tesSUCCESS", delivered_amount: url === servers[1] ? amount : otherAmount },
    } }));
  });
  vi.stubGlobal("fetch", rpc);
  expect(await observe(payment, signal)).toMatchObject({ status: "UNRESOLVED", findings: ["XRPL_NETWORK_UNCONFIRMED"] });
  expect(rpc).toHaveBeenCalledTimes(2);
  network = 1;
  expect(await observe(payment, signal)).toMatchObject({ status: "MATCHED", ledgerHash: match.ledgerHash });
  amount = "999999";
  expect(await observe(payment, signal)).toMatchObject({ ...conflict, receiptHash: expect.stringMatching(/^[a-f0-9]{64}$/) });
  otherAmount = amount;
  expect(await observe(payment, signal)).toMatchObject({ status: "EXCEPTION", findings: ["UNDERPAYMENT"] });
  outage = true;
  expect(await observe(payment, signal)).toMatchObject({ status: "UNRESOLVED", findings: ["XRPL_NETWORK_UNAVAILABLE"] });
  for (const [, options] of rpc.mock.calls) {
    expect(options.body).not.toContain(input.expectation.invoice_id);
    expect(options.redirect).toBe("error");
  }
});

it("requires operator-owned configuration and private files at the CLI boundary", () => {
  const configFile = join(dir, "monitor.json"), secret = join(dir, "key.hex"), request = join(dir, "request.json");
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL("./monitor-cli.ts", import.meta.url)), configFile, ...args], { encoding: "utf8" });
  writeFileSync(secret, config.key.toString("hex"), { mode: 0o600 });
  writeFileSync(configFile, JSON.stringify({ tenant: config.tenant, networkId: 1, database: path,
    xrpl: ["https://a.invalid", "https://b.invalid"], evidenceKeyId: config.keyId, evidenceKeyFile: secret }));
  writeFileSync(request, JSON.stringify({ ...input, webhookUrl: "https://receiver.invalid/" }));
  expect(run("add", request)).toMatchObject({ status: 1, stderr: expect.stringContaining("Expected an object") });
  writeFileSync(request, JSON.stringify({ ...input, notify: "all" }));
  expect(run("add", request)).toMatchObject({ status: 1, stderr: expect.stringContaining("requires a configured receiver") });
  writeFileSync(request, JSON.stringify(input));
  expect(run("add", request).status).toBe(0);
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(JSON.parse(run("list").stdout)).toEqual([expect.objectContaining({ notify: "off", state: "active" })]);
  chmodSync(secret, 0o644);
  expect(run("list")).toMatchObject({ status: 1, stderr: expect.stringContaining("require private permissions") });
  chmodSync(configFile, 0o666);
  expect(run("list")).toMatchObject({ status: 1, stderr: expect.stringContaining("writable only by root or the service user") });
  expect(() => operatorEndpoint("http://receiver.invalid")).toThrow();
  expect(() => operatorEndpoint("https://user:secret@receiver.invalid")).toThrow();
});

it("restores an authenticated online backup with its outbox, investigation, and retry history", async () => {
  const settings = join(dir, "config.json");
  const evidenceKeyFile = join(dir, "evidence.key"), secretFile = join(dir, "receiver.key");
  const source = join(dir, "backup.sqlite"), restored = join(dir, "restore.sqlite");
  writeFileSync(evidenceKeyFile, config.key.toString("hex"), { mode: 0o600 });
  writeFileSync(secretFile, webhookKey.toString("hex"), { mode: 0o600 });
  writeFileSync(settings, JSON.stringify({ tenant: config.tenant, database: path, networkId: 1, evidenceKeyFile,
    evidenceKeyId: config.keyId, xrpl: ["https://a.invalid/", "https://b.invalid/"],
    webhook: { endpoint: config.endpoint, secretFile } }), { mode: 0o600 });
  const { store } = configureMonitor(settings);
  stores.add(store);
  const request = { credentialId: "reader", key: "fixture-unique-request" };
  const id = store.add(payment, 15000, time + 300000, "all", time, request);
  const event = store.finishCheck(store.claimCheck(time), match, time);
  const opened = store.openRecovery({ kind: "missing_deposit", watchIds: [id] }, time, request);
  store.updateRecovery(opened.id, { action: "review", revision: 1 }, time, { ...request, key: "review" });
  expect(store.operations(time + 30000)).toMatchObject({ watches: { active: 1, overdue: 1 }, notifications: { pending: 1, dead: 0 } });
  const summary = await monitorBackup(settings, source);
  expect(summary).toMatchObject({ watches: 1, events: 1, revisions: 2, deliveries: [{ state: "pending", count: 1 }] });
  expect(statSync(source).mode & 0o777).toBe(0o600);
  expect(readFileSync(source).includes(destination)).toBe(false);
  await expect(monitorBackup(settings, source)).rejects.toThrow(/EEXIST/);
  await expect(monitorBackup(settings, restored, { source, sha256: "0".repeat(64) })).rejects.toThrow(/digest/);
  const restore = { source, sha256: summary.sha256 };
  writeFileSync(evidenceKeyFile, webhookKey.toString("hex"));
  await expect(monitorBackup(settings, restored, restore)).rejects.toThrow();
  writeFileSync(evidenceKeyFile, config.key.toString("hex"));
  expect(await monitorBackup(settings, restored, restore)).toEqual(summary);
  const copy = new MonitorStore(restored, config);
  stores.add(copy);
  expect(copy.add(payment, 15000, time + 300000, "all", time, request)).toBe(id);
  expect(copy.recoveryHistory(opened.id)).toEqual(store.recoveryHistory(opened.id));
  expect(copy.claimDelivery(time).event).toEqual(event);
  const tamper = new DatabaseSync(path);
  tamper.exec("UPDATE events SET payload='{}'");
  tamper.close();
  await expect(monitorBackup(settings, join(dir, "damaged.sqlite"))).rejects.toThrow();
  expect(readdirSync(dir)).not.toContain("damaged.sqlite");
});

it("durably accepts signed notifications once across restarts and rejects conflicting identities", () => {
  const store = open();
  add(store);
  const event = store.finishCheck(store.claimCheck(time), conflict, time);
  const file = join(dir, "receiver.sqlite");
  const sender = { sender: "institution-a", networkId: 1, webhookKey, evidenceKey: Buffer.alloc(32, 9), keyId: "receiver" };
  expect(() => monitorInbox(file, sender)).toThrow();
  initializeMonitorInbox(file, sender);
  expect(() => initializeMonitorInbox(file, sender)).toThrow();
  let receiver = monitorInbox(file, sender);
  const deliver = (message, now = time, key = webhookKey) => {
    const { body, headers } = signedWebhook(message, key, time);
    return receiver.accept(body, headers["x-noshashi-timestamp"], headers["x-noshashi-signature"], now);
  };
  expect(deliver(event, time, config.key)).toBe(401);
  expect(deliver(event, time + 301000)).toBe(401);
  expect(deliver(event, NaN)).toBe(401);
  expect(deliver({ ...event, observedAt: time + 1000 })).toBe(400);
  expect(deliver({ ...event, status: "MATCHED", severity: "info", findings: ["EXACT_LEDGER_MATCH"] })).toBe(400);
  expect(deliver({ ...event, authorizationGranted: true })).toBe(400);
  expect(deliver({ ...event, findings: ["EXACT_LEDGER_MATCH"] })).toBe(400);
  expect(deliver({ ...event, severity: "info" })).toBe(400);
  expect(deliver({ ...event, networkId: 0 })).toBe(400);
  expect(deliver(event)).toBe(201);
  receiver.close();
  expect(readFileSync(file).includes("RPC_EVIDENCE_CONFLICT")).toBe(false);
  expect(() => monitorInbox(file, { ...sender, sender: "institution-b" })).toThrow();
  receiver = monitorInbox(file, sender);
  try {
    expect(deliver(event)).toBe(200);
    expect(deliver({ ...event, findings: ["CHANGED"] })).toBe(409);
    expect(receiver.read(event.id)).toEqual(event);
  } finally { receiver.close(); }
  const damaged = new DatabaseSync(file);
  damaged.exec("DROP TABLE inbox");
  damaged.close();
  expect(() => monitorInbox(file, sender)).toThrow();
  expect(() => initializeMonitorInbox(file, sender)).toThrow();
  rmSync(file);
  expect(() => monitorInbox(file, sender)).toThrow();
  expect(readdirSync(dir)).not.toContain("receiver.sqlite");
});

it("rejects a fully-qualified alias of the same XRPL host when configuring a monitor", () => {
  const settings = join(dir, "same-host.json");
  const evidenceKeyFile = join(dir, "evidence.key");
  writeFileSync(evidenceKeyFile, config.key.toString("hex"), { mode: 0o600 });
  writeFileSync(settings, JSON.stringify({ tenant: config.tenant, database: path, networkId: 1, evidenceKeyFile,
    evidenceKeyId: config.keyId, xrpl: ["https://a.invalid/", "https://a.invalid.:8443/"] }), { mode: 0o600 });
  expect(() => configureMonitor(settings)).toThrow(/distinct XRPL hostnames/);
});

it("does not deliver a signed notification if TLS certificate verification was disabled", async () => {
  const store = open();
  add(store);
  const event = store.finishCheck(store.claimCheck(time), match, time);
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
  try {
    expect(await webhookSender(config.endpoint, webhookKey, () => time)(event, AbortSignal.timeout(500))).toBe("transport_unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
  } finally { vi.unstubAllEnvs(); }
});
