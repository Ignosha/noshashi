import { it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";

it("rebuilds for shared browser code and skips an outreach-only commit", () => {
  const cwd = mkdtempSync(join(tmpdir(), "noshashi-build-"));
  const git = (...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
  const script = resolve("scripts/vercel-ignore-build.sh");
  try {
    git("init", "-q");
    git("config", "user.name", "Build test");
    git("config", "user.email", "build@example.invalid");
    git("commit", "--allow-empty", "-qm", "base");
    for (const [path, status] of [["src/lib/continuity/settlement.ts", 1], ["outreach/note.md", 0]]) {
      mkdirSync(join(cwd, dirname(path)), { recursive: true });
      writeFileSync(join(cwd, path), "change");
      git("add", path);
      git("commit", "-qm", "update");
      expect(spawnSync("sh", [script], { cwd, env: { ...process.env, VERCEL_GIT_PREVIOUS_SHA: "HEAD^" } }).status).toBe(status);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
