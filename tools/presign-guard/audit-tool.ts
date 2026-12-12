// Offline operator tool. Stdout contains the checkpoint only, never records or key material.
import { readFileSync, writeFileSync } from "node:fs";
import { inspectEncryptedAudit, loadAuditKeys, migratePlaintextAudit } from "./audit-chain.ts";
import { signHybridEvidence } from "./hybrid-passport.ts";
import { managedHybridSigner } from "./managed-signer.ts";
import { checkpointExtension, expectedAuditCheckpoint } from "./checkpoint-archive.ts";
import type { Config } from "./server.ts";

const [command, configPath, source] = process.argv.slice(2);
if (!configPath || !["inspect", "migrate", "attest", "attest-extension"].includes(command) || (command === "migrate" && !source)) {
  console.error("Usage: node tools/presign-guard/audit-tool.ts inspect CONFIG | migrate CONFIG PLAINTEXT_SOURCE | attest CONFIG | attest-extension CONFIG");
  process.exit(2);
}
try {
  const config = JSON.parse(readFileSync(configPath, "utf8")) as Config;
  if (!config.auditEncryption) throw new Error("Audit encryption configuration required");
  const { keyId, context, checkpointArchive } = config.auditEncryption;
  const keys = loadAuditKeys(config.auditEncryption);
  const expected = expectedAuditCheckpoint(config.auditEncryption);
  if (command === "migrate") {
    const result = migratePlaintextAudit(readFileSync(source, "utf8"), keys.get(keyId)!, keyId, context);
    const checkpoint = inspectEncryptedAudit(result.text, keys, context, expected ?? result.checkpoint);
    writeFileSync(config.auditLog, result.text, { flag: "wx", mode: 0o600, flush: true });
    console.log(JSON.stringify(checkpoint));
  } else {
    const checkpoint = inspectEncryptedAudit(readFileSync(config.auditLog, "utf8"), keys, context, expected);
    if (command === "attest" || command === "attest-extension") {
      if (config.passportMode !== "hybrid-required" || config.managedEvidenceSigner?.institution !== context) {
        throw new Error("Checkpoint attestation requires an institution-bound managed signer");
      }
      const signer = managedHybridSigner(config.managedEvidenceSigner);
      if (command === "attest-extension") {
        if (!checkpointArchive || !expected) throw new Error("A verified archive is required for a checkpoint extension");
        const extension = checkpointExtension(expected, checkpoint);
        const hybridEvidence = await signHybridEvidence("audit-checkpoint-extension", extension, signer);
        console.log(JSON.stringify({ extension, hybridEvidence }));
      } else {
        const hybridEvidence = await signHybridEvidence("audit-checkpoint", checkpoint, signer);
        console.log(JSON.stringify({ checkpoint, hybridEvidence }));
      }
    } else console.log(JSON.stringify(checkpoint));
  }
} catch {
  console.error("Audit operation failed. Check paths, key configuration, and chain integrity.");
  process.exitCode = 1;
}
