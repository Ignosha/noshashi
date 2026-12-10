import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  attestControlEvidence,
  attestEvidenceReceipt,
  createEvidenceReceipt,
} from "./evidence-receipt.mjs";
import { main, verifyControlArchive } from "./verify-control-archive.mjs";
import { verifyControlArchiveFiles } from "../src/lib/desk/control-archive.mjs";

const holder = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
const issuer = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
const ledgerHash = "B".repeat(64);
const evidenceSources = ["provider-a", "provider-b"];

function fixture() {
  const keys = generateKeyPairSync("ed25519");
  const receipt = createEvidenceReceipt({
    schema: "noshashi.autopsy.v1",
    status: "VERIFIED_FACT",
    validated: true,
    simulated: false,
    hash: "A".repeat(64),
    ledgerHash,
    ledgerIndex: 123,
    provenance: "two-rpc-providers",
    evidenceSources,
    network: "xrpl-mainnet",
    resultCode: "tesSUCCESS",
    disposition: "SUCCESS",
    paymentDestination: holder,
    paymentAsset: { issuer, currency: "USD" },
  });
  const pinned = { status: "CORROBORATED", ledgerHash, ledgerIndex: 123, evidenceSources };
  const controls = {
    ...pinned,
    schema: "noshashi.xrpl.payment-controls.research.v0",
    authorizationGranted: false,
    requireDestinationTag: false,
    issuerGlobalFreeze: false,
    issuerRequireAuth: true,
    trustLineFrozen: false,
    trustLineAuthorized: true,
    issuerDeepFrozen: false,
    holderDeepFrozen: false,
    issuerAuthorizationConditionMet: true,
    evidence: {
      destination: {
        ...pinned,
        schema: "noshashi.xrpl.account-root.corroborated.v0",
        account: holder,
        requireDestinationTag: false,
      },
      issuer: {
        ...pinned,
        schema: "noshashi.xrpl.account-root.corroborated.v0",
        account: issuer,
        globalFreeze: false,
        requireAuth: true,
      },
      trustLine: {
        ...pinned,
        schema: "noshashi.xrpl.trustline.corroborated.v1",
        holder,
        issuer,
        currency: "USD",
        trustLineFrozen: false,
        trustLineAuthorized: true,
        issuerDeepFrozen: false,
        holderDeepFrozen: false,
      },
    },
  };
  return {
    keys,
    archive: {
      schema: "noshashi.case-ledger-controls.research.v0",
      verdict: "HOLD",
      authorizationGranted: false,
      controlEvidenceAuthenticated: false,
      caseReview: {
        receipt,
        evidenceAttestation: attestEvidenceReceipt(receipt, keys.privateKey),
      },
      controls,
      controlAttestation: attestControlEvidence(receipt, controls, keys.privateKey),
    },
  };
}

test("verifies both signatures without granting case approval", () => {
  const { archive, keys } = fixture();
  const result = verifyControlArchive(archive, keys.publicKey);
  assert.equal(result.status, "VERIFIED_EVIDENCE");
  assert.equal(result.authorizationGranted, false);
  assert.equal(result.transactionHash, "A".repeat(64));
  assert.equal(result.keyId, archive.controlAttestation.keyId);
});

test("fails closed for tampering, missing proof, or an untrusted key", () => {
  const { archive, keys } = fixture();
  const other = generateKeyPairSync("ed25519");
  assert.equal(verifyControlArchive(archive, other.publicKey), null);
  assert.equal(verifyControlArchive({ ...archive, controlAttestation: null }, keys.publicKey), null);
  assert.equal(verifyControlArchive({ ...archive, authorizationGranted: true }, keys.publicKey), null);
  assert.equal(
    verifyControlArchive({ ...archive, controls: { ...archive.controls, issuerGlobalFreeze: true } }, keys.publicKey),
    null,
  );
});

test("Ledger Desk Web Crypto verifies the same archive and rejects missing or altered evidence", async () => {
  const { archive, keys } = fixture();
  const pem = (key) => new Blob([key.export({ type: "spki", format: "pem" })]);
  const json = (data) => new Blob([JSON.stringify(data)]);
  const key = pem(keys.publicKey);
  assert.equal((await verifyControlArchiveFiles(json(archive), key))?.ledgerIndex, 123);
  assert.equal(await verifyControlArchiveFiles(json(archive), pem(generateKeyPairSync("ed25519").publicKey)), null);
  assert.equal(await verifyControlArchiveFiles(json({ ...archive, controlAttestation: null }), key), null);
  assert.equal(await verifyControlArchiveFiles(json({ ...archive, controls: { ...archive.controls, issuerGlobalFreeze: true } }), key), null);
  assert.equal(await verifyControlArchiveFiles(new Blob([" ".repeat(65_537)]), key), null);
});

test("CLI reads a bounded archive and independently supplied Ed25519 key", async () => {
  const { archive, keys } = fixture();
  const directory = await mkdtemp(join(tmpdir(), "noshashi-control-archive-"));
  const archivePath = join(directory, "archive.json");
  const keyPath = join(directory, "trusted.pem");
  await writeFile(archivePath, JSON.stringify(archive));
  await writeFile(keyPath, keys.publicKey.export({ type: "spki", format: "pem" }));
  const result = await main(["--input", archivePath, "--public-key", keyPath]);
  assert.equal(result.status, "VERIFIED_EVIDENCE");
  await assert.rejects(
    main(["--input", archivePath, "--public-key", archivePath]),
    /invalid|Ed25519/i,
  );
});
