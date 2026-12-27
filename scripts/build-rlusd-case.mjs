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
  const css = `<style>
.rc{max-width:820px;margin:0 0 32px}.rc p{max-width:65ch}.rc [hidden]{display:none!important}
.rc-actions{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}.rc-actions .btn{max-width:100%;white-space:normal;text-align:center}
.rc-card{border:1px solid var(--rule);border-radius:var(--r);padding:clamp(16px,4vw,28px);background:var(--panel,transparent)}
.rc-status{margin:0 0 6px}.rc-status:focus{outline-offset:5px}
.rc-readout{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:12px;margin:20px 0}
.rc-readout div{padding:10px 0;border-top:1px solid var(--rule);min-width:0}
.rc-readout dt,.rc-note{color:var(--muted)}.rc-readout dd{margin:4px 0 0;font-weight:600}
.rc details{padding:14px 0;border-top:1px solid var(--rule)}.rc summary{cursor:pointer;font-weight:600}
.rc ul{padding-inline-start:22px}.rc code{overflow-wrap:anywhere}
</style>`;
  await write("continuity/rlusd-case/index.html", renderPage({
    title: "RLUSD reconciliation case | NOSHASHI Continuity",
    description: "Try a fictional RLUSD reconciliation case. Decide whether to close a payment, then compare what was approved, delivered and credited.",
    path: CASE_PATH,
    head: css,
    body: `<div class="page-head">
  <p class="eyebrow">Ledger Desk · Continuity case file 01 · Simulation</p>
  <h1>Would you close this deposit?</h1>
  <p>A customer was due ${c.approved} ${c.currency}. In this case, the XRP Ledger shows a validated payment that delivered the full amount. Would you close the case?</p>
</div>
<section class="rc" aria-label="RLUSD reconciliation case">
  <div class="rc-card">
    <div id="rc-choices" hidden>
      <p>Make a decision before you see the customer’s account entries.</p>
      <div class="rc-actions" role="group" aria-label="Your initial decision">
        <button class="btn" type="button" id="rc-check">Check the books</button>
        <button class="btn ghost" type="button" id="rc-close">Close the case</button>
      </div>
    </div>
    <p id="rc-fallback">If the choices do not appear, enable JavaScript and reload. A successful ledger payment does not tell you what the receiving system credited.</p>
    <div id="rc-result" hidden>
      <h2 class="rc-status" id="rc-status" tabindex="-1">Mismatch: duplicate credit</h2>
      <p id="rc-feedback"></p>
      <dl class="rc-readout">
        <div><dt>Approved</dt><dd>${c.approved} ${c.currency}</dd></div>
        <div><dt>Delivered on the ledger</dt><dd>${c.ledgerDelivered} ${c.currency}</dd></div>
        <div><dt>Credited in the books</dt><dd>${c.booksCredited} ${c.currency} across ${s.credits.length} credits</dd></div>
      </dl>
      <details id="rc-evidence">
        <summary>Inspect the evidence</summary>
        <p>Both entries point to the same simulated deposit, <code>${s.reference}</code>.</p>
        <ul>${s.credits.map(row => `<li>${row.id} · ${row.amount} ${row.currency}</li>`).join("")}</ul>
        <p><strong>${c.difference} ${c.currency}</strong> over the delivered amount. Keep the case open and investigate the duplicate entry.</p>
        <div class="rc-actions"><button class="btn ghost" type="button" id="rc-export">Export sample evidence</button></div>
      </details>
      <div class="rc-actions">
        <a class="btn" href="/evidence-report/#payout-exception">Request a $1,250 written review</a>
        <button class="btn ghost" id="rc-reset" type="button">Start over</button>
      </div>
    </div>
  </div>
  <p class="rc-note">Fictional example. No account, wallet, or live ledger lookup. Choosing an answer does not move funds or change any records.</p>
  <p><a href="/continuity/">Back to Continuity</a> · <a href="/design-partners/?workflow=continuity#apply">Review a payment workflow with us</a></p>
</section>`,
    scripts: `<script src="/${asset}" type="module"></script>`,
    structured: [breadcrumb("Continuity RLUSD case", CASE_PATH)],
  }));
}
