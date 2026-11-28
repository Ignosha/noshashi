const byId = id => document.getElementById("pilot-" + id);
const form = byId("form");
const fields = form.querySelector("fieldset");
const status = byId("status");
const endpoint = "/api/create-checkout-session";
const storageKey = "noshashi-pilot-order-v1";
let mode;
let record;
const finished = result => Boolean(result?.invoiceId || result?.invoiceUrl);
async function refreshBalance() {
  const result = record.result;
  const button = byId("refresh");
  button.disabled = true;
  byId("bank").hidden = byId("invoice").hidden = true;
  byId("balance").textContent = "Checking invoice balance…";
  try {
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ product: "pilot-balance", invoiceId: result.invoiceId, order: record.payload.order }) });
    const data = await response.json();
    if (!response.ok) throw new Error();
    const outstanding = data.status === "open" && data.remaining > 0;
    byId("balance").textContent = "Invoice status: " + data.status + ". " + (outstanding ? "Balance due: " + new Intl.NumberFormat("en-US", { style:"currency", currency:"USD" }).format(data.remaining / 100) + "." : "No payment requested here.");
    byId("bank").hidden = !(outstanding && result.paymentMethod === "bank");
    byId("invoice").hidden = !(outstanding && result.invoiceUrl);
  } catch {
    byId("balance").textContent = "Status unavailable. Check again before sending payment.";
  } finally { button.disabled = false; }
}
byId("refresh").addEventListener("click", refreshBalance);
function display(result) {
  fields.disabled = true;
  for (const key of ["company", "signer", "email"]) byId(key).textContent = record.payload[key];
  byId("ref").textContent = record.payload.order;
  byId("agreement").textContent = result.agreement;
  byId("invoice").hidden = !result.invoiceUrl;
  if (result.invoiceUrl) byId("invoice").href = result.invoiceUrl;
  byId("result").hidden = false;
  if (result.invoiceId) {
    byId("billing").hidden = false;
    byId("invoice-summary").textContent = (mode === "test" ? "TEST · " : "") + result.number + " · XRPL payment reconciliation pilot · USD 1,250" +
      (result.dueDate ? " · Due " + new Date(result.dueDate * 1000).toISOString().slice(0,10) : "");
    byId("bank").textContent = (result.bankInstructions || "") + "\nPayment reference: " + result.number;
    refreshBalance();
  }
  if (!finished(result)) return;
  status.textContent = "Invoice " + result.number + " is ready. Save the agreement and invoice link for your records.";
}
try {
  const response = await fetch(endpoint + "?product=pilot-order");
  const settings = await response.json();
  mode = settings.mode;
  const bank = form.elements.paymentMethod.querySelector('[value="bank"]');
  bank.hidden = bank.disabled = !settings.bankAvailable;
  byId("mode").textContent = mode === "test" ? "Sandbox practice order. Use fictional buyer details. No real payment is due." :
    mode === "live" ? "Live orders · Accepting creates a payable invoice." : "Online orders are closed. Contact founder@noshashi.app.";
  record = JSON.parse(sessionStorage.getItem(storageKey) || "null");
  if (record?.mode !== mode) record = null;
  if (finished(record?.result)) display(record.result);
  else if (mode) {
    if (record?.result?.agreement) display(record.result);
    fields.disabled = false;
    if (record?.payload) {
      for (const name of ["company", "signer", "email"]) {
        form.elements[name].value = record.payload[name];
        form.elements[name].readOnly = true;
      }
      form.elements.paymentMethod.disabled = true;
      form.elements.paymentMethod.value = record.payload.paymentMethod || "online";
      status.textContent = "Resume order " + record.payload.order + " with its original details.";
    }
  }
} catch { status.textContent = "Billing could not load. Refresh this page or contact founder@noshashi.app."; }
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (fields.disabled) return;
  const inputs = Object.fromEntries(new FormData(form));
  const payload = record?.payload || { paymentMethod: inputs.paymentMethod, product: "pilot-order", company: inputs.company.trim(), signer: inputs.signer.trim(), email: inputs.email.trim(),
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
    if (!finished(record.result)) {
      fields.disabled = false;
      for (const name of ["company", "signer", "email"]) form.elements[name].readOnly = true;
      form.elements.paymentMethod.disabled = true;
    }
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
