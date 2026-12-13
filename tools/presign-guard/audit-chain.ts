import { secret } from "./secure-files.ts";
import { canonical, sha256 } from "./guard.ts";
import { decryptEvidence, encryptEvidence, type EvidenceEnvelope } from "./evidence-encryption.ts";
import type { CheckpointArchiveConfig } from "./checkpoint-archive.ts";

export const AUDIT_GENESIS = "0".repeat(64);
const HASH = /^[a-f0-9]{64}$/;
const SCHEMA = "noshashi.protect.audit-checkpoint/1";

export type AuditCheckpoint = {
  schema: typeof SCHEMA;
  context: string;
  count: number;
  headHash: string;
};
type AuditKey = { keyId: string; keyEnv?: string; keyFile?: string };
export type AuditEncryptionConfig = AuditKey & {
  context: string;
  historicalKeys?: AuditKey[];
  checkpointPath?: string;
  checkpointArchive?: CheckpointArchiveConfig;
};

export function auditGenesis(context: string): AuditCheckpoint {
  return { schema: SCHEMA, context, count: 0, headHash: AUDIT_GENESIS };
}

export function isAuditCheckpoint(value: unknown, context: string): value is AuditCheckpoint {
  if (!value || typeof value !== "object") return false;
  const checkpoint = value as Partial<AuditCheckpoint>;
  return checkpoint.schema === SCHEMA && checkpoint.context === context && typeof checkpoint.count === "number" &&
    Number.isSafeInteger(checkpoint.count) && checkpoint.count >= 0 &&
    typeof checkpoint.headHash === "string" && HASH.test(checkpoint.headHash) &&
    (checkpoint.count === 0 ? checkpoint.headHash === AUDIT_GENESIS : checkpoint.headHash !== AUDIT_GENESIS);
}

export function loadAuditKeys(config: AuditEncryptionConfig, env = process.env): Map<string, Buffer> {
  const keys = new Map<string, Buffer>();
  if (typeof config.context !== "string" || !config.context || config.context.length > 256) throw new Error("Invalid audit context");
  for (const { keyId, keyEnv, keyFile } of [config, ...(config.historicalKeys ?? [])]) {
    if ((keyEnv === undefined) === (keyFile === undefined) || typeof keyId !== "string" ||
        !/^[A-Za-z0-9._-]{1,80}$/.test(keyId) || keys.has(keyId)) {
      throw new Error("Invalid or duplicate audit key configuration");
    }
    const raw = typeof keyEnv === "string" && keyEnv ? env[keyEnv] : undefined;
    const key = keyFile !== undefined ? secret(keyFile) :
      raw && /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : null;
    if (!key) throw new Error("Invalid audit key configuration");
    if ([...keys.values()].some(previous => previous.equals(key))) throw new Error("Audit key IDs must use distinct key material");
    keys.set(keyId, key);
  }
  return keys;
}

export function auditRecords(text: string): string[] {
  if (!text) return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function verifyAuditEntry(value: unknown, previousHash: string): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid audit record");
  const { entryHash, ...body } = value as Record<string, unknown>;
  if (typeof entryHash !== "string" || !HASH.test(entryHash) || body.prevHash !== previousHash ||
      sha256(canonical(body)) !== entryHash) throw new Error("Audit chain invalid");
  return entryHash;
}

/** The expected checkpoint must be obtained from an independently trusted store. */
export function inspectEncryptedAudit(
  text: string,
  keys: ReadonlyMap<string, Buffer>,
  context: string,
  expected?: AuditCheckpoint,
): AuditCheckpoint {
  if (!context || context.length > 256) throw new Error("Invalid audit context");
  if (expected !== undefined && !isAuditCheckpoint(expected, context)) throw new Error("Invalid external audit checkpoint");
  const lines = auditRecords(text);
  if (expected && lines.length < expected.count) throw new Error("Audit log is shorter than its external checkpoint");
  let headHash = AUDIT_GENESIS;
  for (const [index, line] of lines.entries()) {
    const envelope = JSON.parse(line) as EvidenceEnvelope;
    const key = keys.get(envelope?.keyId);
    if (!key) throw new Error("Unknown audit key ID");
    headHash = verifyAuditEntry(decryptEvidence(envelope, key, envelope.keyId, context), headHash);
    if (expected && index + 1 === expected.count && headHash !== expected.headHash) {
      throw new Error("Audit log does not match its external checkpoint");
    }
  }
  return { schema: SCHEMA, context, count: lines.length, headHash };
}

/** Convert a verified offline plaintext chain while preserving the count and every entry hash. */
export function migratePlaintextAudit(text: string, key: Buffer, keyId: string, context: string) {
  let headHash = AUDIT_GENESIS;
  const lines = auditRecords(text);
  const encrypted = lines.map(line => {
    const entry: unknown = JSON.parse(line);
    headHash = verifyAuditEntry(entry, headHash);
    return JSON.stringify(encryptEvidence(entry, key, keyId, context));
  });
  return {
    text: encrypted.length ? encrypted.join("\n") + "\n" : "",
    checkpoint: { schema: SCHEMA, context, count: lines.length, headHash } satisfies AuditCheckpoint,
  };
}
