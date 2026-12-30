import { PILOT_TERMS, checkoutText } from "./pilot-terms.js";

// The short terms in use until the full Pilot Terms are approved
// (api/_lib/pilot-terms.js). Kept verbatim: they are what earlier buyers
// accepted under this version.
export const LEGACY_TERMS = Object.freeze({
  version: "pilot-2026-11-28.1",
  terms: "NOSHASHI LABS will review up to 20 historical public XRPL payment transactions supplied by the buyer and deliver a written comparison with the buyer’s expected payment details. The buyer supplies public transaction hashes and expected payment details only. The fixed fee is USD 1,250 for one pilot, invoiced on acceptance and due in 30 days. Work begins after payment and receipt of the inputs. Both parties will confirm the delivery date by email before work starts. Contact founder@noshashi.app for scope or scheduling changes.",
});

export const PILOT = Object.freeze({
  version: PILOT_TERMS.approved ? PILOT_TERMS.version : LEGACY_TERMS.version,
  title: "XRPL payment reconciliation pilot",
  amount: 125000,
  terms: PILOT_TERMS.approved ? checkoutText() : LEGACY_TERMS.terms,
});

export function pilotMode(env) {
  if (env.VERCEL_ENV === "production") return env.PILOT_ORDERS_LIVE === "true" && /^(?:sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? "") ? "live" : null;
  return /^(?:sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? "") ? "test" : null;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Provision the live value through deployment secrets after checking the beneficiary
// and supported transfer rails with the receiving bank. Never accept bank details from the form.
export function pilotBankInstructions(env) {
  const mode = pilotMode(env);
  if (mode === "test") return "Practice invoice only. No funds should be transferred.";
  const instructions = env.PILOT_VERIFIED_BANK_INSTRUCTIONS?.trim();
  return mode === "live" && instructions && instructions.length <= 450 ? instructions : null;
}

export async function pilotBalance(body, res, env = process.env, request = fetch) {
  if (!pilotMode(env) || !/^in_[a-zA-Z0-9]{5,100}$/.test(body.invoiceId) || !uuid.test(body.order)) {
    return res.status(404).json({ error: "Invoice unavailable." });
  }
  try {
    const response = await request("https://api.stripe.com/v1/invoices/" + body.invoiceId, {
      headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY }, signal: AbortSignal.timeout(6500),
    });
    if (response.status === 404) return res.status(404).json({ error: "Invoice unavailable." });
    if (!response.ok) throw new Error();
    const invoice = await response.json();
    if (invoice.metadata?.order !== body.order || invoice.metadata?.product !== "reconciliation_pilot") {
      return res.status(404).json({ error: "Invoice unavailable." });
    }
    if (invoice.currency !== "usd" || !Number.isSafeInteger(invoice.amount_remaining) || invoice.amount_remaining < 0 ||
        !["open", "paid", "void", "uncollectible"].includes(invoice.status)) throw new Error();
    return res.status(200).json({ status: invoice.status, remaining: invoice.amount_remaining });
  } catch {
    return res.status(503).json({ error: "Payment status could not be verified. Check again before paying." });
  }
}

export async function issuePilot(body, res, env = process.env, request = fetch) {
  const mode = pilotMode(env);
  if (!mode || body.mode !== mode) return res.status(503).json({ error: "Pilot invoicing is unavailable in this billing mode." });
  const method = body.paymentMethod ?? "online";
  const instructions = method === "bank" && pilotBankInstructions(env);
  if (!["online", "bank"].includes(method) || (method === "bank" && !instructions)) return res.status(400).json({ error: "This payment method is unavailable." });
  const { company, signer, email, order, started, version, accepted } = body;
  if (![company, signer, email].every(x => typeof x === "string" && x.trim() === x && x && x.length <= 150 && !/[\x00-\x1f\x7f]/.test(x)) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !uuid.test(order) ||
      !Number.isSafeInteger(started) || started > Date.now()+60000 || Date.now()-started > 23*3600000 ||
      version !== PILOT.version || accepted !== true) return res.status(400).json({ error: "Review the current agreement and enter your company, name and billing email. For an order older than 23 hours, contact founder@noshashi.app before restarting." });

  let agreement;
  let stage = "customer";
  async function post(path, fields, step) {
    stage = step;
    const response = await request("https://api.stripe.com/v1/" + path, {
      method: "POST", headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY,
        "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": "pilot-" + started + "-" + order + "-" + step },
      body: new URLSearchParams(fields), signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) {
      const problem = await response.json?.().catch(() => ({}));
      console.error("[pilot-order]", step, response.status, problem?.error?.code, problem?.error?.param);
      throw new Error("Stripe order step unavailable");
    }
    return response.json();
  }
  try {
    const customer = await post("customers", { name: company, email, "metadata[terms_1]": PILOT.terms.slice(0,400), "metadata[terms_2]": PILOT.terms.slice(400), "metadata[order]": order, "metadata[signer]": signer, "metadata[version]": version }, "customer");
    agreement = [PILOT.title, "Order " + order, "Seller: NOSHASHI LABS", "Buyer: " + company, "Billing email: " + email,
      PILOT.terms, "Accepted electronically by " + signer + " for " + company, "Recorded: " + new Date(customer.created*1000).toISOString(), "Terms version: " + version].join("\n");
    const draft = await post("invoices", { customer: customer.id, collection_method: "send_invoice",
      ...(method === "bank" ? { footer: instructions, "metadata[payment_method]": "bank" } : {}), days_until_due: "30",
      auto_advance: "false", pending_invoice_items_behavior: "exclude", description: PILOT.title + " · Order " + order,
      ...Object.fromEntries(agreement.match(/[\s\S]{1,400}/g).map((chunk, i) => [`metadata[agreement_${i + 1}]`, chunk])),
      "metadata[product]": "reconciliation_pilot", "metadata[order]": order, "metadata[version]": version }, "invoice");
    await post("invoiceitems", { invoice: draft.id, customer: customer.id, currency: "usd", amount: String(PILOT.amount), description: PILOT.title }, "line");
    const invoice = await post("invoices/" + draft.id + "/finalize", { auto_advance: "false" }, "finalize");
    stage = "validate";
    if (invoice.total !== PILOT.amount || invoice.currency !== "usd" || (method === "online" && !invoice.hosted_invoice_url) || (method === "bank" && (!invoice.footer || !invoice.due_date))) throw new Error("Unexpected invoice");
    return res.status(200).json({ agreement, number: invoice.number, invoiceId: invoice.id, invoiceUrl: method === "online" ? invoice.hosted_invoice_url : null,
      paymentMethod: method, bankInstructions: method === "bank" ? invoice.footer : null, dueDate: invoice.due_date, mode });
  } catch {
    return res.status(502).json({ agreement, stage, error: "The invoice could not be confirmed. Retry this order with the same details. If it persists, contact founder@noshashi.app with your order reference." });
  }
}
