import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it, vi } from "vitest";
import { canonical, decide, sha256, signedTransactionId, signingHash } from "./guard.ts";
import { issueHybridPassportWithSigner, localHybridEvidenceSigner, signHybridEvidence } from "./hybrid-passport.ts";
import { handler } from "./server.ts";
import { createProtectClient } from "./client.ts";
import { reconcilePayment } from "./reconcile.ts";
import { inspectSettlement, settlementRequest } from "./intent-settlement.ts";
import { initializeHandoffStore, inspectHandoff, recordShadowHandoff } from "./intent.ts";

function authority() {
  const a = generateKeyPairSync("ed25519"), b = generateKeyPairSync("ml-dsa-65");
  const keys = { ed25519: a.publicKey, mlDsa65: b.publicKey };
  return { trust: [{ status: "active", keys }], signer: localHybridEvidenceSigner({ ed25519: a.privateKey, mlDsa65: b.privateKey }, keys) };
}
const merchant = authority(), directory = authority(), guard = authority();
const trial = { audience: "test", issuer: "fixture", policyHash: "c".repeat(64), ledgerIndex: 100, ledgerHash: "A".repeat(64),
  guardKeys: guard.trust, intentKeys: merchant.trust, beneficiaryKeys: directory.trust, revoked: new Set() };
const base = { TransactionType: "Payment", Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", Destination: "rrpNnNLKrartuEqfJGpqyDwPj1AFPg9vn1",
  Amount: "1200000", DestinationTag: 0, Sequence: 10, Fee: "12", LastLedgerSequence: 110, SigningPubKey: "ED" + "A".repeat(64) };
const now = Date.now();
const statement = { schema: "noshashi.protect.beneficiary/1", issuer: "fixture", audience: "test", reference: "opaque",
  network: "xrpl-mainnet", destination: base.Destination, tag: 0, claim: "provider_record_matches", issuedAt: now - 10000, expiresAt: now + 100000 };
async function fixture(tx = base, fields = {}, claims = {}) {
  const b = { ...statement, ...claims };
  const i = { schema: "noshashi.protect.xrpl-intent/1", id: "test-a", network: "xrpl-mainnet", audience: "test", payment: tx,
    beneficiaryHash: sha256(canonical(b)), policyHash: trial.policyHash, issuedAt: now - 5000, expiresAt: now + 50000, ...fields };
  const decision = decide({ requestId: sha256(canonical(i)) }, [], { version: "synthetic", mode: "enforce" },
    { ...trial, networkId: 0, seen: { source: "tx_json", signingHash: signingHash(tx) }, tx, decidedAt: new Date(now).toISOString() });
  return { intent: { value: i, proof: await signHybridEvidence("xrpl-payment-intent", i, merchant.signer) },
    beneficiary: { value: b, proof: await signHybridEvidence("beneficiary-binding", b, directory.signer) },
    passport: await issueHybridPassportWithSigner(decision, guard.signer) };
}

it("binds 100 synthetic payments and rejects a changed fee, amount, sequence or destination tag for every handoff", async () => {
  for (let n = 1; n <= 100; n++) {
    const tx = { ...base, Sequence: n, Amount: String(1000000 + n) };
    const bundle = await fixture(tx, { id: "synthetic-" + n });
    expect(inspectHandoff(bundle, tx, trial)).toMatchObject({ status: "EVIDENCE_MATCH", authorizationGranted: false });
    for (const patch of [{ Fee: "13" }, { Amount: "1" }, { Sequence: n + 1 }, { DestinationTag: 1 }]) {
      expect(() => inspectHandoff(bundle, { ...tx, ...patch }, trial)).toThrow(/HOLD/);
    }
  }
}, 30000);

it("checks independently signed claims, current policy, issuer, key status, ledger and expiry", async () => {
  const bundle = await fixture();
  for (const patch of [{ audience: "foreign" }, { issuer: "foreign" }, { ledgerHash: "B".repeat(64) },
    { policyHash: "a".repeat(64) }, { ledgerIndex: 101 }, { revoked: new Set([bundle.beneficiary.proof.keyIds.ed25519]) },
    { beneficiaryKeys: merchant.trust }, { guardKeys: [{ ...guard.trust[0], status: "retired" }] }]) {
    expect(() => inspectHandoff(bundle, base, { ...trial, ...patch })).toThrow(/HOLD/);
  }
  for (const candidate of [await fixture(base, { expiresAt: now }), await fixture(base, {}, { tag: null }),
    await fixture(base, {}, { expiresAt: now }), await fixture(base, { network: "xrpl-testnet" }),
    await fixture(base, {}, { claim: "account_control" }), { ...bundle, passport: (await fixture(base, { id: "different" })).passport }]) {
    expect(() => inspectHandoff(candidate, base, trial)).toThrow(/HOLD/);
  }
  for (const patch of [{ Destination: base.Account }, { LastLedgerSequence: 100 }, { Flags: 0x20000 }, { SendMax: "1234567" },
    { SigningPubKey: "" }, { TicketSequence: 5 }, { Memos: [] }]) {
    expect(() => inspectHandoff(bundle, { ...base, ...patch }, trial)).toThrow(/HOLD/);
  }
});

it("persists one observation per intent and signing hash and fails on missing state", async () => {
  const dir = mkdtempSync(join(tmpdir(), "protect-intent-"));
  try {
    const path = join(dir, "seen.sqlite");
    const tx = { ...base, Sequence: 0, TicketSequence: 7,
      Amount: { value: "1.25", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", currency: "524C555344000000000000000000000000000000" } };
    const bundle = await fixture(tx);
    expect(() => recordShadowHandoff(path, bundle, tx, trial)).toThrow();
    initializeHandoffStore(path);
    expect(recordShadowHandoff(path, bundle, tx, trial).authorizationGranted).toBe(false);
    expect(() => recordShadowHandoff(path, bundle, tx, trial)).toThrow(/duplicate/);
    const changed = await fixture(tx, { id: "new-id" });
    expect(() => recordShadowHandoff(path, changed, tx, trial)).toThrow(/duplicate/);
    const other = await fixture();
    expect(() => recordShadowHandoff(path, other, base, trial)).toThrow(/duplicate/);
    rmSync(path);
    expect(() => recordShadowHandoff(path, bundle, tx, trial)).toThrow();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it.each(["XRP", "RLUSD"])("correlates a recorded %s handoff, signed delivery, and independent credit observation", async asset => {
  const dir = mkdtempSync(join(tmpdir(), "bound-settlement-"));
  const path = join(dir, "history.sqlite");
  const payment = asset === "XRP" ? base : { ...base,
    Amount: { value: "1.25", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", currency: "524C555344000000000000000000000000000000" } };
  const bundle = await fixture(payment);
  const provider = authority();
  const context = { ...trial, creditKeys: provider.trust, creditProvider: "synthetic-processor" };
  const signed = { ...payment, TxnSignature: "AA".repeat(64) }; // Synthetic serialization, no transaction signing.
  const hash = signedTransactionId(signed);
  let delivered = payment.Amount;
  let index = 102;
  const rpc = async (_, method) => method === "server_info" ? { info: { network_id: 0 } } : {
    hash, ledger_hash: "B".repeat(64), ledger_index: index, validated: true, tx_json: signed,
    close_time_iso: new Date(now + 2000).toISOString(), meta: { TransactionResult: "tesSUCCESS", delivered_amount: delivered },
  };
  const server = createServer(handler({
    check: { token: "test" }, hybridRequired: true, hybridEvidenceSigner: guard.signer,
    reconcile: input => reconcilePayment(input, ["https://a.invalid", "https://b.invalid"], AbortSignal.timeout(3000), rpc),
    now: () => new Date(), log: () => {},
  }));
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const client = createProtectClient({ baseUrl: "http://127.0.0.1:" + server.address().port, allowLoopbackHttp: true, guardToken: "test" });
    initializeHandoffStore(path);
    expect(() => settlementRequest(path, bundle, context, hash)).toThrow();
    recordShadowHandoff(path, bundle, payment, context);
    vi.spyOn(Date, "now").mockReturnValue(now + 90000);
    expect(() => inspectHandoff(bundle, payment, context)).toThrow(/expiry/);
    const input = settlementRequest(path, bundle, context, hash);
    expect(input.expectation).toMatchObject({ destination_tag: 0, source: payment.Account,
      expected_amount: asset === "XRP" ? "1.200000" : "1.25" });
    const report = await client.reconcile(input);
    const check = (response, credit, trust = context) => inspectSettlement(path, bundle, trust, hash, response, credit);
    expect(report.network_id).toBe(0);
    expect(check(report)).toMatchObject({ ledger: "MATCHED", providerCredit: "UNKNOWN", authorizationGranted: false });
    // Even a valid hybrid signature cannot turn a foreign or pre-network-binding
    // receipt into authenticated mainnet settlement.
    for (const network_id of [1, null]) {
      const { hybridEvidence: _oldProof, receiptHash: _oldDigest, ...fields } = report;
      const body = { ...fields, network_id };
      const changed = { ...body, receiptHash: sha256(canonical(body)) };
      expect(check({ ...changed, hybridEvidence: await signHybridEvidence("settlement-reconciliation", changed, guard.signer) }))
        .toMatchObject({ ledger: "HOLD", providerCredit: "UNKNOWN", authorizationGranted: false });
    }
    expect(() => check({ ...report, ledger_index: 104 })).toThrow(/HOLD/);
    const unbound = await client.reconcile({ ...input, expected_signing_hash: undefined });
    expect(() => check(unbound)).toThrow(/HOLD/);
    const foreign = await client.reconcile({ ...input, expectation: { ...input.expectation, invoice_id: "another" } });
    expect(() => check(foreign)).toThrow(/HOLD/);
    const proof = async (change = {}, signer = provider.signer) => {
      const value = { schema: "noshashi.protect.provider-credit/1", provider: context.creditProvider,
        audience: trial.audience, transactionHash: hash, beneficiaryHash: bundle.intent.value.beneficiaryHash,
        reference: "private-ref", settlementHash: report.receiptHash, status: "credited", observedAt: now + 8000, ...change };
      return { value, proof: await signHybridEvidence("provider-credit-observation", value, signer) };
    };
    const credit = await proof();
    expect(check(report, credit)).toMatchObject({ providerCredit: "credited", authorizationGranted: false });
    expect(check(report, credit)).toEqual(check(report, credit));
    for (const patch of [{ issuer: "another", audience: "elsewhere" }, { transactionHash: "A".repeat(64) },
      { settlementHash: "b".repeat(64) }, { beneficiaryHash: "a".repeat(64) }, { observedAt: now - 500000 },
      { observedAt: now + 100000 }, { status: "declined" }, { reference: "another" }]) {
      const bad = await proof(patch);
      expect(() => check(report, bad)).toThrow(/HOLD/);
    }
    const self = await proof({}, guard.signer);
    expect(() => check(report, self, { ...context, creditKeys: guard.trust })).toThrow(/HOLD/);
    expect(() => check(report, credit, { ...context, revoked: new Set([credit.proof.keyIds.ed25519]) })).toThrow(/HOLD/);
    const update = await proof({ observedAt: now + 9000, status: "declined" });
    expect(check(report, update).providerCredit).toBe("declined");
    expect(() => check(report, credit)).toThrow(/outdated/);
    index = 111;
    expect(check(await client.reconcile(input)).ledger).toBe("HOLD");
    index = 102;
    delivered = asset === "XRP" ? "100" : { ...payment.Amount, value: "1" };
    const underpaid = await client.reconcile(input);
    expect(check(underpaid).ledger).toBe("HOLD");
    expect(() => check(underpaid, credit)).toThrow(/HOLD/);
  } finally {
    vi.restoreAllMocks();
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
