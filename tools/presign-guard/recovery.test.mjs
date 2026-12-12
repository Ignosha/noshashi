import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { accessDigest } from "./api-access.ts";
import { canonical, sha256 } from "./guard.ts";
import { startMonitorApi } from "./monitor-api.ts";
import { MonitorStore } from "./monitor-store.ts";
import { parseCaseUpdate, parseInvestigation } from "./recovery.ts";
import { parseReconciliation } from "./reconcile.ts";

const time = 1_800_000_000_000;
const expectation = { invoice_id: "synthetic-private-recovery-invoice", destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", destination_tag: 0,
  expected_amount: "1", asset: { kind: "xrp" } };
const match = { status: "MATCHED", findings: ["EXACT_LEDGER_MATCH"], ledgerHash: "B".repeat(64), observationHash: "1".repeat(64), receiptHash: "2".repeat(64) };
const insufficient = { status: "UNRESOLVED", findings: ["RPC_EVIDENCE_CONFLICT"], ledgerHash: null, observationHash: null, receiptHash: null };
let dir, stores, servers;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "protect-recovery-")); stores = new Set(); servers = []; });
afterEach(async () => {
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  for (const store of stores) store.close();
  rmSync(dir, { recursive: true, force: true });
});

function installation(tenant = "recovery-fixture") {
  const directory = join(dir, tenant);
  mkdirSync(directory, { mode: 0o700 });
  const path = join(directory, "monitor.sqlite");
  const key = randomBytes(32);
  const settings = { tenant, networkId: 1, endpoint: null, key, keyId: "fixture" };
  const open = () => {
    const store = new MonitorStore(path, settings);
    stores.add(store);
    return store;
  };
  return { directory, path, key, settings, open };
}

function watch(store, hash, invoice = expectation, now = time) {
  return store.add(parseReconciliation({ transaction_hash: hash.repeat(64), expectation: invoice }), 15_000, now + 900_000, "off", now);
}

function poll(store, observations, now = time) {
  for (let claim; (claim = store.claimCheck(now));) store.finishCheck(claim, observations[claim.row.id] ?? insufficient, now);
}

const request = (key, credentialId = "operator") => ({ key, credentialId });
const duplicate = (...watchIds) => parseInvestigation({ kind: "suspected_duplicate", watchIds });
const missing = id => parseInvestigation({ kind: "missing_deposit", watchIds: [id] });

it("flags two distinct freshly corroborated matches to one asserted payment and binds the evidence digest", () => {
  const store = installation().open();
  const first = watch(store, "A"), second = watch(store, "C", { ...expectation, expected_amount: "1.00" });
  poll(store, { [first]: match, [second]: { ...match, receiptHash: "3".repeat(64), ledgerHash: "D".repeat(64) } });
  const result = store.openRecovery(duplicate(first, second), time, request("first"));
  expect(result).toMatchObject({ state: "OPEN", revision: 1, authorizationGranted: false,
    assessment: { outcome: "POSSIBLE_DUPLICATE", matchingHashes: ["A".repeat(64), "C".repeat(64)], networkId: 1, authorizationGranted: false } });
  expect(result.assessment.observations.every(item => item.observationState === "CURRENT_CORROBORATED")).toBe(true);
  const { assessmentHash, ...assessment } = result.assessment;
  expect(assessmentHash).toBe(sha256(canonical(assessment)));
  expect(store.openRecovery(duplicate(second, first), time + 1, request("first"))).toEqual(result);
});

it("holds repeated hashes, contradictory, stale, or uncorroborated evidence and rejects differently asserted payments", () => {
  const store = installation().open();
  const first = watch(store, "A"), repeat = watch(store, "A"), second = watch(store, "C"), other = watch(store, "D", { ...expectation, destination_tag: 1 });
  expect(store.openRecovery(duplicate(first, second), time, request("unobserved")).assessment.outcome).toBe("HOLD");
  poll(store, { [first]: match, [repeat]: match, [second]: insufficient, [other]: match });
  const duplicatedWatch = store.openRecovery(duplicate(first, repeat), time, request("same-hash"));
  expect(duplicatedWatch.assessment).toMatchObject({ outcome: "HOLD", matchingHashes: ["A".repeat(64)] });
  expect(store.openRecovery(duplicate(first, second), time, request("disagreement")).assessment.outcome).toBe("HOLD");
  poll(store, { [first]: match, [repeat]: { ...match, ledgerHash: "E".repeat(64) }, [second]: match, [other]: match }, time + 15_000);
  expect(store.openRecovery(duplicate(first, repeat, second), time + 15_001, request("contradictory-match")).assessment.outcome).toBe("HOLD");
  expect(store.openRecovery(duplicate(first, second), time + 46_000, request("stale")).assessment.observations.map(item => item.observationState))
    .toEqual(["STALE", "STALE"]);
  expect(() => store.openRecovery(duplicate(first, other), time, request("wrong-destination"))).toThrow(/same asserted invoice/);
});

it("treats ledger matching as distinct from institutional credit and retains encrypted case revisions across restart", () => {
  const setup = installation();
  const first = setup.open();
  const id = watch(first, "A");
  poll(first, { [id]: match });
  const opened = first.openRecovery(missing(id), time, request("open"));
  expect(opened.assessment.outcome).toBe("LEDGER_MATCH_CREDIT_UNCONFIRMED");
  expect(() => first.updateRecovery(opened.id, parseCaseUpdate({ action: "close", disposition: "internal_credit_confirmed", revision: 1 }),
    time, request("premature"))).toThrow(/current state/);
  const underReview = first.updateRecovery(opened.id, parseCaseUpdate({ action: "review", revision: 1 }), time, request("review", "reviewer"));
  expect(underReview).toMatchObject({ revision: 2, state: "UNDER_REVIEW", update: { credentialId: "reviewer" } });
  const paused = first.setPaused(id, true, time + 1);
  expect(paused).toBe(true);
  const refreshed = first.updateRecovery(opened.id, parseCaseUpdate({ action: "refresh", revision: 2 }), time + 2, request("refresh"));
  expect(refreshed.assessment).toMatchObject({ outcome: "HOLD", observations: [expect.objectContaining({ observationState: "WATCH_INACTIVE" })] });
  for (const filename of readdirSync(setup.directory)) expect(readFileSync(join(setup.directory, filename)).includes(expectation.invoice_id)).toBe(false);
  first.close();
  stores.delete(first);
  const second = setup.open();
  const close = parseCaseUpdate({ action: "close", disposition: "internal_credit_confirmed", revision: 3 });
  const closed = second.updateRecovery(opened.id, close, time + 3, request("close"));
  expect(closed).toMatchObject({ revision: 4, state: "CLOSED", disposition: "internal_credit_confirmed", authorizationGranted: false,
    assessment: { outcome: "HOLD" } });
  expect(second.updateRecovery(opened.id, close, time + 10_000, request("close"))).toEqual(closed);
  expect(second.recoveryHistory(opened.id).map(item => item.revision)).toEqual([4, 3, 2, 1]);
  expect(() => second.updateRecovery(opened.id, parseCaseUpdate({ action: "refresh", revision: 4 }), time + 5, request("reopen"))).toThrow(/closed/);
});

it("keeps partial and failed payments as exceptions instead of credit confirmations", () => {
  const store = installation().open();
  const first = watch(store, "A"), second = watch(store, "C");
  poll(store, { [first]: { ...match, status: "EXCEPTION", findings: ["PARTIAL_PAYMENT_FLAG", "UNDERPAYMENT"] },
    [second]: { ...match, status: "EXCEPTION", findings: ["PAYMENT_FAILED"] } });
  expect(store.openRecovery(missing(first), time, request("partial")).assessment.outcome).toBe("LEDGER_EXCEPTION");
  expect(store.openRecovery(missing(second), time, request("failed")).assessment.outcome).toBe("LEDGER_EXCEPTION");
  expect(store.openRecovery(duplicate(first, second), time, request("duplicate")).assessment.outcome).toBe("HOLD");
});

it("authorizes recovery roles and isolates cases while handling simultaneous actions and retries", async () => {
  async function api(tenant) {
    const setup = installation(tenant);
    const file = (name, value) => {
      const path = join(setup.directory, name);
      writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value), { mode: 0o600 });
      return path;
    };
    const credentials = Object.fromEntries(["monitor_operator", "recovery_reader", "recovery_operator"].map(role => [role, `nshp_${randomBytes(32).toString("base64url")}`]));
    const monitorConfig = file("monitor.json", { tenant, database: setup.path, networkId: 1, xrpl: ["https://one.invalid/", "https://two.invalid/"],
      evidenceKeyId: setup.settings.keyId, evidenceKeyFile: file("evidence.key", setup.key.toString("hex")) });
    const apiConfig = file("api.json", { listen: { host: "127.0.0.1", port: 0 }, monitorConfig,
      scopedAccess: { institution: tenant, keys: Object.entries(credentials).map(([role, token]) => ({ id: role, role,
        digest: accessDigest(tenant, token), expiresAt: "2090-01-01T00:00:00.000Z" })) } });
    const server = startMonitorApi(apiConfig);
    servers.push(server);
    await once(server, "listening");
    expect(statSync(setup.path).mode & 0o777).toBe(0o600);
    const origin = `http://127.0.0.1:${server.address().port}`;
    return { store: setup.open(), credentials, origin };
  }
  const a = await api("first-recovery-tenant"), b = await api("second-recovery-tenant");
  const id = watch(a.store, "A", expectation, Date.now());
  const cases = "/v1/protect/recovery/cases";
  const call = (fixture, path, role, body, key = "synthetic-request-key") => fetch(fixture.origin + path, { method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${fixture.credentials[role]}`, "content-type": "application/json", "idempotency-key": key },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const body = missing(id);
  expect((await call(a, cases, "recovery_reader", body)).status).toBe(403);
  expect((await call(a, cases, "monitor_operator")).status).toBe(403);
  expect((await call(a, "/v1/protect/monitor/watches", "recovery_operator")).status).toBe(403);
  expect((await call(b, cases, "recovery_operator", body)).status).toBe(404);
  const result = await call(a, cases, "recovery_operator", body);
  expect(result.status).toBe(200);
  const opened = await result.json();
  expect((await call(b, `${cases}/${opened.id}`, "recovery_reader")).status).toBe(404);
  expect((await call({ ...b, credentials: a.credentials }, cases, "recovery_reader")).status).toBe(401);
  const actions = `${cases}/${opened.id}/actions`;
  const review = { action: "review", revision: 1 };
  const responses = await Promise.all([call(a, actions, "recovery_operator", review, "synthetic-review-key-1"),
    call(a, actions, "recovery_operator", review, "synthetic-review-key-2")]);
  expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
  const index = responses.findIndex(response => response.ok);
  expect(await (await call(a, actions, "recovery_operator", review, `synthetic-review-key-${index + 1}`)).json())
    .toMatchObject({ revision: 2, state: "UNDER_REVIEW" });
  expect((await (await call(a, `${cases}/${opened.id}/history`, "recovery_reader")).json()).revisions.map(rev => rev.revision)).toEqual([2, 1]);
  expect((await call(a, cases, "recovery_operator", { ...body, tenant: "override" })).status).toBe(400);
  expect((await call(a, actions, "recovery_operator", { action: "refund", revision: 2 }, "synthetic-refund-probe")).status).toBe(400);
});
