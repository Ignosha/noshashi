import { expect, it } from "vitest";
import { buildCaseEvidence, buildRlusdCase, CASE_PATH } from "../scripts/build-rlusd-case.mjs";

it("distinguishes full RLUSD delivery from duplicate credits in fictional evidence", () => {
  const report = buildCaseEvidence();
  expect(report.simulated).toBe(true);
  expect(report.verdict).toBe("FAIL");
  expect(report.checks["Validated successful payment"]).toBe("PASS");
  expect(report.checks["Delivered amount"]).toBe("PASS");
  expect(report.checks["Exactly one matching credit"]).toBe("FAIL");
  expect(report.comparison).toEqual({
    approved: "100", ledgerDelivered: "100", booksCredited: "200", difference: "+100", currency: "RLUSD",
  });
  expect(report.scenario.credits).toHaveLength(2);
  expect(new Set(report.scenario.credits.map(row => row.id)).size).toBe(2);
  expect(report.scenario.credits.every(row => row.reference === report.scenario.reference)).toBe(true);
});

it("generates a standalone case with hidden results and no live or advanced inputs", async () => {
  const output = new Map();
  await buildRlusdCase((path, html) => output.set(path, html));
  const html = output.get(CASE_PATH.slice(1) + "index.html");
  const js = output.get("assets/continuity-rlusd-case.js");
  expect(html).toContain('id="rc-result" hidden');
  expect(html).toContain('src="/assets/continuity-rlusd-case.js"');
  expect(html).not.toContain('src="/assets/continuity.js"');
  expect(html).not.toMatch(/<textarea|<input[^>]*type="text"/);
  expect(js).not.toMatch(/\b(?:fetch|WebSocket|XMLHttpRequest)\s*\(/);
  expect(js).toContain('"simulated": true');
});

it("separates the operator verdict, sample evidence and evaluation-stage features", async () => {
  const output = new Map();
  await buildRlusdCase((path, content) => output.set(path, content));
  const html = output.get(CASE_PATH.slice(1) + "index.html");
  expect(html).toContain("HOLD · OPERATOR REVIEW");
  expect(html).toContain("Inspect source records and checks");
  expect(html).toContain("SIM-CREDIT-01");
  expect(html).toContain("SIM-CREDIT-02");
  expect(html).toContain("not a signed production record");
  expect(html).toContain("does not run a pre-sign check");
  expect(output.get("assets/continuity-rlusd-case.css")).toContain("@media (max-width: 720px)");
});
