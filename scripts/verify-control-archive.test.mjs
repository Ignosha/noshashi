import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main, verifyControlArchive } from "./verify-control-archive.mjs";
import { verifyControlArchiveFiles } from "../src/lib/desk/control-archive.mjs";

import { attestControlEvidence } from "./evidence-receipt.mjs";
import { controlArchiveFixture as fixture } from "./fixtures/control-archive.mjs";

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
  // Ed25519 SPKI has one padding character. Flip an unused base64 bit.
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const alias = (await pem(keys.publicKey).text()).replace(/(.)=\n-----END/, (_, last) =>
    alphabet[alphabet.indexOf(last) + 1] + "=\n-----END");
  const json = (data) => new Blob([JSON.stringify(data)]);
  const key = pem(keys.publicKey);
  assert.equal((await verifyControlArchiveFiles(json(archive), key))?.ledgerIndex, 123);
  assert.equal(await verifyControlArchiveFiles(json(archive), new Blob([alias])), null);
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

test("native acceptance kit exports only public fixtures and refuses reuse", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { readdir, rm } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const root = await mkdtemp(join(tmpdir(), "desk-kit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const output = join(root, "kit");
  const script = fileURLToPath(new URL("./prepare-control-archive-acceptance.mjs", import.meta.url));
  const generate = () => execFileSync(process.execPath, [script, output], {
    encoding: "utf8", stdio: "pipe",
  });
  const meta = JSON.parse(generate());
  assert.throws(generate, /EEXIST/);
  assert.deepEqual((await readdir(output)).sort(), [
    "synthetic-altered.json", "synthetic-public-key.pem", "synthetic-signed.json",
  ]);
  const check = (kind) => main([
    "--input", join(output, `synthetic-${kind}.json`),
    "--public-key", join(output, "synthetic-public-key.pem"),
  ]);
  const result = await check("signed");
  assert.equal(result.authorizationGranted, false);
  assert.equal(result.keyId, meta.expectedSignerFingerprint);
  assert.equal(result.transactionHash, meta.expectedTransactionHash);
  assert.equal(result.ledgerIndex, meta.expectedLedgerIndex);
  await assert.rejects(check("altered"), /failed closed/);
});

test("CLI rejects private keys and ambiguous trust files", async (t) => {
  const { rm } = await import("node:fs/promises");
  const { archive, keys } = fixture();
  const root = await mkdtemp(join(tmpdir(), "desk-trust-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = join(root, "archive.json");
  const key = join(root, "trusted.pem");
  await writeFile(input, JSON.stringify(archive));
  const pem = keys.publicKey.export({ type: "spki", format: "pem" });
  const verify = () => main(["--input", input, "--public-key", key]);
  await writeFile(key, pem.replaceAll("\n", "\r\n"));
  assert.equal((await verify()).status, "VERIFIED_EVIDENCE");
  for (const invalid of [
    keys.privateKey.export({ type: "pkcs8", format: "pem" }),
    pem + pem,
    pem + "unexpected",
  ]) {
    await writeFile(key, invalid);
    await assert.rejects(verify(), /invalid/);
  }
});

test("newer control settings must match their source and older archives show them as not recorded", async () => {
  const { archive, keys } = fixture();
  const key = new Blob([keys.publicKey.export({ type: "spki", format: "pem" })]);
  const read = (data) => verifyControlArchiveFiles(new Blob([JSON.stringify(data)]), key);
  const old = await read(archive);
  assert.equal(old.controls.trustLineAuthorized, true);
  assert.equal(old.controls.destinationDepositAuth, null);
  assert.equal(old.controls.issuerAllowClawback, null);

  const build = (summary, source) => {
    const controls = structuredClone(archive.controls);
    Object.assign(controls, { destinationDepositAuth: summary, issuerAllowClawback: false });
    controls.evidence.issuer.allowClawback = false;
    if (source !== undefined) controls.evidence.destination.depositAuth = source;
    return { ...archive, controls,
      controlAttestation: attestControlEvidence(archive.caseReview.receipt, controls, keys.privateKey) };
  };
  assert.equal((await read(build(true, true))).controls.destinationDepositAuth, true);
  assert.equal(verifyControlArchive(build(true, true), keys.publicKey).status, "VERIFIED_EVIDENCE");
  for (const [summary, source] of [[false, true], [true, undefined], [null, null]])
    assert.throws(() => build(summary, source), /INCONSISTENT_CONTROL_EVIDENCE/);
});
