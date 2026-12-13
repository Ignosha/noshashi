import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { canonical, decide, sha256, signingHash } from "./guard.ts";
import { issueHybridPassportWithSigner, localHybridEvidenceSigner, signHybridEvidence } from "./hybrid-passport.ts";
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
