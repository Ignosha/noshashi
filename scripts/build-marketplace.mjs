import { readFile } from "node:fs/promises";
import { renderPage, breadcrumb } from "../api/_lib/shell.js";
import { PILOT } from "../api/_lib/pilot-order.js";
import { RIPPLING_PLANS } from "../api/_lib/rippling-keys.js";
import { STABLECOIN_PLANS } from "../api/_lib/stablecoin-keys.js";
import { WATCH_MONTHLY_CENTS } from "../api/create-checkout-session.js";

const plans = Object.entries(RIPPLING_PLANS).filter(([id]) => id !== "free");
const coinPlans = Object.entries(STABLECOIN_PLANS).filter(([id]) => id !== "free");

const catalog = [
  { name: "Signer Quorum", group: "Custody · signing controls", description: "Find the smallest group of signers that can meet quorum and identify any signer whose absence would block multisigning.", endpoint: "GET /api/v1/signer-quorum", tool: "signer-quorum" },
  { name: "Ticket Capacity", group: "Payments · batch operations", description: "Compare a planned batch against the wallet’s unused XRPL Tickets and see how many more it needs.", endpoint: "GET /api/v1/ticket-capacity", tool: "ticket-capacity" },
  { name: "Destination Preflight", group: "Payments · before sending", description: "Check an XRP recipient for a required destination tag, deposit authorization, or an XRP preference before you send.", endpoint: "GET /api/v1/destination-preflight", tool: "destination-preflight" },
  { name: "Payment Receipt", group: "Payments · after settlement", description: "Use a transaction hash to see what reached the destination and save a digest of the evidence.", endpoint: "GET /api/v1/payment-receipt", tool: "payment-receipt" },
  { name: "Asset Risk", group: "Treasury · pre-trade", description: "Check the issuer’s controls and see how much of a position its XRP order book can fill.", endpoint: "GET /api/v1/asset-risk", tool: "asset-risk" },
  { name: "Rippling Exposure", group: "Wallets · single account", description: "Check one wallet for balances linked through trust lines with rippling enabled.", endpoint: "GET /api/v1/rippling", tool: "rippling" },
  { name: "Rippling Fleet", group: "Custody · paid API", description: "Check multiple wallets in one request. Starter covers up to 25 wallets per scan.", endpoint: "POST /api/v1/rippling/batch", href: "#plans", action: "Compare paid plans" },
  { name: "Issuer State", group: "Issuers · ledger evidence", description: "Read an issuer’s AccountRoot and signer list from a validated ledger.", endpoint: "GET /api/issuer-state", tool: "issuer-state" },
  { name: "Payment Review", group: "Payments · reconciliation", description: "Compare an actual payment with the amount, asset and recipient your team expected.", endpoint: "POST /api/settlement-check", href: "/settlement-desk/", action: "Open settlement check" },
  { name: "Stablecoin Controls", group: "Stablecoins · issuer powers", description: "See whether the RLUSD or USDC issuer can claw back or freeze, and how many signer keys must agree to act.", endpoint: "GET /api/v1/stablecoin/controls", tool: "stablecoin-controls" },
  { name: "Stablecoin Exit Depth", group: "Stablecoins · liquidity", description: "How much RLUSD or USDC the AMM pool and order book can absorb within 0.5%, 1%, 2% and 5% of the reference price.", endpoint: "GET /api/v1/stablecoin/depth", tool: "stablecoin-depth" },
  { name: "Stablecoin Supply Log", group: "Stablecoins · mint and burn", description: "Net change in XRPL supply over 1, 7 and 30 days, read from the issuer's obligations at past ledgers.", endpoint: "GET /api/v1/stablecoin/supply-log", tool: "stablecoin-supply-log" },
  { name: "Issuer Events", group: "Stablecoins · issuer powers", description: "Each key, signer or power change the issuer has made, with dates. Subscribe to Issuer Watch for email alerts.", endpoint: "GET /api/v1/stablecoin/events", tool: "stablecoin-events" },
  { name: "Lookalike Scan", group: "Stablecoins · fake tokens", description: "Scan a wallet's trust lines for tokens that copy the RLUSD or USDC code or name from another issuer.", endpoint: "GET /api/v1/stablecoin/lookalikes", tool: "stablecoin-lookalikes" },
  { name: "Stablecoin Payment Preflight", group: "Stablecoins · before sending", description: "Check whether RLUSD or USDC can arrive: trust line, limit room, freezes, issuer authorization and destination tag.", endpoint: "GET /api/v1/stablecoin/preflight", tool: "stablecoin-preflight" },
  { name: "Stablecoin Payment Check", group: "Stablecoins · after settlement", description: "Prove what a payment delivered and flag a lookalike issuer, a short payment or a partial-payment flag.", endpoint: "GET /api/v1/stablecoin/payment", tool: "stablecoin-payment" },
  { name: "RLUSD vs USDC", group: "Stablecoins · comparison", description: "Supply, clawback, freeze, signer quorum and exit depth for both coins at one ledger.", endpoint: "GET /api/v1/stablecoin/compare", tool: "stablecoin-compare" },
  { name: "Cross-chain RLUSD", group: "Stablecoins · supply", description: "RLUSD obligations on the XRP Ledger and totalSupply on Ethereum, shown side by side and never summed.", endpoint: "GET /api/v1/stablecoin/crosschain", tool: "stablecoin-crosschain" },
  { name: "Month-end Holder Statement", group: "Stablecoins · paid API", description: "A wallet's RLUSD or USDC balance at the last ledger of a date, with issuer controls and supply at that ledger, for auditors.", endpoint: "GET /api/v1/stablecoin/statement", href: "#stablecoin-plans", action: "Compare Stablecoin Desk plans" },
  { name: "Stablecoin Reconciliation", group: "Stablecoins · paid API", description: "Check a batch of expected stablecoin payments against the ledger in one request. Builder covers 25 per call.", endpoint: "POST /api/v1/stablecoin/reconcile", href: "#stablecoin-plans", action: "Compare Stablecoin Desk plans" },
  { name: "Stablecoin Evidence Report", group: "Stablecoins · paid API", description: "Controls and exit depth in one report with a SHA-256 receipt, to attach to a treasury or risk review.", endpoint: "GET /api/v1/stablecoin/report", href: "#stablecoin-plans", action: "Compare Stablecoin Desk plans" },
];

export async function buildMarketplace(write) {
  const receiptModule = await readFile(new URL("../api/_lib/asset-risk-receipt.js", import.meta.url), "utf8");
  await write("assets/asset-risk-receipt.mjs", receiptModule);
  await write("marketplace/pilot/index.html", renderPage({
    path: "/marketplace/pilot/", current: "marketplace", title: "Pilot agreement and invoice | NOSHASHI",
    description: "Review the agreement and create an invoice for an XRPL payment reconciliation pilot.",
    head: '<link rel="stylesheet" href="/assets/marketplace.css">',
    scripts: '<script type="module" src="/assets/pilot-order.mjs"></script>',
    body: `<div class="pilot-desk"><div class="page-head"><p class="eyebrow">NOSHASHI LABS · Pilot order</p><h1>${PILOT.title}</h1>
      <p>$1,250 USD · One-time fee · Invoice due in 30 days</p></div>
      <section class="mp-section"><h2>Pilot agreement</h2><p>${PILOT.terms}</p>
      <p>Order terms ${PILOT.version}. After acceptance, save the agreement and open the invoice to pay or share it with your billing team.</p>
      <p role="status" id="pilot-mode">Checking billing availability…</p>
      <form class="panel mp-form" id="pilot-form" data-version="${PILOT.version}">
      <fieldset disabled><legend>Buyer details</legend>
      <label>Payment method <select name="paymentMethod"><option value="online">Pay online</option><option value="bank" hidden disabled>Direct bank transfer</option></select></label>
      <label>Company legal name <input name="company" autocomplete="organization" required maxlength="150"></label>
      <label>Authorized representative’s full name <input name="signer" autocomplete="name" required maxlength="150"></label>
      <label>Billing email <input name="email" type="email" autocomplete="email" required maxlength="150"></label>
      <label><input name="accept" type="checkbox" required style="width:auto"> I am authorized to accept this pilot agreement for the company named above and agree to its terms.</label>
      <button class="btn" type="submit">Accept agreement and create invoice</button></fieldset></form>
      <p id="pilot-status" role="status"></p><article class="pilot-paper" id="pilot-result" hidden><header><p class="eyebrow">NOSHASHI LABS · Ledger Desk</p><h2>Accepted pilot agreement</h2></header>
      <dl><dt>Buyer</dt><dd id="pilot-company"></dd><dt>Authorized representative</dt><dd id="pilot-signer"></dd><dt>Billing email</dt><dd id="pilot-email"></dd><dt>Order reference</dt><dd id="pilot-ref"></dd></dl><h3>Scope and acceptance record</h3><pre id="pilot-agreement"></pre>
      <section id="pilot-billing" hidden><h3>Invoice</h3><p id="pilot-invoice-summary"></p><p role="status" id="pilot-balance"></p><pre id="pilot-bank" hidden></pre><button id="pilot-refresh" type="button" class="btn ghost">Check payment status</button></section>
      <a class="btn" id="pilot-invoice">Open Stripe invoice</a> <button class="btn ghost" type="button" id="pilot-print">Print or save PDF</button> <button class="btn ghost" type="button" id="pilot-save">Download agreement</button></article>
      <p>Order questions? <a href="mailto:founder@noshashi.app">founder@noshashi.app</a></p></section></div>`,
  }));
  const body = `<div class="page-head">
  <p class="eyebrow">NOSHASHI · XRPL developer marketplace</p>
  <h1>XRPL APIs for payments, wallets and treasury.</h1>
  <p>Check a payment destination, verify what arrived, or test a wallet for rippling exposure. Try a public check and copy the API call into your workflow.</p>
  <nav class="mp-actions" aria-label="Marketplace sections">
    <a class="btn ghost" href="/marketplace/pilot/">Pilot agreement &amp; invoice</a>
    <a class="btn" href="#api-catalog">Browse APIs</a>
    <a class="btn ghost" href="#plans">See plans from $299/month</a>
    <a class="btn ghost" href="/docs/api/">API reference</a>
  </nav>
</div>
<section id="api-catalog" class="mp-section mp-catalog" aria-labelledby="shelf-title">
  <div class="mp-shelf-heading">
    <h2 id="shelf-title">API catalog</h2>
    <div class="mp-shelf-controls" hidden>
      <button type="button" class="btn ghost" id="mp-prev" aria-controls="mp-shelf">Previous</button>
      <button type="button" class="btn ghost" id="mp-next" aria-controls="mp-shelf">Next</button>
    </div>
  </div>
  <label class="mp-filter" hidden id="mp-filter-wrap">Workflow
    <select id="mp-filter"><option>All workflows</option>${[...new Set(catalog.map(item => item.group.split(" · ")[0]))].sort().map(group => `<option>${group}</option>`).join("")}</select>
    <span role="status" id="mp-count"></span></label>
  <div class="mp-shelf" id="mp-shelf" tabindex="0" role="region" aria-label="Horizontally scrollable API catalog">
    ${catalog.map((item) => `<article class="mp-api-card" data-group="${item.group.split(" · ")[0]}">
      <p class="mp-api-group">${item.group}</p>
      <h3>${item.name}</h3>
      <p>${item.description}</p>
      <code>${item.endpoint}</code>
      ${item.tool ? `<a class="btn ghost" href="#lab" data-mp-tool="${item.tool}">Try ${item.name}</a>` : `<a class="btn ghost" href="${item.href}">${item.action}</a>`}
    </article>`).join("")}
  </div>
</section>
<section id="plans" class="mp-section" aria-labelledby="plans-title">
  <h2 id="plans-title">Rippling Exposure API plans</h2>
  <p>Choose a monthly plan for fleet scans. Claim your API key after Stripe confirms card payment, or request an invoice for manual setup.</p>
  <div id="mp-checkout-return" class="panel mp-form" hidden>
    <h3>Your Rippling API key</h3>
    <p id="mp-key-status" role="status"></p>
    <button type="button" class="btn ghost" id="mp-key-claim" hidden>Claim API key</button>
    <label for="mp-issued-key" id="mp-issued-key-label" hidden>Copy and save your API key securely</label>
    <input id="mp-issued-key" type="password" readonly autocomplete="off" spellcheck="false" hidden>
    <button type="button" class="btn ghost" id="mp-key-copy" hidden>Copy API key</button>
  </div>
  <p id="mp-checkout-status" role="status"></p>
  <p><a href="mailto:institutions@noshashi.app?subject=Recover%20my%20Rippling%20API%20key">Need help recovering a purchased key?</a></p>
  <div class="mp-grid mp-plans">${plans.map(([id, plan]) => `
    <article class="panel">
      <h3>${plan.label}</h3>
      <p>${{ starter: "For wallet teams checking a small fleet.", desk: "For larger fleets and token issuer reviews.", institution: "For custody and issuer teams with broader coverage." }[id]}</p>
      <p class="mp-price">$${plan.monthly_usd.toLocaleString("en-US")} <small>/ month</small></p>
      <ul>
        <li>${plan.per_minute} checks per minute</li>
        <li>${plan.batch} wallets per fleet scan</li>
        ${plan.issuer_holders ? `<li>Up to ${plan.issuer_holders.toLocaleString("en-US")} holders per issuer</li>` : ""}
      </ul>
      <button class="btn" type="button" data-mp-checkout="${id}" hidden>Buy ${plan.label}</button>
      <a class="btn ghost" href="mailto:institutions@noshashi.app?subject=${encodeURIComponent(`Rippling Exposure API: ${plan.label} plan`)}">Request ${plan.label} invoice</a>
    </article>`).join("")}</div>
  <p><a href="/rippling/#plans">See Rippling API requests and plan limits</a></p>
</section>
<section id="stablecoin-plans" class="mp-section" aria-labelledby="stablecoin-plans-title">
  <h2 id="stablecoin-plans-title">Stablecoin Desk API plans</h2>
  <p>The free tier covers every read endpoint at ${STABLECOIN_PLANS.free.per_minute} requests a minute. Paid keys add reconciliation, evidence reports and month-end holder statements for RLUSD and USDC. Pay by card and the key is issued on the spot.</p>
  <div id="mp-coin-checkout-return" class="panel mp-form" hidden>
    <h3>Your Stablecoin Desk API key</h3>
    <p id="mp-coin-key-status" role="status"></p>
    <button type="button" class="btn ghost" id="mp-coin-key-claim" hidden>Claim API key</button>
    <label for="mp-coin-issued-key" id="mp-coin-issued-key-label" hidden>Copy and save your API key securely</label>
    <input id="mp-coin-issued-key" type="password" readonly autocomplete="off" spellcheck="false" hidden>
    <button type="button" class="btn ghost" id="mp-coin-key-copy" hidden>Copy API key</button>
  </div>
  <p id="mp-coin-checkout-status" role="status"></p>
  <div class="mp-grid mp-plans">${coinPlans.map(([id, plan]) => `
    <article class="panel">
      <h3>${plan.label}</h3>
      <p>${{ builder: "For a payments or treasury team building on RLUSD.", team: "For desks reconciling stablecoin flows every day.", institution: "For issuers, custodians and auditors." }[id]}</p>
      <p class="mp-price">$${plan.monthly_usd.toLocaleString("en-US")} <small>/ month</small></p>
      <ul>
        <li>${plan.per_minute} requests per minute</li>
        <li>${plan.reconcile} payments per reconciliation</li>
        <li>Evidence reports and holder statements</li>
      </ul>
      <button class="btn" type="button" data-mp-coin-checkout="${id}" hidden>Buy ${plan.label} by card</button>
      <a class="btn ghost" href="mailto:institutions@noshashi.app?subject=${encodeURIComponent(`Stablecoin Desk API: ${plan.label} plan`)}">Request ${plan.label} invoice</a>
    </article>`).join("")}</div>
  <p><a href="/stablecoins/">Open the Stablecoin Desk workspace and API reference</a></p>
</section>
<section id="lab" class="mp-section" aria-labelledby="lab-title">
  <h2 id="lab-title">Live API workbench</h2>
  <p>Enter a public XRPL address or transaction hash. Copy the request into your integration.</p>
  <div class="mp-grid mp-lab">
    <form class="panel mp-form" id="mp-request">
      <label for="mp-tool">API</label>
      <select id="mp-tool">
        ${catalog.filter((item) => item.tool).map((item) => `<option value="${item.tool}">${item.name}</option>`).join("")}
      </select>
      <div class="mp-fields" id="mp-account-fields">
        <label for="mp-address" id="mp-address-label">Destination account</label>
        <input id="mp-address" required pattern="r[1-9A-HJ-NP-Za-km-z]{24,34}" autocomplete="off" spellcheck="false" value="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B">
      </div>
      <div class="mp-fields" id="mp-coin-fields" hidden>
        <label for="mp-coin">Stablecoin</label>
        <select id="mp-coin" disabled><option value="rlusd">RLUSD</option><option value="usdc">USDC</option></select>
      </div>
      <div class="mp-fields" id="mp-batch-fields" hidden>
        <label for="mp-batch">Planned transactions</label>
        <input id="mp-batch" disabled required type="number" min="1" max="250" step="1" value="12">
      </div>
      <div class="mp-fields" id="mp-tag-fields">
        <label for="mp-tag">Destination tag (optional)</label>
        <input id="mp-tag" type="number" step="1" min="0" max="4294967295">
      </div>
      <div class="mp-fields" id="mp-hash-fields" hidden>
        <label for="mp-hash">Transaction hash</label>
        <input id="mp-hash" disabled required maxlength="64" pattern="[0-9a-fA-F]{64}" autocomplete="off" spellcheck="false">
      </div>
      <fieldset id="mp-asset" hidden disabled>
        <legend>Issued asset</legend>
        <label for="mp-currency">Currency code</label>
        <input id="mp-currency" required maxlength="40" value="USD" spellcheck="false">
        <label for="mp-size">Exit size in token units (optional)</label>
        <input id="mp-size" type="number" step="any" min="0" max="1000000000000000" value="1000">
      </fieldset>
      <button class="btn" type="submit">Run live check</button>
    </form>
    <div class="panel">
      <label for="mp-language">Request format</label>
      <select id="mp-language"><option value="curl">cURL</option><option value="js">JavaScript</option><option value="python">Python</option></select>
      <pre><code id="mp-code"></code></pre>
      <button class="btn ghost" type="button" id="mp-copy">Copy request</button>
      <p id="mp-copy-status" role="status"></p>
      <h3>Response</h3>
      <p id="mp-response-status" role="status">Run a check to see the API response.</p>
      <pre id="mp-result" hidden></pre>
      <div class="mp-actions">
        <button class="btn ghost" type="button" id="mp-download" hidden>Download JSON</button>
        <a id="mp-verify-result" href="#verify" hidden>Check this receipt</a>
      </div>
    </div>
  </div>
  <noscript><p>JavaScript is required for the workbench. You can call these endpoints using the <a href="/developers/">developer examples</a>.</p></noscript>
</section>
<section id="verify" class="mp-section" aria-labelledby="verify-title">
  <h2 id="verify-title">Ledger receipt checker</h2>
  <p>Paste a Signer Quorum, Ticket Capacity, Asset Risk, Destination Preflight, Payment Receipt or Stablecoin Desk response to check whether its contents match its SHA-256 receipt. This runs in your browser. To detect tampering by someone who can also rewrite the receipt, compare against a digest you saved separately.</p>
  <form class="panel mp-form" id="mp-receipt">
    <label for="mp-json">API response JSON</label>
    <textarea id="mp-json" rows="6" required spellcheck="false"></textarea>
    <label for="mp-digest">Previously saved SHA-256 digest (optional)</label>
    <input id="mp-digest" pattern="[0-9a-fA-F]{64}" maxlength="64" spellcheck="false" autocomplete="off">
    <button class="btn" type="submit">Check receipt</button>
    <p id="mp-receipt-status" role="status"></p>
  </form>
</section>
<section id="catalog" class="mp-section" aria-labelledby="catalog-title">
  <h2 id="catalog-title">Reports and monitoring</h2>
  <div class="mp-grid">
    <article class="panel"><h3>Issuer Watch</h3><p>Subscribe for email alerts when an issuer changes ledger settings such as freeze rights, keys or fees.</p><a class="btn" href="/watch/">Subscribe for $${WATCH_MONTHLY_CENTS / 100}/month</a></article>
    <article class="panel"><h3>Ledger Evidence Report</h3><p>Order a report covering the public issuer or wallet activity you select.</p><a class="btn ghost" href="/evidence-report/">View reports and buy</a></article>
  </div>
</section>
<section class="mp-section" aria-labelledby="feedback-title">
  <h2 id="feedback-title">Building something on XRPL?</h2>
  <p>Tell us which ledger check you want to integrate and how often you need it.</p>
  <div class="mp-actions"><a class="btn" href="/contact/?topic=institutions">Request an integration walkthrough</a><button id="mp-share" class="btn ghost" type="button">Copy marketplace link</button></div>
  <p id="mp-share-status" role="status"></p>
</section>`;

  await write("marketplace/index.html", renderPage({
    title: "XRPL API Marketplace | NOSHASHI",
    description: "Try live XRP Ledger APIs, verify Asset Risk receipts, integrate payment reconciliation, and compare NOSHASHI fleet scanning and monitoring plans.",
    path: "/marketplace/",
    current: "marketplace",
    head: '<link rel="stylesheet" href="/assets/marketplace.css">',
    body,
    scripts: '<script type="module" src="/assets/marketplace.mjs"></script>',
    structured: [breadcrumb("API Marketplace", "/marketplace/")],
  }));
}
