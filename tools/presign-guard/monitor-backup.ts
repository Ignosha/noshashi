import { createHash } from "node:crypto";
import { chmodSync, closeSync, copyFileSync, createReadStream, existsSync, fsyncSync, linkSync, lstatSync,
  mkdtempSync, openSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { configureMonitor, readConfig } from "./monitor-config.ts";

async function digest(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

function sync(path: string) {
  const fd = openSync(path, "r");
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function ensureStandalone(path: string) {
  if (["-shm", "-wal", "-journal"].some(suffix => existsSync(path + suffix))) {
    throw new Error("Choose a fresh snapshot path without SQLite sidecars");
  }
}

// Build and validate in a private sibling directory. Only a verified, complete
// database may become visible at the destination. The hard link refuses overwrite.
export async function monitorBackup(config: string, destination: string, restore?: { source: string; sha256: string }) {
  const parent = dirname(destination);
  const directory = lstatSync(parent);
  if (!isAbsolute(destination) || !directory.isDirectory() || directory.uid !== process.getuid?.() || directory.mode & 0o077) {
    throw new Error("Use a private, service-owned destination directory");
  }
  const scratch = mkdtempSync(join(parent, ".protect-snapshot-"));
  const candidate = join(scratch, "monitor.sqlite");
  try {
    if (restore) {
      const file = lstatSync(restore.source);
      if (!file.isFile() || file.mode & 0o077 || !/^[a-f0-9]{64}$/.test(restore.sha256)) throw new Error("Private snapshot and SHA-256 required");
      ensureStandalone(restore.source);
      copyFileSync(restore.source, candidate);
    } else {
      const source = (readConfig(config) as { database: string }).database;
      if (!source) throw new Error("Source database required");
      const { store } = configureMonitor(config, undefined, source);
      try { store.snapshot(candidate); } finally { store.close(); }
    }
    chmodSync(candidate, 0o600);
    const sha256 = await digest(candidate);
    if (restore && sha256 !== restore.sha256) throw new Error("Snapshot digest mismatch");
    const { store } = configureMonitor(config, undefined, candidate);
    let summary;
    try { summary = store.verifySnapshot(); } finally { store.close(); }
    sync(candidate);
    ensureStandalone(destination);
    linkSync(candidate, destination);
    sync(parent);
    return { sha256, ...summary };
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [command, config, destination, source, sha256, ...extra] = process.argv.slice(2);
  if (!config || !destination || extra.length || !(command === "backup" && !source && !sha256 || command === "restore" && source && sha256)) {
    throw new Error("Usage: monitor-backup.ts backup CONFIG NEW_FILE | restore CONFIG NEW_FILE BACKUP TRUSTED_SHA256");
  }
  try {
    const result = await monitorBackup(config, destination, command === "restore" ? { source, sha256 } : undefined);
    console.log(JSON.stringify(result));
  } catch {
    console.error("Snapshot operation failed. Check private paths, free space, key binding and integrity. Verify the destination before retrying.");
    process.exitCode = 1;
  }
}
