import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { handler } from "./server.ts";
import { compareCryptoAssessments } from "./quantum-assurance.ts";
import { createProtectClient } from "./client.ts";
import { localHybridEvidenceSigner, verifyTrustedHybridEvidence } from "./hybrid-passport.ts";

const token = "synthetic-assurance-test-token-32";
const checkToken = "synthetic-check-authorization-token";
const certDate = new Date("2026-12-11T00:00:00Z");
const assurancePath = "/v1/protect/quantum/assess";
const settlePath = "/v1/protect/reconcile";
const ed = generateKeyPairSync("ed25519"), pq = generateKeyPairSync("ml-dsa-65");
const keys = { ed25519: ed.publicKey, mlDsa65: pq.publicKey };
const signer = localHybridEvidenceSigner({ ed25519: ed.privateKey, mlDsa65: pq.privateKey }, keys);
const pairs = [{ keys, status: "active" }];
const validSettlement = {
  transaction_hash: "A".repeat(64),
  expectation: { invoice_id: "synthetic", destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", expected_amount: "1", asset: { kind: "xrp" } },
};
let time = certDate;
let failAudit = false;
let certificate, base, server;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "protect-assurance-"));
  try {
    const cert = join(dir, "cert.pem");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=synthetic.test",
      "-days", "1", "-keyout", join(dir, "key.pem"), "-out", cert], { stdio: "ignore" });
    certificate = readFileSync(cert, "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const dispatch = handler({
    now: () => time, check: { token: checkToken }, quantumAssurance: { token, requestsPerMinute: 60 }, hybridRequired: true,
    hybridEvidenceSigner: signer,
    reconcile: async () => ({ schema: "noshashi.protect.reconcile/1", authorizationGranted: false, status: "MATCHED" }),
    log: () => { if (failAudit) throw new Error("synthetic private audit error"); },
  });
  server = createServer(dispatch).listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});

const post = (path, body, credential = path === assurancePath ? token : checkToken) => fetch(base + path, {
  method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...(credential ? { authorization: `Bearer ${credential}` } : {}) },
});
const inventory = assets => ({ inventoryId: "synthetic-tenant-inventory", assets });
const asset = { assetId: "asset-1", purpose: "transport", algorithm: "ed25519",
  tls: { minimumVersion: "TLSv1.3", keyExchangeGroups: ["X25519MLKEM768"] } };

it("signs reconciliation responses with both signatures and checks purpose and revocation", async () => {
  const response = await post(settlePath, validSettlement);
  expect(response.status).toBe(200);
  const { hybridEvidence: proof, ...report } = await response.json();
  const valid = (evidence, witness, purpose = "settlement-reconciliation", revoked = new Set()) =>
    verifyTrustedHybridEvidence(purpose, evidence, witness, pairs, revoked);
  expect(valid(report, proof)).toBe(true);
  expect(valid({ ...report, status: "UNRESOLVED" }, proof)).toBe(false);
  expect(valid(report, { ...proof, signatures: { ed25519: proof.signatures.ed25519 } })).toBe(false);
  expect(valid(report, proof, "quantum-assurance")).toBe(false);
  expect(valid(report, proof, "settlement-reconciliation", new Set([proof.keyIds.mlDsa65]))).toBe(false);
});

it("authenticates assessment, separates parsed certificate facts from assertions and verifies history", async () => {
  expect((await post(assurancePath, inventory([asset]), null)).status).toBe(401);
  expect((await post(assurancePath, inventory([asset]), checkToken)).status).toBe(401);
  expect((await post(settlePath, validSettlement, token)).status).toBe(401);
  expect((await post(assurancePath, inventory([asset, asset]))).status).toBe(400);
  expect((await post(assurancePath, inventory([{ ...asset, algorithm: ["rsa"] }]))).status).toBe(400);
  expect((await post(assurancePath, inventory([{ ...asset, privateKey: "synthetic" }]))).status).toBe(400);
  const earlierResponse = await post(assurancePath, inventory([asset]));
  expect(earlierResponse.status).toBe(200);
  const earlier = await earlierResponse.json();
  time = new Date(certDate.getTime() + 1_000);
  const laterResponse = await post(assurancePath, inventory([{ ...asset, certificatePem: certificate }]));
  expect(laterResponse.status).toBe(200);
  const later = await laterResponse.json();
  expect(later).toMatchObject({ readiness: "ASSESSMENT_ONLY", authorizationGranted: false, assets: [{
    asserted: { provenance: "customer_asserted", algorithm: "ed25519" },
    observed: { provenance: "parsed_customer_supplied_certificate", publicKeyType: "rsa", publicKeyBits: 2048 },
    findings: expect.arrayContaining([expect.objectContaining({ code: "NEGOTIATION_NOT_OBSERVED" })]),
  }] });
  expect(JSON.stringify(later)).not.toContain("BEGIN CERTIFICATE");
  expect(compareCryptoAssessments(earlier, later, pairs, new Set())).toMatchObject({ added: [], removed: [], changed: ["asset-1"] });
  expect(() => compareCryptoAssessments(earlier, { ...later, assets: [] }, pairs, new Set())).toThrow();
});

it("routes the SDK credentials to the intended endpoints and requires an explicit loopback HTTP opt-in", async () => {
  expect(() => createProtectClient({ baseUrl: base })).toThrow(/HTTPS/);
  const client = createProtectClient({ baseUrl: base, allowLoopbackHttp: true,
    guardToken: checkToken, assuranceToken: token });
  await expect(client.reconcile(validSettlement)).resolves.toMatchObject({ status: "MATCHED", authorizationGranted: false });
  await expect(client.assess(inventory([asset]))).resolves.toMatchObject({ readiness: "ASSESSMENT_ONLY" });
});

it("fails closed if the audit write cannot be completed", async () => {
  failAudit = true;
  try {
    for (const [path, body] of [[assurancePath, inventory([asset])], [settlePath, validSettlement]]) {
      const response = await post(path, body);
      expect(response.status).toBe(503);
      const result = await response.json();
      expect(result.hybridEvidence).toBeUndefined();
      expect(JSON.stringify(result)).not.toContain("private audit error");
    }
  } finally {
    failAudit = false;
  }
});

it("limits authenticated assessment requests before performing further work", async () => {
  const limited = createServer(handler({
    now: () => new Date(), check: { token: checkToken },
    quantumAssurance: { token, requestsPerMinute: 1 }, hybridEvidenceSigner: signer, log() {},
  })).listen(0, "127.0.0.1");
  try {
    await once(limited, "listening");
    const url = `http://127.0.0.1:${limited.address().port}${assurancePath}`;
    const invoke = () => fetch(url, { method: "POST", body: JSON.stringify(inventory([asset])),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
    expect((await invoke()).status).toBe(200);
    const response = await invoke();
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
  } finally { await new Promise(resolve => limited.close(resolve)); }
});
