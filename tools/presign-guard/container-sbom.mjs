import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const [image, ...extra] = process.argv.slice(2);
assert.ok(image && !image.startsWith("-") && !extra.length, "Pass one locally built Protect image");

function docker(...args) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 20_000, maxBuffer: 4_000_000 }).trim();
}

const imageId = docker("image", "inspect", "--format", "{{.Id}}", image);
assert.match(imageId, /^sha256:[a-f0-9]{64}$/);
const inspect = `
  import { existsSync, readFileSync, readdirSync } from "node:fs";
  const root = "/var/lib/dpkg/";
  const fragments = existsSync(root + "status.d");
  const status = fragments
    ? readdirSync(root + "status.d", { withFileTypes: true })
      .filter(file => file.isFile() && !file.name.endsWith(".md5sums"))
      .map(file => readFileSync(root + "status.d/" + file.name, "utf8"))
    : [readFileSync(root + "status", "utf8")];
  console.log(JSON.stringify({ release: readFileSync("/etc/os-release", "utf8"), fragments, status }));
`;
const { release, fragments, status } = JSON.parse(docker("run", "--rm", "--pull", "never", "--network", "none", "--read-only", "--cap-drop", "ALL",
  "--security-opt", "no-new-privileges", "--entrypoint", "/usr/local/bin/node", imageId, "--input-type=module", "-e", inspect));
assert.match(release, /^ID=(?:debian|"debian")$/m, "The SBOM expects a Debian runtime");
const releaseVersion = release.match(/^VERSION_ID="?([0-9]+)"?$/m)?.[1];
assert.ok(releaseVersion, "Expected a Debian release version");
const components = status.flatMap(records => records.trim().split(/\r?\n\r?\n/)).flatMap(record => {
  const fields = new Map([...record.matchAll(/^([A-Za-z][\w-]*):[ \t]+(.*)$/gm)].map(([, key, value]) => [key, value]));
  if (!/\bok installed$/.test(fields.get("Status") ?? "") && !(fragments && !fields.has("Status"))) return [];
  const name = fields.get("Package"), version = fields.get("Version"), architecture = fields.get("Architecture");
  const [, source = name, sourceVersion = version] = fields.get("Source")?.match(/^([^\s]+)(?: \(([^)]+)\))?$/) ?? [];
  assert.ok(name && version && architecture && source && sourceVersion, "Incomplete Debian package record");
  const purl = `pkg:deb/debian/${encodeURIComponent(name)}@${encodeURIComponent(version)}?arch=${encodeURIComponent(architecture)}&distro=debian-${releaseVersion}`;
  return [{ type: "library", name, version, purl, "bom-ref": purl, properties: [
    { name: "deb:sourcePackage", value: source }, { name: "deb:sourceVersion", value: sourceVersion },
  ] }];
});
for (const name of ["libc6", "libstdc++6", "libgcc-s1"]) {
  assert.ok(components.some(component => component.name === name), `The runtime inventory must include ${name}`);
}
process.stdout.write(`${JSON.stringify({ bomFormat: "CycloneDX", specVersion: "1.5", version: 1,
  metadata: { component: { type: "container", name: image, version: imageId }, properties: [{ name: "os:release", value: `Debian ${releaseVersion}` }] },
  components,
}, null, 2)}\n`);
