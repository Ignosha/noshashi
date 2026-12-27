import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { controlArchiveFixture } from "./fixtures/control-archive.mjs";
import { verifyControlArchive } from "./verify-control-archive.mjs";

const [output] = process.argv.slice(2);
if (!output || process.argv.length !== 3) {
  throw new Error("Usage: node scripts/prepare-control-archive-acceptance.mjs NEW_DIRECTORY");
}

const { archive, keys } = controlArchiveFixture();
const altered = structuredClone(archive);
altered.controls.issuerGlobalFreeze = true;
altered.controls.evidence.issuer.globalFreeze = true;

const good = verifyControlArchive(archive, keys.publicKey);
if (good?.authorizationGranted !== false || verifyControlArchive(altered, keys.publicKey) !== null) {
  throw new Error("Acceptance fixtures did not produce the expected verifier results.");
}

await mkdir(output, { mode: 0o700 });
const files = {
  "synthetic-signed.json": JSON.stringify(archive, null, 2),
  "synthetic-altered.json": JSON.stringify(altered, null, 2),
  "synthetic-public-key.pem": keys.publicKey.export({ type: "spki", format: "pem" }),
};
for (const [name, body] of Object.entries(files)) {
  await writeFile(join(output, name), body, { flag: "wx", mode: 0o600 });
}
console.log(JSON.stringify({
  output,
  syntheticTestEvidence: true,
  expectedTransactionHash: good.transactionHash,
  expectedLedgerIndex: good.ledgerIndex,
  expectedSignerFingerprint: good.keyId,
}, null, 2));
