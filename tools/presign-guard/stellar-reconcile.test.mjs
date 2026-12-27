import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { expect, it, vi } from "vitest";
import { STELLAR_USDC_ISSUER } from "../../api/_lib/stellar-payment.js";
import fixture from "../../tests/fixtures/stellar-circle-usdc-2026-11-16.json";
import { accessDigest, loadApiAccess } from "./api-access.ts";
import { createProtectClient } from "./client.ts";
import { canonical, sha256 } from "./guard.ts";
import { localHybridEvidenceSigner, verifyHybridEvidence } from "./hybrid-passport.ts";
import { handler } from "./server.ts";
import { horizonJson, parseStellarIntent, reconcileStellarPayment, stellarEndpoints } from "./stellar-reconcile.ts";

const testnet = "Test SDF Network ; September 2015";
const pubnet = "Public Global Stellar Network ; September 2015";
const config = { network: "stellar-testnet", horizonUrls: ["https://first.invalid/", "https://second.invalid/staging/horizon"] };
const endpoints = stellarEndpoints(config);
const destination = fixture.account.signers[0].key;
const source = fixture.account.id;
const ledgerIndex = 1245;
const txToken = ((BigInt(ledgerIndex) << 32n) + (9n << 12n)).toString();
const operationId = (BigInt(txToken) + 1n).toString();
const ledgerHash = "c".repeat(64), transactionHash = "a".repeat(64);
const input = { operationId, transactionHash, destination, source, asset: "XLM", amount: "922337203685.4775807", memoId: "18446744073709551615" };
const op = () => ({ id: operationId, paging_token: operationId, transaction_hash: transactionHash, transaction_successful: true,
  type: "payment", from: source, to: destination, asset_type: "native", amount: input.amount });
const tx = () => ({ hash: transactionHash, ledger: ledgerIndex, paging_token: txToken, successful: true, operation_count: 1,
  memo_type: "id", memo: input.memoId });

function replies(update = () => {}, passphrase = testnet) {
  return vi.fn(async (url, request) => {
    expect(request.method).toBe("GET");
    expect(request.redirect).toBe("error");
    const path = url.pathname.replace(/^\/staging\/horizon/, "");
    const bodies = { "/": { network_passphrase: passphrase }, [`/operations/${operationId}`]: op(),
      [`/transactions/${transactionHash}`]: tx(), [`/ledgers/${ledgerIndex}`]: { hash: ledgerHash, sequence: ledgerIndex } };
    const body = bodies[path];
    if (!body) return new Response(null, { status: 404 });
    const replacement = update(body, path, url.hostname);
    return replacement instanceof Response ? replacement : new Response(JSON.stringify(body));
  });
}

const run = (mock, intent = input, nodes = endpoints) => reconcileStellarPayment(parseStellarIntent(intent, nodes.network), nodes, AbortSignal.timeout(2000), mock);

it("corroborates a network-bound exact Stellar payment and hashes the attested fields", async () => {
  const fetchImpl = replies();
  const { receiptHash, ...report } = await run(fetchImpl);
  expect(report).toMatchObject({ schema: "noshashi.protect.stellar-reconcile/1", network: "stellar-testnet", status: "MATCHED",
    corroborated: true, authorizationGranted: false, observed: { ledgerHash, ledgerIndex, payment: { amountInBaseUnits: "9223372036854775807" } } });
  expect(receiptHash).toBe(sha256(canonical(report)));
  expect(fetchImpl).toHaveBeenCalledTimes(8);
  expect(fetchImpl.mock.calls.every(([url]) => !url.toString().includes(destination) && !url.toString().includes(input.memoId))).toBe(true);
});

it("compares exact issued amount, canonical USDC issuer, source, destination and memo", async () => {
  const nodes = stellarEndpoints({ ...config, network: "stellar-pubnet" });
  const request = { ...input, asset: "USDC", amount: "1.5000000", memoId: "0" };
  const fetchMatches = replies((body, path) => {
    if (path.startsWith("/operations/")) Object.assign(body, { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: STELLAR_USDC_ISSUER, amount: "1.5" });
    if (path.startsWith("/transactions/")) body.memo = "0";
  }, pubnet);
  expect(await run(fetchMatches, request, nodes)).toMatchObject({ status: "MATCHED", assertedAsset: { code: "USDC", issuer: STELLAR_USDC_ISSUER } });
  const fetchMismatch = replies((body, path) => {
    if (path.startsWith("/operations/")) Object.assign(body, { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: destination,
      to: source, from: destination, amount: "1.5000001" });
    if (path.startsWith("/transactions/")) Object.assign(body, { memo_type: "text", memo: "private memo fixture" });
  }, pubnet);
  const report = await run(fetchMismatch, request, nodes);
  expect(report).toMatchObject({ status: "EXCEPTION", findings: ["DESTINATION_MISMATCH", "SOURCE_MISMATCH", "ASSET_MISMATCH", "DELIVERED_AMOUNT_MISMATCH", "MEMO_MISMATCH"] });
  expect(JSON.stringify(report)).not.toContain("private memo fixture");
});

it("withholds settlement on the wrong network, provider disagreement, outage or oversized replies", async () => {
  const wrongNetwork = replies((body, path, host) => { if (path === "/" && host === "second.invalid") body.network_passphrase = pubnet; });
  expect(await run(wrongNetwork)).toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_NETWORK_UNCONFIRMED"], observed: null });
  expect(wrongNetwork.mock.calls.filter(([url]) => url.hostname === "second.invalid")).toHaveLength(1);
  const disagreement = replies((body, path, host) => { if (path.startsWith("/ledgers/") && host === "second.invalid") body.hash = "d".repeat(64); });
  expect(await run(disagreement)).toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_HORIZON_DISAGREEMENT"], corroborated: false });
  for (const failure of [new Response(null, { status: 404 }), new Response("x".repeat(262_145))]) {
    const unavailable = replies((_body, path, host) => host === "second.invalid" && path.startsWith("/operations/") ? failure : undefined);
    expect(await run(unavailable)).toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_HORIZON_UNAVAILABLE"] });
  }
});

it("binds operation, transaction paging token and ledger even when payment fields match", async () => {
  for (const [record, field, value, code] of [
    ["operations", "transaction_hash", "f".repeat(64), "STELLAR_OPERATION_UNCONFIRMED"],
    ["transactions", "paging_token", txToken + "1", "STELLAR_TRANSACTION_UNCONFIRMED"],
    ["transactions", "operation_count", 0, "STELLAR_TRANSACTION_UNCONFIRMED"],
    ["ledgers", "sequence", ledgerIndex + 1, "STELLAR_LEDGER_UNCONFIRMED"],
  ]) {
    expect(await run(replies((body, path) => { if (path.startsWith(`/${record}/`)) body[field] = value; })))
      .toMatchObject({ status: "UNRESOLVED", findings: [code] });
  }
});

it("keeps muxed and path payments unresolved, and records a corroborated failed payment as an exception", async () => {
  for (const additions of [{ to_muxed_id: "1" }, { from_muxed_id: "0" }, { type: "path_payment_strict_receive" }]) {
    const mock = replies((body, path) => { if (path.startsWith("/operations/")) Object.assign(body, additions); });
    expect(await run(mock)).toMatchObject({ status: "UNRESOLVED", findings: ["STELLAR_UNSUPPORTED_OPERATION"] });
  }
  const failed = replies((body, path) => {
    if (path.startsWith("/transactions/")) body.successful = false;
    if (path.startsWith("/operations/")) body.transaction_successful = false;
  });
  expect(await run(failed)).toMatchObject({ status: "EXCEPTION", findings: ["PAYMENT_FAILED"], observed: { payment: null } });
});

it("rejects invalid amounts, operation IDs and Horizon configuration before network access", () => {
  for (const additions of [{ amount: "922337203685.4775808" }, { amount: "0" }, { amount: "1.00000001" }, { operationId: txToken },
    { memoId: "18446744073709551616" }, { asset: "USDC" }, { issuer: source }, { destination: "GA-invalid" }]) {
    expect(() => parseStellarIntent({ ...input, ...additions }, "stellar-testnet")).toThrow();
  }
  for (const urls of [["https://first.invalid/", "https://first.invalid.:443/"], ["https://first.invalid/", "http://second.invalid/"],
    ["https://first.invalid/", "https://second.invalid/?token=synthetic"], ["https://first.invalid/"]]) {
    expect(() => stellarEndpoints({ ...config, horizonUrls: urls })).toThrow();
  }
});

it("serves a scoped signed Stellar response through the client with a separate evidence purpose", async () => {
  const tenant = "stellar-test-fixture";
  const APIKey = () => `nshp_${randomBytes(32).toString("base64url")}`;
  const analyst = APIKey(), signerToken = APIKey();
  const access = loadApiAccess({ institution: tenant, keys: [["analyst", analyst], ["signer", signerToken]].map(([role, secret]) => ({
    id: role, role, digest: accessDigest(tenant, secret), expiresAt: "2090-01-01T00:00:00.000Z",
  })) });
  const ed = generateKeyPairSync("ed25519"), pq = generateKeyPairSync("ml-dsa-65");
  const keys = { ed25519: ed.publicKey, mlDsa65: pq.publicKey };
  const evidenceSigner = localHybridEvidenceSigner({ ed25519: ed.privateKey, mlDsa65: pq.privateKey }, keys);
  const audit = [], fetchImpl = replies();
  const h = handler({ now: () => new Date(), check: { token: null }, apiAccess: access, hybridRequired: true, hybridEvidenceSigner: evidenceSigner,
    stellarSettlement: { network: endpoints.network, reconcile: intent => reconcileStellarPayment(intent, endpoints, AbortSignal.timeout(2000), fetchImpl) },
    log: line => audit.push(line) });
  const server = createServer(h).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const client = credential => createProtectClient({ baseUrl: `http://127.0.0.1:${server.address().port}`, allowLoopbackHttp: true, guardToken: credential });
    await expect(client(signerToken).reconcileStellar(input)).rejects.toMatchObject({ status: 403 });
    await expect(client(analyst).reconcileStellar({ ...input, operationId: "1" })).rejects.toMatchObject({ status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
    const { hybridEvidence, ...report } = await client(analyst).reconcileStellar(input);
    expect(report.status).toBe("MATCHED");
    expect(verifyHybridEvidence("stellar-settlement-reconciliation", report, hybridEvidence, keys)).toBe(true);
    expect(verifyHybridEvidence("settlement-reconciliation", report, hybridEvidence, keys)).toBe(false);
    expect(audit).toEqual([expect.objectContaining({ institution: tenant, credentialId: "analyst", operationId, transactionHash, receiptHash: report.receiptHash })]);
    expect(JSON.stringify(audit)).not.toContain(destination);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

it("does not read Horizon over a process with certificate verification disabled", async () => {
  const fetchMock = vi.fn();
  vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
  try {
    await expect(horizonJson(new URL("https://first.invalid/"), "ledgers", AbortSignal.timeout(500), fetchMock)).rejects.toThrow(/certificate verification/);
    expect(fetchMock).not.toHaveBeenCalled();
  } finally { vi.unstubAllEnvs(); }
});
