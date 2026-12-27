// Full pilot terms, published at /legal/pilot-terms/ once approved.
//
// OFF until counsel approves the wording and the owner sets `approved`.
// While off: the page is not built, and the live pilot order keeps its
// existing short terms (api/_lib/pilot-order.js). When switched on, the
// order uses checkoutText() below: a short text that names this version,
// links the published page and carries the SHA-256 of the full text, so
// it fits the two Stripe metadata fields (500 characters each) the order
// flow writes it to. Drafting notes: docs/legal/PILOT_TERMS_DRAFT.md.
import { createHash } from "node:crypto";

export const PILOT_TERMS = Object.freeze({
  // Replace with a dated version (e.g. "pilot-2027-01-15.1") on approval.
  version: "pilot-terms-draft.1",
  approved: false,
  url: "https://www.noshashi.app/legal/pilot-terms/",
  path: "/legal/pilot-terms/",
  title: "Pilot Terms: XRPL payment reconciliation pilot",
  sections: Object.freeze([
    ["1. Who you are buying from",
      "NOSHASHI, operated by Joshua Edmond, 2445 Dunn Ave, Apt 1119, Jacksonville, FL 32218, United States (NOSHASHI). The buyer is the company named on the order (Buyer). Payment is taken by Stripe."],
    ["2. What the pilot is",
      "NOSHASHI will review up to 20 historical public XRPL payment transactions supplied by the Buyer and deliver a written comparison with the Buyer's expected payment details. The Buyer supplies public transaction hashes and expected payment details only. The fixed fee is USD 1,250 for one pilot, invoiced on acceptance and due in 30 days. Work begins after payment and receipt of the inputs. Both parties will confirm the delivery date by email before work starts."],
    ["3. What NOSHASHI does and does not do",
      "NOSHASHI reads public ledger records and documents the Buyer supplies, and compares them with the payment details the Buyer states. NOSHASHI does not hold, take custody of, transmit, sign, submit or move any money or digital asset. It does not ask for or store private keys, seeds or account credentials, and it does not execute transactions. NOSHASHI is not a money transmitter, payment processor, bank, custodian, exchange or broker."],
    ["4. What the review is not",
      "The review is information about records. It is not legal, regulatory, compliance, tax, accounting or investment advice. It is not an audit opinion, attestation or assurance engagement, and it does not determine that any person, payment or asset is or is not lawful or compliant. The Buyer remains responsible for its own decisions, including whether to credit, refund, resubmit or report any payment."],
    ["5. Inputs and accuracy",
      "The Buyer's expected payment details, and any bank statements it supplies, are the Buyer's own assertions and records. NOSHASHI does not independently verify them with any bank or counterparty. Ledger records are read from public servers at the ledger numbers the review states. A record that cannot be read is reported as unresolved, never as a match or a loss."],
    ["6. Confidentiality",
      "NOSHASHI uses the Buyer's inputs only to perform the review and keeps them confidential. It deletes them within 30 days after delivery, unless the Buyer asks otherwise in writing or the law requires them to be kept."],
    ["7. Ownership",
      "NOSHASHI keeps all rights in its software, methods, rules, templates and know-how, including anything it develops or improves while performing the review. Nothing in these terms is a work made for hire or an assignment of any NOSHASHI intellectual property. The Buyer owns its inputs and the delivered review document. The Buyer may share the review with its auditors, advisers, board and regulators. NOSHASHI accepts no duty of care to anyone other than the Buyer because of that sharing. NOSHASHI will describe the engagement publicly, including any figures from the review, only with the Buyer's prior written consent."],
    ["8. Corrections",
      "If the review is not delivered, or materially fails to match this description, tell NOSHASHI within 14 days of delivery. NOSHASHI will correct it, or refund the fee if correction is not possible."],
    ["9. Liability",
      "To the extent the law allows, NOSHASHI's total liability arising from or relating to the pilot is limited to the fees the Buyer actually paid for it. NOSHASHI is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue, data or funds, even if advised of the possibility. Nothing in these terms limits liability for fraud, or liability that cannot be limited by law."],
    ["10. Law",
      "These terms are governed by the laws of the State of Florida, USA. Questions, and changes to scope or scheduling: founder@noshashi.app."],
  ]),
});

// The exact text the digest covers: title, version, then each section
// heading and body, separated by blank lines. The page renders the same
// strings, so anyone can recompute the digest from the published page.
export function fullText(terms = PILOT_TERMS) {
  return [terms.title, "Version " + terms.version, ...terms.sections.map(([h, b]) => h + "\n" + b)].join("\n\n");
}

export function digest(terms = PILOT_TERMS) {
  return createHash("sha256").update(fullText(terms), "utf8").digest("hex");
}

// What the pilot order shows and records once switched on.
export function checkoutText(terms = PILOT_TERMS) {
  return "NOSHASHI will review up to 20 historical public XRPL payment transactions you supply and deliver a written comparison with your expected payment details, for a fixed fee of USD 1,250, invoiced on acceptance and due in 30 days. " +
    "NOSHASHI never holds or moves funds, is not a money transmitter, and gives no legal or compliance advice. Liability is limited to the fee paid. " +
    `The full Pilot Terms ${terms.version} at ${terms.url} apply (SHA-256 ${digest(terms)}).`;
}
