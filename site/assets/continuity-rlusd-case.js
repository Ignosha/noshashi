const evidence = {
  "version": "continuity-rlusd-case/1",
  "simulated": true,
  "source": "Fictional fixture. No live ledger lookup or customer data.",
  "scenario": {
    "reference": "SIM-RLUSD-001",
    "requirement": {
      "issuer": "demo-issuer",
      "currency": "RLUSD",
      "destination": "demo-wallet",
      "amount": "100"
    },
    "payment": {
      "issuer": "demo-issuer",
      "currency": "RLUSD",
      "destination": "demo-wallet",
      "validated": true,
      "result": "tesSUCCESS",
      "delivered": "100"
    },
    "credits": [
      {
        "issuer": "demo-issuer",
        "currency": "RLUSD",
        "id": "SIM-CREDIT-01",
        "reference": "SIM-RLUSD-001",
        "amount": "100"
      },
      {
        "issuer": "demo-issuer",
        "currency": "RLUSD",
        "id": "SIM-CREDIT-02",
        "reference": "SIM-RLUSD-001",
        "amount": "100"
      }
    ]
  },
  "verdict": "FAIL",
  "checks": {
    "Validated successful payment": "PASS",
    "Destination": "PASS",
    "Issued currency": "PASS",
    "Issuer": "PASS",
    "Delivered amount": "PASS",
    "Exactly one matching credit": "FAIL",
    "Credited amount": "UNKNOWN",
    "Credited currency": "UNKNOWN",
    "Credited issuer": "UNKNOWN"
  },
  "comparison": {
    "approved": "100",
    "ledgerDelivered": "100",
    "booksCredited": "200",
    "difference": "+100",
    "currency": "RLUSD"
  }
};
// The build prepends the evidence for the fictional case only.
const byId = id => document.getElementById(id);
const choices = byId("rc-choices");
const result = byId("rc-result");
const status = byId("rc-status");
const details = byId("rc-evidence");
const check = byId("rc-check");
const pendingAmount = byId("rc-pending-amount");
const booksAmount = byId("rc-book-amount");

function reveal(feedback) {
  byId("rc-feedback").textContent = feedback;
  choices.hidden = true;
  pendingAmount.hidden = true;
  booksAmount.hidden = false;
  result.hidden = false;
  status.focus();
}

check.addEventListener("click", () => reveal(
  "Good call. The ledger delivered what was approved, but the receiving system posted two credits.",
));
byId("rc-close").addEventListener("click", () => reveal(
  "Not yet. The ledger confirmed delivery, not what the receiving system credited.",
));
byId("rc-reset").addEventListener("click", () => {
  details.open = false;
  pendingAmount.hidden = false;
  booksAmount.hidden = true;
  result.hidden = true;
  choices.hidden = false;
  check.focus();
});
byId("rc-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(evidence, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "noshashi-simulated-rlusd-evidence.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
choices.hidden = false;
byId("rc-fallback").hidden = true;
