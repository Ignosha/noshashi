import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { breadcrumb, renderPage } from "../api/_lib/shell.js";

const { evaluate } = createRequire(import.meta.url)("../tools/continuity/continuity.js");
export const CASE_PATH = "/continuity/rlusd-case/";
const asset = "assets/continuity-rlusd-case.js";

export function buildCaseEvidence() {
  const token = { issuer: "demo-issuer", currency: "RLUSD" };
  const reference = "SIM-RLUSD-001";
  const scenario = {
    reference,
    requirement: { ...token, destination: "demo-wallet", amount: "100" },
    payment: { ...token, destination: "demo-wallet", validated: true, result: "tesSUCCESS", delivered: "100" },
    credits: ["SIM-CREDIT-01", "SIM-CREDIT-02"].map(id => ({ ...token, id, reference, amount: "100" })),
  };
  // This is a fixed whole-number fixture, not a live amount parser.
  const credited = scenario.credits.reduce((total, row) => total + Number(row.amount), 0);
  const difference = credited - Number(scenario.payment.delivered);
  return {
    version: "continuity-rlusd-case/1",
    simulated: true,
    source: "Fictional fixture. No live ledger lookup or customer data.",
    scenario,
    ...evaluate(scenario),
    comparison: {
      approved: scenario.requirement.amount,
      ledgerDelivered: scenario.payment.delivered,
      booksCredited: String(credited),
      difference: (difference > 0 ? "+" : "") + difference,
      currency: token.currency,
    },
  };
}

export async function buildRlusdCase(write) {
  const evidence = buildCaseEvidence();
  const { comparison: c, scenario: s } = evidence;
  const script = await readFile(new URL("./continuity-rlusd-case.js", import.meta.url), "utf8");
  await write(asset, `const evidence = ${JSON.stringify(evidence, null, 2)};\n${script}`);
  const cssPath = "assets/continuity-rlusd-case.css";
  await write(cssPath, await readFile(new URL("./continuity-rlusd-case.css", import.meta.url), "utf8"));
  await write("continuity/rlusd-case/index.html", renderPage({
    title: "Follow an RLUSD payment | NOSHASHI Continuity",
    description: "A guided case comparing what was approved, what settled on XRPL, and what finance credited. See why the case stays open and export the evidence.",
    path: CASE_PATH,
    head: `<link rel="stylesheet" href="/${cssPath}">`,
    body: `<div class="page-head rc-head">
  <p class="eyebrow">NOSHASHI LEDGER DESK / CASE FILE 01</p>
  <h1>One payment.<br>Three records to check.</h1>
  <p>XRPL shows what arrived. NOSHASHI shows whether the books agree.</p>
</div>
<section class="rc" aria-label="RLUSD reconciliation case">
  <div class="rc-strip"><code>${s.reference}</code><span>XRP Ledger · ${c.currency}</span><span class="rc-chip">Fictional walkthrough</span></div>
  <div class="rc-track" aria-label="Evidence trail">
    <article class="rc-stage">
      <p class="rc-label"><span>01</span> Approval</p>
      <p class="rc-amount">${c.approved} <small>${c.currency}</small></p>
      <h2>What did the team approve?</h2>
      <p>The payment instruction calls for one deposit of ${c.approved} ${c.currency} to the intended recipient.</p>
    </article>
    <article class="rc-stage">
      <p class="rc-label"><span>02</span> XRPL settlement</p>
      <p class="rc-amount">${c.ledgerDelivered} <small>${c.currency}</small></p>
      <h2>What did the ledger deliver?</h2>
      <p>In this example, one validated transaction delivered the approved amount to the intended destination.</p>
    </article>
    <article class="rc-stage rc-stage-books">
      <p class="rc-label"><span>03</span> Customer books</p>
      <p class="rc-amount" id="rc-pending-amount">Not checked</p>
      <p class="rc-amount rc-warning" id="rc-book-amount" hidden>${c.booksCredited} <small>${c.currency}</small></p>
      <h2>What did finance credit?</h2>
      <p>The receiving platform’s own records answer this. On-chain settlement cannot tell you what its accounting system posted.</p>
    </article>
  </div>
  <div class="rc-review">
    <div id="rc-choices" hidden>
      <p class="rc-kicker">OPERATOR DECISION</p>
      <h2>Would you close the case?</h2>
      <p>The approved amount matches what arrived. Check the internal records before signing off, or try closing the case now.</p>
      <div class="rc-actions" role="group" aria-label="Your initial decision">
        <button class="btn" type="button" id="rc-check">Check the books</button>
        <button class="btn ghost" type="button" id="rc-close">Close the case</button>
      </div>
    </div>
    <p id="rc-fallback">Enable JavaScript to reveal and export this fictional case. A successful ledger payment does not say what the receiving system credited.</p>
    <div id="rc-result" hidden>
      <p class="rc-kicker rc-warning">HOLD · OPERATOR REVIEW</p>
      <h2 class="rc-status" id="rc-status" tabindex="-1">One deposit. Two customer credits.</h2>
      <p id="rc-feedback"></p>
      <div class="rc-compare" role="group" aria-label="Compare delivered and credited amounts">
        <div class="rc-comparison-row"><span>Delivered</span><div class="rc-bar" aria-hidden="true"><i class="rc-bar-delivered"></i></div><strong>${c.ledgerDelivered} ${c.currency}</strong></div>
        <div class="rc-comparison-row"><span>Credited</span><div class="rc-bar" aria-hidden="true"><i class="rc-bar-credit"></i><i class="rc-bar-extra"></i></div><strong>${c.booksCredited} ${c.currency}</strong></div>
      </div>
      <p class="rc-decision"><strong>${c.difference} ${c.currency} in the books.</strong> Keep the case open. Confirm with finance whether both entries posted and whether either was reversed. This sample does not establish why the second credit appeared.</p>
      <details id="rc-evidence">
        <summary>Inspect source records and checks</summary>
        <dl class="rc-records">
          <div><dt>Approval record</dt><dd><code>${s.reference}</code> · ${c.approved} ${c.currency} · intended destination</dd></div>
          <div><dt>Simulated ledger result</dt><dd><code>${s.payment.result}</code> · validated · delivered ${c.ledgerDelivered} ${c.currency}</dd></div>
          <div><dt>Journal entries</dt><dd><ul>${s.credits.map(row => `<li><code>${row.id}</code> · ${row.amount} ${row.currency}</li>`).join("")}</ul>Both reference <code>${s.reference}</code>.</dd></div>
        </dl>
        <p>Delivery matched the approved instruction. The check for exactly one matching credit failed.</p>
      </details>
      <div class="rc-actions">
        <button class="btn ghost" type="button" id="rc-export">Export sample evidence</button>
        <button class="btn ghost" id="rc-reset" type="button">Start over</button>
      </div>
    </div>
  </div>

  <section class="rc-explain" aria-labelledby="rc-why">
    <p class="rc-kicker">WHERE NOSHASHI FITS</p>
    <h2 id="rc-why">Use the tools you already have. Check the handoff between them.</h2>
    <p>A block explorer shows what settled. Your accounting system shows what posted. When you switch a payout or custody provider, NOSHASHI gives payments ops and finance one read-only evidence record tying those results back to the original approval. They can see which check failed and what still needs a human answer.</p>
    <div class="rc-capabilities">
      <article><p class="rc-kicker">DEMONSTRATED HERE</p><h3>Continuity</h3><p>Compare approval, XRPL delivery, and internal credits. Show the mismatch and export the records behind it.</p></article>
      <article><p class="rc-kicker">IN EVALUATION</p><h3>Protect</h3><p>Review the payment intent before signing, including the destination, tag, amount, and issuer. Flag findings for an operator to review. This page does not run a pre-sign check.</p></article>
      <article><p class="rc-kicker">IN EVALUATION</p><h3>Quantum Shield</h3><p>Sign and protect evidence so an auditor can check whether it was altered. It does not change XRPL signing. The sample export here is not a signed production record.</p></article>
    </div>
    <details class="rc-technical">
      <summary>For technical reviewers: evidence and readiness</summary>
      <p>For an issued asset like RLUSD, check the issuer as well as the currency, then compare the destination and the amount actually delivered in the validated transaction. Use the receiving platform’s own export to check internal credits against that same payment reference.</p>
      <p>Protect is being evaluated with automated tests, simulated signer flows, and read-only XRPL Testnet observations. A customer-controlled integration and independent security review are still needed before production. This example uses a fixture, not a live query or a customer deployment.</p>
    </details>
    <div class="rc-pilot">
      <h3>Try it on one batch</h3>
      <p>Use a test batch and redacted finance records. Compare how long sign-off takes and whether the check surfaces a missing or duplicate entry. The institution keeps control of signing, custody, and corrections.</p>
      <a href="/design-partners/?workflow=continuity#apply">Review a payment workflow with us →</a>
    </div>
  </section>
  <p class="rc-note">Fictional data throughout. No account, wallet, live ledger lookup, or money movement.</p>
  <p><a href="/continuity/">Back to Continuity</a></p>
</section>`,
    scripts: `<script src="/${asset}" type="module"></script>`,
    structured: [breadcrumb("Continuity RLUSD case", CASE_PATH)],
  }));
}
