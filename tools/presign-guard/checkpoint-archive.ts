import { createPublicKey, randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, linkSync, openSync, readFileSync, readSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { auditGenesis, isAuditCheckpoint, type AuditCheckpoint, type AuditEncryptionConfig } from "./audit-chain.ts";
import { canonical } from "./guard.ts";
import { verifyTrustedHybridEvidence, type HybridEvidenceProof, type TrustedHybridPair } from "./hybrid-passport.ts";

const extensionSchema = "noshashi.protect.audit-checkpoint-extension/1";
const namePattern = /^\d{12}\.json$/;
export const maxCheckpointBytes = 16_384;

export type CheckpointArchiveConfig = {
  directory: string;
  keys: { ed25519PublicKey: string; mlDsa65PublicKey: string; status: TrustedHybridPair["status"] }[];
  revokedKeyIds?: string[];
  minimumCheckpoint?: AuditCheckpoint;
};

export type CheckpointExtension = {
  schema: typeof extensionSchema;
  previous: AuditCheckpoint;
  checkpoint: AuditCheckpoint;
};

export type SignedCheckpointExtension = { extension: CheckpointExtension; hybridEvidence: HybridEvidenceProof };

export function checkpointExtension(previous: AuditCheckpoint, checkpoint: AuditCheckpoint): CheckpointExtension {
  if (!isAuditCheckpoint(previous, checkpoint.context) || !isAuditCheckpoint(checkpoint, checkpoint.context) ||
      previous.count >= checkpoint.count || previous.headHash === checkpoint.headHash) throw new Error("Checkpoint must advance the audit chain");
  return { schema: extensionSchema, previous, checkpoint };
}

export function readCheckpointFile(path: string): unknown {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > maxCheckpointBytes) throw new Error("Invalid checkpoint file");
    const bytes = Buffer.alloc(maxCheckpointBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = readSync(fd, bytes, length, bytes.length - length, null);
      if (!read) break;
      length += read;
    }
    if (length > maxCheckpointBytes) throw new Error("Invalid checkpoint file");
    return JSON.parse(bytes.toString("utf8", 0, length));
  } finally { closeSync(fd); }
}

function syncDirectory(directory: string) {
  const fd = openSync(directory, constants.O_RDONLY | constants.O_DIRECTORY);
  try { fsyncSync(fd); }
  finally { closeSync(fd); }
}

function same(a: AuditCheckpoint, b: AuditCheckpoint) {
  return a.count === b.count && a.headHash === b.headHash && a.context === b.context;
}

/** Archive on a separately administered local volume. Publication uses exclusive, durable generation files. */
export function checkpointArchive(config: CheckpointArchiveConfig, context: string) {
  if (!config || typeof config.directory !== "string" || !isAbsolute(config.directory) || typeof context !== "string" || !context || context.length > 256 ||
      !Array.isArray(config.keys) || !config.keys.length || config.keys.length > 32 ||
      (config.minimumCheckpoint !== undefined && !isAuditCheckpoint(config.minimumCheckpoint, context))) throw new Error("Invalid checkpoint archive configuration");
  const { directory, minimumCheckpoint } = config;
  const pairs: TrustedHybridPair[] = config.keys.map(({ status, ed25519PublicKey, mlDsa65PublicKey }) => {
    if (!["active", "retired", "revoked"].includes(status)) throw new Error("Invalid checkpoint trust status");
    const ed25519 = createPublicKey(readFileSync(ed25519PublicKey));
    const mlDsa65 = createPublicKey(readFileSync(mlDsa65PublicKey));
    if (ed25519.asymmetricKeyType !== "ed25519" || String(mlDsa65.asymmetricKeyType) !== "ml-dsa-65") throw new Error("Invalid checkpoint verification keys");
    return { status, keys: { ed25519, mlDsa65 } };
  });
  const active = pairs.filter(pair => pair.status === "active");
  const revocations = config.revokedKeyIds ?? [];
  if (!Array.isArray(revocations) || revocations.some(id => typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id))) throw new Error("Invalid checkpoint key revocations");
  const revoked = new Set(revocations);

  function verify(value: unknown, trust: readonly TrustedHybridPair[]): SignedCheckpointExtension {
    const envelope = value as Partial<SignedCheckpointExtension> | null;
    const extension = envelope?.extension;
    if (!extension || extension.schema !== extensionSchema || !isAuditCheckpoint(extension.previous, context) ||
        !isAuditCheckpoint(extension.checkpoint, context) || extension.previous.count >= extension.checkpoint.count ||
        extension.previous.headHash === extension.checkpoint.headHash || !envelope?.hybridEvidence ||
        !verifyTrustedHybridEvidence("audit-checkpoint-extension", extension, envelope.hybridEvidence, trust, revoked)) {
      throw new Error("Checkpoint extension could not be authenticated");
    }
    return { extension, hybridEvidence: envelope.hybridEvidence };
  }

  const generation = (index: number) => `${String(index).padStart(12, "0")}.json`;
  function read() {
    const names = readdirSync(directory).filter(name => !name.startsWith(".pending-")).sort();
    let head = auditGenesis(context);
    let last: SignedCheckpointExtension | undefined;
    let anchored = !minimumCheckpoint || same(head, minimumCheckpoint);
    for (const [index, name] of names.entries()) {
      if (!namePattern.test(name) || name !== generation(index + 1)) throw new Error("Checkpoint archive generations are incomplete");
      last = verify(readCheckpointFile(join(directory, name)), pairs);
      if (!same(last.extension.previous, head)) throw new Error("Checkpoint archive chain is inconsistent");
      head = last.extension.checkpoint;
      if (minimumCheckpoint && same(head, minimumCheckpoint)) anchored = true;
    }
    if (!anchored) throw new Error("Checkpoint archive has lost its pinned minimum checkpoint");
    return { head, generation: names.length, last };
  }

  function publish(value: unknown) {
    const { head, generation: next, last } = read();
    const candidate = verify(value, pairs);
    const alreadyPublished = (current?: SignedCheckpointExtension) => current && canonical(current.extension) === canonical(candidate.extension);
    if (alreadyPublished(last)) {
      syncDirectory(directory);
      return head;
    }
    // Retired pairs can authenticate history and retries only.
    verify(candidate, active);
    if (!same(candidate.extension.previous, head)) throw new Error("Checkpoint extension does not advance the archived head");
    const encoded = `${canonical(candidate)}\n`;
    if (Buffer.byteLength(encoded) > maxCheckpointBytes) throw new Error("Checkpoint extension exceeds archive limit");
    const stage = join(directory, `.pending-${randomUUID()}`);
    const fd = openSync(stage, "wx", 0o640);
    try {
      try { writeFileSync(fd, encoded); fsyncSync(fd); }
      finally { closeSync(fd); }
      try { linkSync(stage, join(directory, generation(next + 1))); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !alreadyPublished(read().last)) throw error;
      }
      syncDirectory(directory);
      return candidate.extension.checkpoint;
    } finally { unlinkSync(stage); }
  }

  return { latest: () => read().head, publish };
}

export function expectedAuditCheckpoint(config: AuditEncryptionConfig): AuditCheckpoint | undefined {
  if (config.checkpointArchive !== undefined) {
    if (config.checkpointPath !== undefined) throw new Error("Configure one audit checkpoint source");
    return checkpointArchive(config.checkpointArchive, config.context).latest();
  }
  if (config.checkpointPath === undefined) return undefined;
  const expected = JSON.parse(readFileSync(config.checkpointPath, "utf8"));
  if (!isAuditCheckpoint(expected, config.context)) throw new Error("Invalid external audit checkpoint");
  return expected;
}
