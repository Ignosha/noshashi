import { breadcrumb, ORIGIN, renderPage } from "../api/_lib/shell.js";
import { esc } from "../api/_lib/html.js";

const PATH = "/guides/";
const REPORT = "/evidence-report/#payout-exception";
const DEMO = "/continuity/rlusd-case/";
const QUICKSTART = [
  {
    title: "Check a public destination",
    url: "/api/v1/destination-preflight?account=rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B",
    summary: "Look for verdict and findings. This example flagged a required destination tag. It does not tell you which tag belongs to a customer.",
  },
  {
    title: "Read a historical payment receipt",
    url: "/api/v1/payment-receipt?hash=5FC7E155879CC2D22515706B487D6025DF6B67F261B347B5226C22FE47338840",
    summary: "Read delivered_amount.value and its currency and issuer together. The sample delivered 0.006 RLUSD. The receipt cannot confirm what a business posted internally.",
  },
];

export const GUIDE_PAGES = [[PATH, "monthly", "0.8"]];

export async function buildGuides(write) {
  const quickstart = QUICKSTART.map(({ title, url, summary }) => `
    <article class="gd-example"><h3>${esc(title)}</h3>
      <p>${esc(summary)}</p>
      <pre tabindex="0" aria-label="${esc(title)} cURL command"><code>${esc(`curl -fsS "${ORIGIN}${url}"`)}</code></pre>
      <a class="btn ghost" href="${esc(ORIGIN + url)}">Open example JSON <span aria-hidden="true">↗</span></a>
    </article>`).join("\n");
  const paidMail = "mailto:institutions@noshashi.app?" + [
    "subject=" + encodeURIComponent("NOSHASHI API integration scope"),
    "body=" + encodeURIComponent("Organization:\nWorkflow:\nEndpoint or feature:\nApproximate requests per month:\n\nPlease confirm availability, access and pricing in writing. Do not include keys or customer data."),
  ].join("&amp;");
  const body = `
    <div class="gd-head"><p class="eyebrow">NOSHASHI / FIELD GUIDES</p>
      <h1>Start with the job.</h1><p>Check a payment, read the evidence, or connect the API. Start with one example; no account or wallet is needed for public reads.</p>
      <nav class="gd-index" aria-label="Guide sections">
        <a href="#investigate">Investigate a mismatch</a><a href="#before-sending">Check before sending</a>
        <a href="#verify">Verify what arrived</a><a href="#api">Build with the API</a><a href="#replay-check">Rehearse a retry</a>
      </nav>
    </div>
    <section class="gd-panel gd-feature" id="investigate" aria-labelledby="gd-investigate">
      <div class="gd-copy"><p class="eyebrow">01 / RECONCILIATION · FICTIONAL WALKTHROUGH</p>
        <h2 id="gd-investigate">A deposit arrived, but the balance is wrong.</h2>
        <p>Follow a fictional RLUSD deposit through the instruction, the ledger and the internal credit records.</p>
        <ol><li>Confirm the intended asset, recipient and amount.</li><li>Read the validated ledger receipt and actual delivered amount.</li><li>Compare with the credits your team recorded. Keep the review open when information is missing or conflicts.</li></ol>
        <div class="gd-actions">
          <a class="btn" href="${DEMO}">Walk through the example</a>
          <a class="btn ghost" href="#verify">Try a free check</a>
          <a class="btn ghost" href="${REPORT}">Request a $1,250 written review</a>
        </div>
        <p class="gd-note">Review one case by email. Scope and delivery timing are confirmed before invoicing. The ledger alone cannot prove that an internal balance was credited.</p>
      </div>
      <dl class="gd-record" aria-label="Fictional sample result">
        <div><dt>Expected</dt><dd>100 RLUSD</dd></div>
        <div><dt>Ledger delivery</dt><dd>100 RLUSD · once</dd></div>
        <div><dt>Internal credits</dt><dd>200 RLUSD · twice</dd></div>
        <div><dt>Review result</dt><dd><strong>HOLD</strong></dd></div>
      </dl>
    </section>
    <div class="gd-grid">
      <section class="gd-panel" id="before-sending" aria-labelledby="gd-before">
        <p class="eyebrow">02 / BEFORE PAYMENT · PUBLIC READ</p><h2 id="gd-before">Check before sending.</h2>
        <ol><li>Use the recipient’s public XRPL address to see whether a destination tag is required.</li><li>Verify the exact tag with the recipient on a trusted channel before approving a payment.</li><li>For issued assets, check issuer controls and current funded liquidity separately.</li></ol>
        <div class="gd-actions"><a class="btn" href="${ORIGIN + QUICKSTART[0].url}">Run the tag example</a><a class="btn ghost" href="/marketplace/#issuer-risk">Inspect issuer controls</a><a class="btn ghost" href="/book-health/">Inspect funded liquidity</a></div>
        <p class="gd-note">A public check cannot identify a customer’s tag or approve a payment.</p>
      </section>
      <section class="gd-panel" id="verify" aria-labelledby="gd-verify">
        <p class="eyebrow">03 / AFTER PAYMENT · PUBLIC READ</p><h2 id="gd-verify">Verify what arrived.</h2>
        <ol><li>Start with the public transaction hash.</li><li>Check status and the delivered amount, then compare the recipient, tag, currency and issuer with the original instruction.</li><li>Keep the receipt; consult the team’s posting record separately if the balance does not match.</li></ol>
        <div class="gd-actions"><a class="btn" href="${ORIGIN + QUICKSTART[1].url}">Open a real ledger receipt</a><a class="btn ghost" href="/marketplace/#payment-assurance">Explore Payment Assurance</a></div>
        <p class="gd-note">A successful transaction is not proof that the full requested amount arrived or that someone credited it internally.</p>
      </section>
    </div>
    <section class="gd-panel" id="api" aria-labelledby="gd-api">
      <p class="eyebrow">04 / DEVELOPERS · LIVE READ-ONLY</p><h2 id="gd-api">Make your first API request.</h2>
      <p>These examples read XRPL Mainnet. No key, wallet or account is needed. Save the named ledger and receipt digest with the result. Do not treat an HTTP error, REVIEW or missing evidence as approval.</p>
      <div class="gd-grid gd-quickstart">${quickstart}</div>
      <div class="gd-actions"><a class="btn" href="/docs/api/">Read the API reference</a><a class="btn ghost" href="/marketplace/">Browse APIs and limits</a></div>
    </section>
    <section class="gd-panel" id="replay-check" aria-labelledby="gd-replay">
      <p class="eyebrow">05 / INCIDENT RECOVERY · FICTIONAL SANDBOX</p><h2 id="gd-replay">Check a batch before retrying.</h2>
      <p>Replay Check shows which items could be paid twice and which need more evidence. Explore separate ACH bank and XRPL crypto scenarios, without uploading records or sending a payment.</p>
      <div class="gd-actions"><a class="btn" href="/replay-check/">Open Replay Check</a><a class="btn ghost" href="/api/replay-check?rail=ach">Inspect the fictional ACH API response</a></div>
    </section>
    <section class="gd-panel gd-next" aria-labelledby="gd-next">
      <p class="eyebrow">NEXT STEP / PAID INTEGRATION</p>
      <h2 id="gd-next">Scope one integration in writing.</h2>
      <p>Tell us which endpoint you need, what your team wants to verify, and approximate volume. We’ll confirm access, deliverables and pricing before invoicing. The link opens an email draft; it does not buy access or issue a key. Do not send secrets or customer records.</p>
      <div class="gd-actions"><a class="btn" href="${paidMail}">Request written API scope</a><a class="btn ghost" href="/developers/">Developer portal</a></div>
      <p class="gd-note"><strong>Protect: evaluation only.</strong> Protect is separate from the public APIs. No production signer integration or payment execution is offered here.</p>
    </section>
    <section class="gd-panel" aria-labelledby="gd-learn"><p class="eyebrow">REFERENCE / SELF-PACED LEARNING</p><h2 id="gd-learn">Go deeper when you need it.</h2>
      <div class="gd-actions"><a class="btn ghost" href="/academy/">Academy lessons</a><a class="btn ghost" href="/tutorials/">Video tutorials</a><a class="btn ghost" href="/docs/">Documentation</a></div>
    </section>`;
  await write("guides/index.html", renderPage({
    title: "Guides and API Quickstart | NOSHASHI",
    description: "Choose an XRP Ledger payment workflow, walk through a fictional credit mismatch, or run your first read-only NOSHASHI API request.",
    path: PATH,
    current: "guides",
    body,
    head: '<link rel="stylesheet" href="/assets/workflow-guides.css">',
    structured: [breadcrumb("Guides", PATH)],
  }));
}
