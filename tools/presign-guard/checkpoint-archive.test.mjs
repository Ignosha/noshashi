import { execFile } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it } from "vitest";
import { auditGenesis } from "./audit-chain.ts";
import { checkpointArchive, checkpointExtension } from "./checkpoint-archive.ts";
import { localHybridEvidenceSigner, signHybridEvidence } from "./hybrid-passport.ts";

const context = "archive-pilot-one";
let work, directory, config, signer;

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "protect-checkpoints-"));
  directory = join(work, "archive");
  mkdirSync(directory);
  const ed = generateKeyPairSync("ed25519"), ml = generateKeyPairSync("ml-dsa-65");
  const publicKeys = { ed25519: ed.publicKey, mlDsa65: ml.publicKey };
  signer = localHybridEvidenceSigner({ ed25519: ed.privateKey, mlDsa65: ml.privateKey }, publicKeys);
  const ed25519PublicKey = join(work, "ed.pem"), mlDsa65PublicKey = join(work, "ml.pem");
  writeFileSync(ed25519PublicKey, ed.publicKey.export({ type: "spki", format: "pem" }));
  writeFileSync(mlDsa65PublicKey, ml.publicKey.export({ type: "spki", format: "pem" }));
  config = { directory, keys: [{ status: "active", ed25519PublicKey, mlDsa65PublicKey }] };
});
afterEach(() => rmSync(work, { recursive: true, force: true }));

const head = (count, hex, owner = context) => ({ ...auditGenesis(owner), count, headHash: hex.repeat(64) });
async function signed(previous, checkpoint) {
  const extension = checkpointExtension(previous, checkpoint);
  return { extension, hybridEvidence: await signHybridEvidence("audit-checkpoint-extension", extension, signer) };
}

it("publishes authenticated advancing generations and idempotently retries the latest publication", async () => {
  const publisher = checkpointArchive(config, context);
  expect(publisher.latest()).toEqual(auditGenesis(context));
  const first = await signed(auditGenesis(context), head(10, "a"));
  const second = await signed(head(10, "a"), head(15, "b"));
  expect(publisher.publish(first)).toEqual(head(10, "a"));
  expect(publisher.publish(await signed(auditGenesis(context), head(10, "a")))).toEqual(head(10, "a"));
  const reader = checkpointArchive({ ...config, minimumCheckpoint: head(10, "a") }, context);
  expect(publisher.publish(second)).toEqual(head(15, "b"));
  expect(reader.latest()).toEqual(head(15, "b"));
  expect(readdirSync(directory).sort()).toEqual(["000000000001.json", "000000000002.json"]);
});

it("rejects stale forks, cross-institution proofs, modified predecessors and retired publications", async () => {
  const publication = await signed(auditGenesis(context), head(10, "a"));
  const archive = checkpointArchive(config, context);
  archive.publish(publication);
  const fork = await signed(auditGenesis(context), head(99, "b"));
  expect(() => archive.publish(fork)).toThrow(/archived head/);
  const crossTenant = await signed(auditGenesis("other-institution"), head(99, "b", "other-institution"));
  expect(() => archive.publish(crossTenant)).toThrow(/authenticated/);
  const next = await signed(head(10, "a"), head(99, "b"));
  const changed = { ...next, extension: { ...next.extension, previous: head(10, "f") } };
  expect(() => archive.publish(changed)).toThrow(/authenticated/);
  const retired = checkpointArchive({ ...config, keys: [{ ...config.keys[0], status: "retired" }] }, context);
  expect(retired.latest()).toEqual(head(10, "a"));
  expect(() => retired.publish(next)).toThrow(/authenticated/);
  const revoked = checkpointArchive({ ...config, revokedKeyIds: [publication.hybridEvidence.keyIds.mlDsa65] }, context);
  expect(() => revoked.latest()).toThrow(/authenticated/);
});

it("rejects a missing internal generation and a rolled-back tail below the separately pinned head", async () => {
  const archive = checkpointArchive(config, context);
  archive.publish(await signed(auditGenesis(context), head(4, "a")));
  archive.publish(await signed(head(4, "a"), head(9, "b")));
  rmSync(join(directory, "000000000001.json"));
  expect(() => archive.latest()).toThrow(/incomplete/);
  rmSync(join(directory, "000000000002.json"));
  const pinned = checkpointArchive({ ...config, minimumCheckpoint: head(9, "b") }, context);
  expect(() => pinned.latest()).toThrow(/pinned minimum/);
});

it("lets exactly one independent publisher advance the same generation", async () => {
  const checkpointConfig = join(work, "publisher.json");
  writeFileSync(checkpointConfig, JSON.stringify({ context, archive: config }));
  const cli = fileURLToPath(new URL("./checkpoint-tool.ts", import.meta.url));
  const run = promisify(execFile);
  const one = await signed(auditGenesis(context), head(1, "c"));
  const two = await signed(auditGenesis(context), head(2, "d"));
  const calls = [one, two].map((extension, index) => {
    const path = join(work, `extension-${index}.json`);
    writeFileSync(path, JSON.stringify(extension));
    return run(process.execPath, [cli, "publish", checkpointConfig, path], { timeout: 3000 });
  });
  const result = await Promise.allSettled(calls);
  expect(result.map(item => item.status).sort()).toEqual(["fulfilled", "rejected"]);
  const accepted = JSON.parse(result.find(item => item.status === "fulfilled").value.stdout);
  expect(checkpointArchive(config, context).latest()).toEqual(accepted);
  expect(readdirSync(directory)).toEqual(["000000000001.json"]);
});
