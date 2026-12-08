// Run only against a separately approved, capped pilot. The without-token run
// makes no network calls. Inputs are one synthetic request per known category.
import { cases, explainCase } from "../../site/assets/noshx-cloud.mjs";
const token = process.env.NOSHX_PREVIEW_TOKEN ?? "";
const rows = [];
for (const caseCode of Object.keys(cases)) {
  const localStarted = performance.now();
  const builtIn = await explainCase(caseCode, "operator", "");
  const sample = { caseCode, builtInMs: +(performance.now() - localStarted).toFixed(3) };
  if (token && process.argv.includes("--hosted")) {
    const started = performance.now();
    const answer = await explainCase(caseCode, "operator", token);
    sample.previewRoundTripMs = +(performance.now() - started).toFixed(1);
    sample.previewMode = answer.mode;
    sample.changedWording = answer.text !== builtIn.text;
  }
  rows.push(sample);
}
console.log(JSON.stringify({ rows, scope: "Synthetic explanation only, not an end-to-end deposit review",
  emissions: "Unknown without energy and regional electricity data" }, null, 2));
