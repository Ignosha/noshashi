import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = new URL("./container-scan-summary.mjs", import.meta.url);
const runtime = new URL("./runtime-package.mjs", import.meta.url);
const image = "sha256:" + "a".repeat(64);
const config = "sha256:" + "b".repeat(64);
function scan(matches, requireClearance = true, source = config, ignoredMatches = []) {
  const dir = mkdtempSync(join(tmpdir(), "protect-security-test-"));
  try {
    const path = join(dir, "scan.json");
    writeFileSync(path, JSON.stringify({ source: { target: { imageID: source } }, descriptor: { name: "grype", version: "test" }, matches, ignoredMatches }));
    return spawnSync(process.execPath, [script.pathname, path, image, config, ...(requireClearance ? ["--require-release-clearance"] : [])], { encoding: "utf8" });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const match = severity => ({ vulnerability: { id: "TEST", severity, fix: { state: "not-fixed" } }, artifact: { name: "test-package", version: "1" } });
test("production threshold fails closed for Critical, High and Unknown", () => {
  for (const severity of ["High", "Critical", "Unknown", "Unrecognized"]) {
    const result = scan([match(severity)]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /BLOCKED/);
  }
});
test("evaluation scan still reports unresolved findings without shielding release", () => {
  const result = scan([match("High")], false);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /BLOCKED/);
  assert.match(result.stdout, /None reported/);
});
test("clean or medium-only report is not full production approval", () => {
  for (const matches of [[], [match("Medium")]]) {
    const result = scan(matches);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Independent review and institution-side tests/);
  }
});
test("mismatched image or ignored match prevents clearance", () => {
  assert.notEqual(scan([], true, image).status, 0);
  assert.notEqual(scan([], true, config, [match("High")]).status, 0);
});
test("runtime lock reuses exact pinned dependency closure from root without unrelated packages", () => {
  const dir = mkdtempSync(join(tmpdir(), "protect-runtime-test-"));
  try {
    const rootPath = new URL("../../package-lock.json", import.meta.url);
    execFileSync(process.execPath, [runtime.pathname, rootPath.pathname, dir]);
    const root = JSON.parse(readFileSync(rootPath, "utf8"));
    const lock = JSON.parse(readFileSync(join(dir, "package-lock.json"), "utf8"));
    assert.deepEqual(Object.keys(lock.packages[""].dependencies), ["ripple-binary-codec"]);
    for (const [path, entry] of Object.entries(lock.packages)) {
      if (!path) continue;
      assert.deepEqual(entry, root.packages[path], path);
      assert.ok(entry.integrity);
      for (const name of Object.keys(entry.dependencies ?? {})) assert.ok(lock.packages["node_modules/" + name]);
    }
    assert.equal(lock.packages["node_modules/react"], undefined);
    assert.equal(lock.packages["node_modules/@supabase/supabase-js"], undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
