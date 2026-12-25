import { lstatSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { inspectEncryptedAudit, loadAuditKeys, type AuditEncryptionConfig, type AuditCheckpoint } from "./audit-chain.ts";
import { checkpointArchive, type CheckpointArchiveConfig } from "./checkpoint-archive.ts";
import { checkBroker } from "./broker-check.ts";
import { privateDatabase, readConfig } from "./secure-files.ts";
import { ledgerHostname } from "./ledger.ts";
import { serveGuard, type Config } from "./server.ts";

function provider(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hash || parsed.search) {
    throw new Error("Use dedicated HTTPS sources without embedded credentials");
  }
  return ledgerHostname(parsed);
}

// An exclusive transaction is released on process death. Use only local
// storage with SQLite locking semantics and a private, service-owned parent.
function writerLease(path: string) {
  const filename = privateDatabase(path + ".writer.sqlite", false);
  const original = lstatSync(filename);
  const db = new DatabaseSync(filename);
  try {
    db.exec("BEGIN EXCLUSIVE");
    return {
      current() {
        const stat = lstatSync(filename);
        return stat.isFile() && stat.dev === original.dev && stat.ino === original.ino && stat.nlink === 1;
      },
      release() { db.close(); },
    };
  } catch {
    db.close();
    throw new Error("Exclusive audit writer unavailable");
  }
}

// Refresh on generation publication/removal. A new checkpoint must extend
// the highest authenticated floor observed during this process lifetime.
function watchArchive(path: string, audit: AuditEncryptionConfig, archive: CheckpointArchiveConfig) {
  let floor: AuditCheckpoint | undefined = archive.minimumCheckpoint;
  let previous: string | undefined;
  const keys = loadAuditKeys(audit);
  return () => {
    const dir = lstatSync(archive.directory, { bigint: true });
    if (!dir.isDirectory()) return false;
    const version = [dir.dev, dir.ino, dir.ctimeNs, dir.mtimeNs].join("/");
    if (previous !== version) {
      const head = checkpointArchive({ ...archive, minimumCheckpoint: floor }, audit.context).latest();
      if (head.count > 0) inspectEncryptedAudit(readFileSync(path, "utf8"), keys, audit.context, head);
      floor = head;
      previous = version;
    }
    return true;
  };
}

export async function startManaged(path: string) {
  const config = readConfig(path) as Config;
  const { auditEncryption: audit, tls, managedEvidenceSigner: broker, evaluationAccess: access } = config;
  const archive = audit?.checkpointArchive;
  if (config.profile !== "managed-shadow-v1" || config.shadowOnly !== true || !access || !broker ||
      !config.check?.enabled || config.scopedAccess || config.handlerPrivateKey || config.cosignerPublicKey ||
      config.passportMode !== "hybrid-required" || tls?.mode !== "hybrid-required" || !tls.clientCa ||
      !audit || !archive?.minimumCheckpoint || audit.checkpointPath !== undefined ||
      ![audit, ...(audit.historicalKeys ?? [])].every(key => key.keyFile && key.keyEnv === undefined)) {
    throw new Error("Managed shadow profile requires mutual hybrid TLS, evaluation access, broker, file keys and a pinned archive");
  }
  if (config.servers !== undefined || config.noshashiApi !== undefined) {
    if (!Array.isArray(config.servers) || config.servers.length !== 2 ||
        new Set(config.servers.map(provider)).size !== 2 || !config.noshashiApi) throw new Error("Supply two independent HTTPS providers and screening together");
    provider(config.noshashiApi);
  }
  const key = lstatSync(tls.key);
  if (!key.isFile() || key.nlink !== 1 || key.mode & 0o077 || (key.uid !== 0 && key.uid !== process.getuid?.())) {
    throw new Error("Private TLS key file required");
  }
  const socket = broker.socketPath;
  const currentArchive = watchArchive(config.auditLog, audit, archive);
  const lease = writerLease(config.auditLog);
  let lostLease = false;
  function healthy() {
    try {
      if (!lease.current()) lostLease = true;
    } catch { lostLease = true; }
    try {
      return !lostLease && lstatSync(socket).isSocket() && currentArchive();
    } catch { return false; }
  }
  try {
    if (!currentArchive() || !healthy()) throw new Error("Managed dependencies unavailable");
    await checkBroker(config);
    const server = serveGuard(config, healthy);
    server.once("close", lease.release);
    return server;
  } catch (error) {
    lease.release();
    throw error;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (process.argv.length !== 3) throw new Error("Config required");
    await startManaged(process.argv[2]);
  } catch {
    console.error("Managed Guard startup refused. Check the profile, credentials, writer lease, broker and audit archive.");
    process.exitCode = 1;
  }
}
