// Restrict the Protect runtime to the one external package its source imports.
// Reuse exact versions/integrity from the application lock; never resolve a new
// dependency silently. Nested or non-optional peer dependencies require review.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [lockFile, target, ...extra] = process.argv.slice(2);
assert.ok(lockFile && target && !extra.length, "Usage: runtime-package.mjs <root-lock> <output-directory>");
const root = JSON.parse(readFileSync(lockFile, "utf8"));
assert.equal(root.lockfileVersion, 3);
const direct = root.packages?.[""]?.dependencies?.["ripple-binary-codec"];
assert.ok(direct, "Missing locked Protect codec");
const manifest = { name: "noshashi-protect-runtime", version: root.version,
  private: true, type: "module", dependencies: { "ripple-binary-codec": direct } };
const packages = { "": { name: manifest.name, version: manifest.version, dependencies: manifest.dependencies } };
function add(name) {
  assert.match(name, /^(?:@[a-z0-9_-]+\/)?[a-z0-9_.-]+$/i);
  const key = `node_modules/${name}`;
  if (packages[key]) return;
  const locked = root.packages[key];
  assert.ok(locked?.version && locked.integrity && locked.resolved?.startsWith("https://"), `Unpinned runtime dependency: ${name}`);
  assert.ok(!locked.dev && !locked.link && !locked.inBundle, `Unexpected locked runtime dependency: ${name}`);
  assert.ok(!Object.keys(root.packages).some(path => path.startsWith(key + "/node_modules/")), `Nested dependency requires review: ${name}`);
  assert.ok(!Object.keys(locked.optionalDependencies ?? {}).length, `Optional dependencies require review: ${name}`);
  assert.ok(Object.keys(locked.peerDependencies ?? {}).every(peer => locked.peerDependenciesMeta?.[peer]?.optional && !root.packages[`node_modules/${peer}`]),
    `Peer dependencies require review: ${name}`);
  packages[key] = locked;
  for (const dependency of Object.keys(locked.dependencies ?? {})) add(dependency);
}
add("ripple-binary-codec");
const lock = { name: manifest.name, version: manifest.version, lockfileVersion: 3, requires: true, packages };
writeFileSync(join(target, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(join(target, "package-lock.json"), JSON.stringify(lock, null, 2) + "\n");
