import { breadcrumb, renderPage } from "../api/_lib/shell.js";

const PATH = "/replay-check/";
export const REPLAY_CHECK_PAGES = [[PATH, "monthly", "0.8"]];

export async function buildReplayCheck(write) {
  const mail = "mailto:institutions@noshashi.app?subject=" + encodeURIComponent("NOSHASHI Replay Check exercise") +
    "&amp;body=" + encodeURIComponent("Organization:\nACH or XRPL workflow:\nTarget exercise date (optional):\n\nPlease confirm scope and pricing in writing. I will not include credentials or customer data.");
  const body = `
    <div class="rp-page">
      <section class="rp-hero" aria-labelledby="rp-title">
        <div>
          <p class="eyebrow">NOSHASHI / PAYMENT RECOVERY</p>
          <h1 id="rp-title">Replay Check</h1>
          <p class="rp-lead">Before your team retries a payment, see what might post twice and what you still need to verify.</p>
          <p>For bank payments teams, crypto operators, and the security firms supporting them. Compare the proposed retry list with approvals, processor or custodian records, and accounting entries.</p>
          <div class="rp-actions"><a class="btn" href="#sandbox">Try the sandbox</a><a class="btn ghost" href="#exercise">Scope an exercise</a></div>
        </div>
        <aside class="rp-panel rp-sample" aria-labelledby="rp-sample-title">
          <p class="eyebrow">FICTIONAL RECOVERY RUN</p>
          <h2 id="rp-sample-title">A timeout isn’t proof of failure.</h2>
          <dl>
            <div><dt class="rp-no">Do not retry</dt><dd>A prior posting is confirmed.</dd></div>
            <div><dt class="rp-neutral">Operator review</dt><dd>A rejection before acceptance was recorded. Confirm the cause is resolved.</dd></div>
            <div><dt class="rp-hold">Hold</dt><dd>The available report ended too early. Get newer evidence.</dd></div>
          </dl>
        </aside>
      </section>
      <section class="rp-block" aria-labelledby="rp-variants">
        <p class="eyebrow">01 / TWO PAYMENT WORKFLOWS</p><h2 id="rp-variants">Same decision, different evidence.</h2>
        <div class="rp-grid">
          <article class="rp-panel"><p class="eyebrow">BANKS / ACH</p><h3>A processor drops mid-batch.</h3><p>Compare ACH acknowledgments and the bank’s posting export before operators consider resubmission. File acceptance does not prove a customer posting.</p><a href="/api/replay-check?rail=ach">View fictional ACH API JSON <span aria-hidden="true">↗</span></a></article>
          <article class="rp-panel"><p class="eyebrow">CRYPTO / XRPL</p><h3>A custody withdrawal times out.</h3><p>Compare a fictional custody status export with internal debits. In a live review, ledger delivery would still not prove what was posted internally. This demo does not query XRPL.</p><a href="/api/replay-check?rail=xrpl">View fictional XRPL API JSON <span aria-hidden="true">↗</span></a></article>
        </div>
      </section>
      <section class="rp-block rp-panel" id="sandbox" aria-labelledby="rp-sandbox">
        <p class="eyebrow">02 / SYNTHETIC DATA ONLY</p><h2 id="rp-sandbox">Run a recovery check.</h2>
        <p>Pick a rail and compare the original cutoff with the recheck. The sandbox loads a fictional batch from the API. Only the two built-in cases and their rechecks are available. The sandbox does not accept uploads, real transaction IDs, or customer records. Reviewing your own workflow requires a separately scoped paid pilot.</p>
        <div class="rp-controls" hidden>
          <div><label for="rp-rail">Payment rail</label><select id="rp-rail"><option value="ach">ACH · Bank</option><option value="xrpl">XRPL · Crypto</option></select></div>
          <div><label for="rp-scenario">Evidence stage</label><select id="rp-scenario"><option value="initial">Initial report</option><option value="recheck">Recheck after updated evidence</option></select></div>
          <button type="button" class="btn" id="rp-run">Run fictional case</button>
        </div>
        <noscript><p>JavaScript is off. Use the ACH or XRPL JSON links above to inspect a case directly.</p></noscript>
        <p class="rp-status" id="rp-status" role="status" aria-live="polite">This sandbox doesn’t authorize retries or move funds.</p>
        <div id="rp-result" hidden>
          <h3 id="rp-result-title"></h3><p id="rp-cutoffs" class="rp-cutoff mono"></p>
          <dl class="rp-totals" id="rp-totals"></dl>
          <ol class="rp-records" id="rp-records" aria-label="Payment decisions"></ol>
          <p class="rp-note" id="rp-disclaimer"></p><a id="rp-json" href="/api/replay-check?rail=ach">Open this API response as JSON <span aria-hidden="true">↗</span></a>
        </div>
      </section>
      <section class="rp-block rp-panel" id="exercise" aria-labelledby="rp-exercise">
        <p class="eyebrow">03 / WRITTEN SCOPE</p><h2 id="rp-exercise">Rehearse before an incident.</h2>
        <p>Paid engagements <strong>from $25,000</strong>, subject to scope and availability. A recovery exercise can cover one workflow, one simulated outage, a comparison with your current runbook, a written evidence report, and one retest. We confirm deliverables, feasibility, timing, and price in writing before invoicing.</p>
        <p><strong>ACH processor changes.</strong> In a private evaluation, Replay Check can use an institution-supplied, attested mapping to link old and new processor references to the same original payment. A confirmed prior posting is Do not retry. When that payment identity cannot be established because the mapping is missing, expired or conflicting, Hold. This is a supplied-record consistency check, not independent verification of the export or production bank integration. Testing in a bank-owned sandbox is still pending.</p>
        <div class="rp-actions"><a class="btn" href="${mail}">Request a written scope</a><a class="btn ghost" href="/guides/">Back to workflow guides</a></div>
        <p class="rp-note">The inquiry opens an email, not checkout. Don’t send credentials or customer records. Multi-rail and bank-controlled deployments require separate evaluation and are not production offerings today.</p>
      </section>
    </div>`;
  await write("replay-check/index.html", renderPage({
    title: "Replay Check · ACH and XRPL payment recovery | NOSHASHI",
    description: "Compare two fictional payment recovery cases before resending: see which ACH or XRPL items might duplicate and which still need evidence.",
    path: PATH, body,
    head: '<link rel="stylesheet" href="/assets/replay-check.css">',
    scripts: '<script src="/assets/replay-check.js" defer></script>',
    structured: [breadcrumb("Replay Check", PATH)],
  }));
}
