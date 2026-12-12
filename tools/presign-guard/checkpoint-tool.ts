import { checkpointArchive, readCheckpointFile, type CheckpointArchiveConfig } from "./checkpoint-archive.ts";

const [command, configPath, proofFile, ...extra] = process.argv.slice(2);
if (!configPath || !["latest", "publish"].includes(command) || (command === "publish") !== !!proofFile || extra.length) {
  console.error("Usage: node tools/presign-guard/checkpoint-tool.ts latest CONFIG | publish CONFIG SIGNED_EXTENSION");
  process.exit(2);
}
try {
  const config = readCheckpointFile(configPath) as { context: string; archive: CheckpointArchiveConfig };
  const archive = checkpointArchive(config.archive, config.context);
  const checkpoint = command === "publish" ? archive.publish(readCheckpointFile(proofFile)) : archive.latest();
  console.log(JSON.stringify(checkpoint));
} catch {
  console.error("Checkpoint operation failed. Check the archive, trust configuration and signed extension.");
  process.exitCode = 1;
}
