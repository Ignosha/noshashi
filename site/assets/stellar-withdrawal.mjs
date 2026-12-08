const form = document.querySelector("#stellar-withdrawal-form");
const status = form.querySelector('[role="status"]');
const download = form.querySelector("[data-receipt]");
const buttons = [...form.querySelectorAll('button[type="submit"]')];

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (download.hasAttribute("href")) URL.revokeObjectURL(download.href);
  download.removeAttribute("href");
  download.hidden = true;
  status.textContent = "Reading Stellar…";
  buttons.forEach(button => { button.disabled = true; });

  try {
    const mode = event.submitter?.value ?? "preflight";
    const fields = new FormData(form);
    const response = await fetch("/api/stellar/withdrawal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        destination: fields.get("destination").trim(),
        amount: fields.get("amount").trim(),
        memoId: fields.get("memoId").trim() || null,
        operationId: mode === "reconcile" ? fields.get("operationId").trim() : null,
      }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "The request could not be completed.");
    const { verdict, reason } = payload.receipt.result;
    status.textContent = `${verdict} · ${reason.replaceAll("-", " ")}.`;
    download.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    download.hidden = false;
  } catch (error) {
    status.textContent = error.message || "The request could not be completed.";
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
});
