const byId = id => document.getElementById("pilot-" + id);
const form = byId("form");
const fields = form.querySelector("fieldset");
const status = byId("status");
const endpoint = "/api/create-checkout-session";
const storageKey = "noshashi-pilot-order-v1";
let mode;
let record;
function display(result) {
  fields.disabled = true;
  for (const key of ["company", "signer", "email"]) byId(key).textContent = record.payload[key];
  byId("ref").textContent = record.payload.order;
  byId("agreement").textContent = result.agreement;
  byId("invoice").hidden = !result.invoiceUrl;
  if (result.invoiceUrl) byId("invoice").href = result.invoiceUrl;
  byId("result").hidden = false;
  status.textContent = "Invoice " + result.number + " is ready. Save the agreement and invoice link for your records.";
}
try {
  const response = await fetch(endpoint + "?product=pilot-order");
  ({ mode } = await response.json());
  byId("mode").textContent = mode === "test" ? "Sandbox practice order. Use fictional buyer details. No real payment is due." :
    mode === "live" ? "Live orders · Accepting creates a payable invoice." : "Online orders are closed. Contact founder@noshashi.app.";
  record = JSON.parse(sessionStorage.getItem(storageKey) || "null");
  if (record?.mode !== mode) record = null;
  if (record?.result?.invoiceUrl) display(record.result);
  else if (mode) {
    if (record?.result?.agreement) display(record.result);
    fields.disabled = false;
    if (record?.payload) {
      for (const name of ["company", "signer", "email"]) form.elements[name].value = record.payload[name];
      status.textContent = "Resume order " + record.payload.order + " with its original details.";
    }
  }
} catch { status.textContent = "Billing could not load. Refresh this page or contact founder@noshashi.app."; }
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (fields.disabled) return;
  const inputs = Object.fromEntries(new FormData(form));
  const payload = { product: "pilot-order", company: inputs.company.trim(), signer: inputs.signer.trim(), email: inputs.email.trim(),
    accepted: inputs.accept === "on", version: form.dataset.version, mode,
    order: record?.payload?.order || crypto.randomUUID(), started: record?.payload?.started || Date.now() };
  fields.disabled = true;
  try {
    record = { mode, payload };
    sessionStorage.setItem(storageKey, JSON.stringify(record));
    status.textContent = "Preparing order " + payload.order + "…";
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) {
      if (result.agreement) {
        record.result = result;
        display(result);
        sessionStorage.setItem(storageKey, JSON.stringify(record));
      }
      throw new Error(result.error || "Invoice unavailable.");
    }
    record.result = result;
    display(result);
    sessionStorage.setItem(storageKey, JSON.stringify(record));
  } catch (error) {
    if (!record.result?.invoiceUrl) fields.disabled = false;
    status.textContent = error.message + " Order reference: " + payload.order;
  }
});
byId("print").addEventListener("click", () => window.print());
byId("save").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([byId("agreement").textContent], {type:"text/plain;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "NOSHASHI-pilot-" + record.payload.order + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
