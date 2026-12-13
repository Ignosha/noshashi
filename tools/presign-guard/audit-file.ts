import { closeSync, constants as flags, fstatSync, fsyncSync, lstatSync, openSync,
  readFileSync, writeFileSync, type BigIntStats } from "node:fs";
import { dirname } from "node:path";

function validate(stat: BigIntStats) {
  if (!stat.isFile() || stat.nlink !== 1n) throw new Error("Audit requires a regular file without links");
  return stat;
}

function snapshot(path: string) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  return stat && validate(stat);
}

function unchanged(before?: BigIntStats, after?: BigIntStats) {
  if (!before || !after) return before === after;
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size &&
    before.ctimeNs === after.ctimeNs && before.mtimeNs === after.mtimeNs;
}

// One writer on a private local volume. Metadata is a runtime drift detector,
// not a replacement for signed off-host checkpoints and authenticated replay.
export function openAuditFile(path: string) {
  let expected = snapshot(path);
  let failed = false;
  function assertCurrent(current?: BigIntStats) {
    if (!unchanged(expected, current)) throw new Error("Audit file changed outside the writer");
  }
  const safe = flags.O_NOFOLLOW | flags.O_NONBLOCK;
  let text = "";
  if (expected) {
    const fd = openSync(path, flags.O_RDONLY | safe);
    try {
      assertCurrent(fstatSync(fd, { bigint: true }));
      text = readFileSync(fd, "utf8");
      assertCurrent(snapshot(path));
    } finally { closeSync(fd); }
  }

  function healthy() {
    if (failed) return false;
    try { assertCurrent(snapshot(path)); }
    catch { failed = true; }
    return !failed;
  }

  function append(line: string) {
    if (!healthy()) throw new Error("Audit file unavailable");
    try {
      const create = !expected;
      const fd = openSync(path, flags.O_WRONLY | flags.O_APPEND | safe |
        (create ? flags.O_CREAT | flags.O_EXCL : 0), 0o600);
      try {
        const before = validate(fstatSync(fd, { bigint: true }));
        if (!create) assertCurrent(before);
        writeFileSync(fd, line);
        fsyncSync(fd);
        const after = validate(fstatSync(fd, { bigint: true }));
        if (after.size !== before.size + BigInt(Buffer.byteLength(line))) throw new Error("Unexpected audit file length");
        expected = after;
      } finally { closeSync(fd); }
      if (create && process.platform !== "win32") {
        const parent = openSync(dirname(path), flags.O_RDONLY | flags.O_DIRECTORY);
        try { fsyncSync(parent); } finally { closeSync(parent); }
      }
      assertCurrent(snapshot(path));
    } catch (error) {
      failed = true;
      throw error;
    }
  }
  return { text, append, healthy };
}
