import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import fixture from "../../tests/fixtures/stellar-circle-usdc-2026-11-16.json";
import { STELLAR_USDC_ISSUER } from "../../api/_lib/stellar-payment.js";
import { accessDigest, loadApiAccess } from "./api-access.ts";
import { createProtectClient } from "./client.ts";
import { localHybridEvidenceSigner, verifyHybridEvidence } from "./hybrid-passport.ts";
import { configureMonitor, parseWatch } from "./monitor-config.ts";
import { MonitorStore } from "./monitor-store.ts";
import { monitorTick, stellarObserver } from "./monitor.ts";
import { parseInvestigation } from "./recovery.ts";
import { handler } from "./server.ts";
import { assessStellarPreflight } from "./stellar-preflight.ts";
import { parseStellarPaymentIntent, stellarEndpoints, stellarNetworks } from "./stellar-reconcile.ts";

const network = "stellar-pubnet";
const config = { network, horizonUrls: ["https://first.invalid/", "https://second.invalid/"] };
const horizon = stellarEndpoints(config);
const destination = fixture.account.signers[0].key;
const source = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const now = 1_800_000_000_000;
const ledgerIndex = 2345;
const ledgerHash = "b".repeat(64), transactionHash = "a".repeat(64);
const txToken = (BigInt(ledgerIndex) << 32n) + (7n << 12n);
const intent = { destination, asset: "USDC", amount: "5.0000001", memoId: "0" };
const line = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: STELLAR_USDC_ISSUER,
  is_authorized: true, balance: "16", limit: "23.0000001", buying_liabilities: "2", selling_liabilities: "11" };

function preflightReplies(change = () => {}) {
  return vi.fn(async (url, options) => {
    expect(options.method).toBe("GET");
    expect(options.redirect).toBe("error");
    const path = url.pathname;
    const body = path === "/" ? { network_passphrase: stellarNetworks[network], history_latest_ledger: ledgerIndex } :
      path === `/ledgers/${ledgerIndex}` ? { sequence: ledgerIndex, hash: ledgerHash, closed_at: new Date(now - 5000).toISOString() } :
        { account_id: path.split("/").at(-1), last_modified_ledger: ledgerIndex - 4, balances: [{ ...line }] };
    const replacement = change(body, url);
    return replacement instanceof Response ? replacement : new Response(JSON.stringify(body));
  });
}

const preflight = (mock, request = intent) => assessStellarPreflight(parseStellarPaymentIntent(request, network), horizon, AbortSignal.timeout(2000), now, mock);

it("corroborates exact destination capacity and keeps memo policy and signer authority outside the result", async () => {
  const result = await preflight(preflightReplies());
  expect(result).toMatchObject({ status: "READY_FOR_REVIEW", authorizationGranted: false, corroborated: true,
    findings: ["MEMO_POLICY_REQUIRES_SEPARATE_VERIFICATION"], observed: { ledgerHash, ledgerIndex, destination: { capacity: "50000001" } } });
  expect(await preflight(preflightReplies(), { ...intent, amount: "5.0000002" })).toMatchObject({ status: "EXCEPTION", findings: ["DESTINATION_CAPACITY_INSUFFICIENT"] });
  expect(await preflight(preflightReplies(), { ...intent, source })).toMatchObject({ status: "EXCEPTION", findings: ["SOURCE_CAPACITY_INSUFFICIENT"] });
  expect(await preflight(preflightReplies((body, url) => { if (url.pathname.startsWith("/accounts/")) body.balances[0].is_authorized = false; })))
    .toMatchObject({ status: "EXCEPTION", findings: ["DESTINATION_TRUSTLINE_UNAUTHORIZED"] });
});

it("holds on an aging, changing, or inconsistent Horizon snapshot and incomplete trustline evidence", async () => {
  let firstReads = 0;
  const drift = preflightReplies((body, url) => { if (url.hostname === "first.invalid" && url.pathname === "/" && ++firstReads > 1) body.history_latest_ledger++; });
  expect(await preflight(drift)).toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_SNAPSHOT_CHANGED"], observed: null });
  expect(await preflight(preflightReplies((body, url) => { if (url.pathname.startsWith("/ledgers/")) body.closed_at = new Date(now - 121_000).toISOString(); })))
    .toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_LEDGER_FRESHNESS_UNCONFIRMED"] });
  expect(await preflight(preflightReplies((body, url) => { if (url.hostname === "second.invalid" && url.pathname.startsWith("/ledgers/")) body.hash = "c".repeat(64); })))
    .toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_HORIZON_DISAGREEMENT"] });
  expect(await preflight(preflightReplies((body, url) => { if (url.pathname.startsWith("/accounts/")) delete body.balances[0].buying_liabilities; })))
    .toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_BALANCE_EVIDENCE_INCOMPLETE"] });
});

function watchBody(operation) {
  return { invoice_id: "synthetic-private-stellar-invoice", stellar: { ...intent, operationId: String(txToken + BigInt(operation)), transactionHash },
    interval_seconds: 15, lifetime_seconds: 900, notify: "all" };
}

function settledReplies() {
  return vi.fn(async url => {
    const path = url.pathname;
    if (path === "/") return new Response(JSON.stringify({ network_passphrase: stellarNetworks[network] }));
    if (path.startsWith("/ledgers/")) return new Response(JSON.stringify({ sequence: ledgerIndex, hash: ledgerHash }));
    if (path.startsWith("/transactions/")) return new Response(JSON.stringify({ hash: transactionHash, ledger: ledgerIndex,
      paging_token: String(txToken), successful: true, operation_count: 2, memo_type: "id", memo: "0" }));
    const id = path.split("/").at(-1);
    return new Response(JSON.stringify({ id, paging_token: id, transaction_hash: transactionHash, transaction_successful: true,
      type: "payment", from: source, to: destination, amount: intent.amount,
      asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: STELLAR_USDC_ISSUER }));
  });
}

it("runs Stellar watches through the outbox and counts distinct operations within one transaction for recovery", async () => {
  const store = new MonitorStore(":memory:", { tenant: "stellar-fixture", networkId: network,
    endpoint: "https://receiver.invalid/", key: randomBytes(32), keyId: "fixture" });
  try {
    const ids = [1, 1, 2].map(operation => {
      const watch = parseWatch(watchBody(operation), network);
      return store.add(watch.payment, watch.intervalMs, now + watch.lifetimeMs, watch.notify, now);
    });
    const fetchImpl = settledReplies();
    const deliver = vi.fn(async () => "accepted");
    expect(await monitorTick(store, { observe: stellarObserver(horizon, fetchImpl), deliver, clock: () => now })).toEqual({ checks: 3, changes: 3, attempted: 3 });
    expect(deliver.mock.calls.map(([event]) => event.networkId)).toEqual([network, network, network]);
    expect(JSON.stringify(deliver.mock.calls)).not.toContain(watchBody(1).invoice_id);
    expect(fetchImpl.mock.calls.every(([url]) => !url.toString().includes(watchBody(1).invoice_id))).toBe(true);
    const investigate = (kind, watchIds, key) => store.openRecovery(parseInvestigation({ kind, watchIds }), now, { credentialId: "fixture", key });
    const repeated = investigate("suspected_duplicate", ids.slice(0, 2), "repeated");
    expect(repeated.assessment).toMatchObject({ outcome: "HOLD", matchingHashes: [transactionHash], matchingOperations: [{ operationId: watchBody(1).stellar.operationId }] });
    const duplicate = investigate("suspected_duplicate", ids, "distinct");
    expect(duplicate.assessment).toMatchObject({ outcome: "POSSIBLE_DUPLICATE", matchingHashes: [transactionHash], matchingOperations:
      [{ operationId: watchBody(1).stellar.operationId }, { operationId: watchBody(2).stellar.operationId }] });
    expect(investigate("missing_deposit", ids.slice(0, 1), "missing").assessment.outcome).toBe("LEDGER_MATCH_CREDIT_UNCONFIRMED");
    expect(() => parseWatch(watchBody(1), 0)).toThrow();
  } finally { store.close(); }
});

it("confines each persistent monitor database to one ledger network", () => {
  const dir = mkdtempSync(join(tmpdir(), "stellar-monitor-scope-"));
  const secret = join(dir, "storage.key"), path = join(dir, "config.json");
  const base = { tenant: "configured-stellar", database: join(dir, "monitor.sqlite"), evidenceKeyId: "fixture", evidenceKeyFile: secret };
  const writeConfig = data => writeFileSync(path, JSON.stringify(data), { mode: 0o600 });
  try {
    writeFileSync(secret, randomBytes(32).toString("hex"), { mode: 0o600 });
    writeConfig({ ...base, stellarSettlement: config, networkId: 1 });
    expect(() => configureMonitor(path)).toThrow(/one ledger network/);
    writeConfig({ ...base, stellarSettlement: config });
    const { store, networkId } = configureMonitor(path, base.tenant);
    expect(networkId).toBe(network);
    store.close();
    writeConfig({ ...base, stellarSettlement: { ...config, network: "stellar-testnet" } });
    expect(() => configureMonitor(path)).toThrow();
    writeConfig({ ...base, networkId: 1, xrpl: config.horizonUrls });
    expect(() => configureMonitor(path)).toThrow();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it("requires analyst scope and signs the preflight receipt under its own purpose", async () => {
  const roleToken = () => `nshp_${randomBytes(32).toString("base64url")}`;
  const analyst = roleToken(), signerToken = roleToken(), institution = "stellar-preflight-fixture";
  const access = loadApiAccess({ institution, keys: [["analyst", analyst], ["signer", signerToken]].map(([role, token]) => ({
    role, id: role, digest: accessDigest(institution, token), expiresAt: "2090-01-01T00:00:00.000Z",
  })) });
  const ed = generateKeyPairSync("ed25519"), pq = generateKeyPairSync("ml-dsa-65");
  const keys = { ed25519: ed.publicKey, mlDsa65: pq.publicKey };
  const signer = localHybridEvidenceSigner({ ed25519: ed.privateKey, mlDsa65: pq.privateKey }, keys);
  const log = [], fetchImpl = preflightReplies();
  const dispatch = handler({ now: () => new Date(now), check: { token: null }, apiAccess: access, hybridRequired: true, hybridEvidenceSigner: signer,
    stellarSettlement: { network, preflight: assertion => assessStellarPreflight(assertion, horizon, AbortSignal.timeout(2000), now, fetchImpl) },
    log: line => log.push(line) });
  const server = createServer(dispatch).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const client = token => createProtectClient({ baseUrl: `http://127.0.0.1:${server.address().port}`, allowLoopbackHttp: true, guardToken: token });
    await expect(client(signerToken).preflightStellar(intent)).rejects.toMatchObject({ status: 403 });
    expect(fetchImpl).not.toHaveBeenCalled();
    const { hybridEvidence, ...report } = await client(analyst).preflightStellar(intent);
    expect(report).toMatchObject({ status: "READY_FOR_REVIEW", authorizationGranted: false });
    expect(verifyHybridEvidence("stellar-preflight", report, hybridEvidence, keys)).toBe(true);
    expect(verifyHybridEvidence("stellar-settlement-reconciliation", report, hybridEvidence, keys)).toBe(false);
    expect(log).toEqual([expect.objectContaining({ kind: "stellar_preflight", institution, credentialId: "analyst", receiptHash: report.receiptHash })]);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
