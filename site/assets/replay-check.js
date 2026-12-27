(() => {
  "use strict";

  const controls = document.querySelector(".rp-controls");
  const rail = document.getElementById("rp-rail");
  const scenario = document.getElementById("rp-scenario");
  const run = document.getElementById("rp-run");
  const status = document.getElementById("rp-status");
  const result = document.getElementById("rp-result");
  const labels = {
    DO_NOT_RETRY: ["Do not retry", "rp-no"],
    OPERATOR_REVIEW: ["Operator review", "rp-neutral"],
    HOLD: ["Hold", "rp-hold"],
  };
  const append = (parent, tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  };
  const amount = (value, currency) => value + " " + currency;
  const pair = (parent, label, value) => {
    const div = append(parent, "div");
    append(div, "dt", label);
    append(div, "dd", value);
  };

  controls.hidden = false;
  for (const input of [rail, scenario]) input.addEventListener("change", () => {
    result.hidden = true;
    status.textContent = "Selection changed. Run the case to refresh the evidence.";
  });
  run.addEventListener("click", async () => {
    const selectedRail = rail.value;
    const selectedScenario = scenario.value;
    const params = new URLSearchParams({ rail: selectedRail, scenario: selectedScenario });
    const url = "/api/replay-check?" + params;
    result.hidden = true;
    run.disabled = rail.disabled = scenario.disabled = true;
    status.textContent = "Checking the fictional batch…";
    try {
      const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("Sandbox unavailable");
      const data = await response.json();
      if (data.mode !== "synthetic" || data.rail !== selectedRail || data.scenario !== selectedScenario ||
          !Array.isArray(data.records) || !data.records.every(row => Object.hasOwn(labels, row.decision))) {
        throw new Error("Unexpected response");
      }
      document.getElementById("rp-result-title").textContent =
        (data.rail === "ach" ? "ACH" : "XRPL") + " · " + (data.scenario === "initial" ? "Initial report" : "Updated evidence");
      document.getElementById("rp-cutoffs").textContent =
        "Report through " + data.reportCutoff + " · Incident cutoff " + data.incidentCutoff;
      const totals = document.getElementById("rp-totals");
      totals.replaceChildren();
      pair(totals, "Proposed retry amount", amount(data.summary.requestedRetryAmount, data.currency));
      pair(totals, "Known duplicate risk", amount(data.summary.knownDuplicateRiskAmount, data.currency));
      pair(totals, "Unverified exposure", amount(data.summary.unverifiedRiskAmount, data.currency));
      const records = document.getElementById("rp-records");
      records.replaceChildren();
      for (const row of data.records) {
        const item = append(records, "li");
        const head = append(item, "div", undefined, "rp-record-head");
        append(head, "strong", row.paymentId + " · " + amount(row.amount, data.currency));
        const [label, className] = labels[row.decision];
        append(head, "span", label, "rp-decision " + className);
        append(item, "p", row.evidence);
        append(item, "p", "Next check: " + row.nextEvidence, "rp-note");
        const refs = append(item, "dl", undefined, "rp-refs");
        pair(refs, "Provider reference", row.providerReference ?? "Not in the report");
        pair(refs, "Posting reference", row.bankPostingReference ?? "Not in the report");
      }
      document.getElementById("rp-disclaimer").textContent = data.disclaimer;
      document.getElementById("rp-json").href = url;
      result.hidden = false;
      status.textContent = data.records.length + " fictional decisions ready.";
    } catch {
      status.textContent = "Could not load the sandbox. Try again. No result was inferred.";
    } finally {
      run.disabled = rail.disabled = scenario.disabled = false;
    }
  });
})();
