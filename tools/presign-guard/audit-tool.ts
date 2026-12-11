// Offline operator tool. Stdout contains the checkpoint only, never records or key material.
import { readFileSync, writeFileSync } from "node:fs";
import { inspectEncryptedAudit, loadAuditKeys, migratePlaintextAudit } from "./audit-chain.ts";
import type { Config } from "./server.ts";

const [command, configPath, source] = process.argv.slice(2);
if (!configPath || (command !== "inspect" && command !== "migrate") || (command === "migrate" && !source)) {
  console.error("Usage: node tools/presign-guard/audit-tool.ts inspect CONFIG | migrate CONFIG PLAINTEXT_SOURCE");
  process.exit(2);
}
try {
  const config = JSON.parse(readFileSync(configPath, "utf8")) as Config;
  if (!config.auditEncryption) throw new Error("Audit encryption configuration required");
  const { keyId, context, checkpointPath } = config.auditEncryption;
  const keys = loadAuditKeys(config.auditEncryption);
  const expected = checkpointPath === undefined ? undefined : JSON.parse(readFileSync(checkpointPath, "utf8"));
  if (command === "migrate") {
    const result = migratePlaintextAudit(readFileSync(source, "utf8"), keys.get(keyId)!, keyId, context);
    const checkpoint = inspectEncryptedAudit(result.text, keys, context, expected ?? result.checkpoint);
    writeFileSync(config.auditLog, result.text, { flag: "wx", mode: 0o600, flush: true });
    console.log(JSON.stringify(checkpoint));
  } else {
    console.log(JSON.stringify(inspectEncryptedAudit(readFileSync(config.auditLog, "utf8"), keys, context, expected)));
  }
} catch {
  console.error("Audit operation failed. Check paths, key configuration, and chain integrity.");
  process.exitCode = 1;
}
