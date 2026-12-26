import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [reportPath, imageId, configId, ...extra] = process.argv.slice(2);
const sha256 = /^sha256:[a-f0-9]{64}$/;
assert.ok(reportPath && sha256.test(imageId ?? "") && sha256.test(configId ?? "") && (extra.length === 0 || (extra.length === 1 && extra[0] === "--require-release-clearance")),
  "Pass a Grype JSON report, the Docker image ID, and its archived image config digest");
const report = JSON.parse(readFileSync(reportPath, "utf8"));
assert.equal(report.source?.target?.imageID, configId, "Scanned image configuration must match the saved runtime image");
assert.equal(report.descriptor?.name, "grype");
assert.ok(Array.isArray(report.matches), "Expected completed vulnerability matches");
assert.ok(!report.ignoredMatches?.length, "The Protect image scan expects an unfiltered report");

const severity = ["Critical", "High", "Medium", "Low", "Negligible", "Unknown"];
const counts = new Map(severity.map(label => [label, 0]));
const highPriority = [];
for (const { vulnerability, artifact } of report.matches) {
  assert.ok(vulnerability?.id && artifact?.name && artifact?.version, "Incomplete vulnerability match");
  const label = counts.has(vulnerability.severity) ? vulnerability.severity : "Unknown";
  counts.set(label, counts.get(label) + 1);
  if (label === "High" || label === "Critical") highPriority.push({ vulnerability, artifact });
}

const fixVersions = vulnerability => vulnerability.fix?.versions?.join(", ") || "None reported";
const fixed = highPriority.filter(({ vulnerability }) => vulnerability.fix?.state === "fixed" && vulnerability.fix.versions?.length);
const cell = value => String(value ?? "").replace(/[^a-z0-9 .:@/,+_~-]/gi, " ");

console.log("## Protect container vulnerability scan\n");
console.log(`Docker image ID \`${imageId}\` · runtime config \`${configId}\` · Grype \`${cell(report.descriptor.version)}\`\n`);
console.log(severity.map(label => `${label} ${counts.get(label)}`).join(" · ") + "\n");
console.log(`${highPriority.length} high or critical package matches · ${fixed.length} with a reported fixed version\n`);
const blocked = highPriority.length > 0 || counts.get("Unknown") > 0;
console.log(blocked ? "Production release security gate: **BLOCKED**. High, critical or unknown findings remain; triage against the exact image. Evaluation-only CI is not release approval.\n" :
  "Production scan threshold met for this image only. Independent review and institution-side tests are still required.\n");
if (highPriority.length) {
  console.log("| Severity | Advisory | Package (ecosystem) | Installed | Reported fixed versions |\n| --- | --- | --- | --- | --- |");
  const prioritized = highPriority.toSorted((a, b) =>
    severity.indexOf(a.vulnerability.severity) - severity.indexOf(b.vulnerability.severity) || Number(fixed.includes(b)) - Number(fixed.includes(a)));
  for (const { vulnerability, artifact } of prioritized.slice(0, 25)) {
    console.log(`| ${cell(vulnerability.severity)} | ${cell(vulnerability.id)} | ${cell(artifact.name)} (${cell(artifact.type)}) | ${cell(artifact.version)} | ${cell(fixVersions(vulnerability))} |`);
  }
  if (prioritized.length > 25) console.log("\nSee the full JSON artifact for the remaining matches.");
}

if (extra[0] === "--require-release-clearance" && blocked) process.exitCode = 1;
