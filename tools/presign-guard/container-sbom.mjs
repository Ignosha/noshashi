import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const [image, ...extra] = process.argv.slice(2);
assert.ok(image && !image.startsWith("-") && !extra.length, "Pass one locally built Protect image");

function docker(...args) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 20_000, maxBuffer: 4_000_000 }).trim();
}

const imageId = docker("image", "inspect", "--format", "{{.Id}}", image);
assert.match(imageId, /^sha256:[a-f0-9]{64}$/);
const run = (command, ...args) => docker("run", "--rm", "--pull", "never", "--network", "none", "--read-only", "--cap-drop", "ALL",
  "--security-opt", "no-new-privileges", "--entrypoint", command, imageId, ...args);
const release = run("/bin/cat", "/etc/os-release");
assert.match(release, /^ID=debian$/m, "The SBOM expects the image's Debian package manager");
const releaseVersion = release.match(/^VERSION_ID="?([0-9]+)"?$/m)?.[1];
assert.ok(releaseVersion, "Expected a Debian release version");
const format = "${db:Status-Status}\t${Package}\t${Version}\t${Architecture}\t${source:Package}\t${source:Version}\n";
const records = run("/usr/bin/dpkg-query", "--show", `--showformat=${format}`).split("\n");
const components = records.flatMap(record => {
  const [status, name, version, architecture, source, sourceVersion] = record.split("\t");
  if (status !== "installed") return [];
  assert.ok(name && version && architecture && source && sourceVersion, "Incomplete Debian package record");
  const purl = `pkg:deb/debian/${encodeURIComponent(name)}@${encodeURIComponent(version)}?arch=${encodeURIComponent(architecture)}&distro=debian-${releaseVersion}`;
  return [{ type: "library", name, version, purl, "bom-ref": purl, properties: [
    { name: "deb:sourcePackage", value: source }, { name: "deb:sourceVersion", value: sourceVersion },
  ] }];
});
assert.ok(components.length > 0, "The container must have an installed Debian package inventory");
process.stdout.write(`${JSON.stringify({ bomFormat: "CycloneDX", specVersion: "1.5", version: 1,
  metadata: { component: { type: "container", name: image, version: imageId }, properties: [{ name: "os:release", value: `Debian ${releaseVersion}` }] },
  components,
}, null, 2)}\n`);
