import { readFile } from "node:fs/promises";
import { renderPage, breadcrumb } from "../api/_lib/shell.js";
import { PILOT } from "../api/_lib/pilot-order.js";
import { RIPPLING_PLANS } from "../api/_lib/rippling-keys.js";
import { STABLECOIN_PLANS } from "../api/_lib/stablecoin-keys.js";
import { WATCH_MONTHLY_CENTS } from "../api/create-checkout-session.js";
import { LIMIT_PER_MINUTE as POLICY_LIMIT } from "../api/_lib/policy-decision.js";
import { LIMIT_PER_MINUTE as ASSET_RISK_LIMIT } from "../api/_lib/routes/asset-risk.js";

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
  { name: "Payment Review", group: "Payments · reconciliation", description: "Compare an actual payment with the recipient, tag, sender, asset and amount your team expected. Queue several in the settlement desk, or check one in the Console.", endpoint: "POST /api/settlement-check", href: "/settlement-desk/", action: "Open settlement check" },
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


/*
 * The six API products. Every endpoint listed here is routed in
 * vercel.json and answered by api/tools.js or api/*.js today, except the
 * Policy Decision API, which is marked planned and has no endpoint. Access
 * and limits are read from the code (see the rate limits in
 * api/_lib/routes/*.js and the plans in *-keys.js), not written by hand
 * where a constant exists.
 */
const free = "Free";
const paidFrom = (planSet) => `Paid key · from $${Math.min(...Object.values(planSet).filter((p) => p.monthly_usd).map((p) => p.monthly_usd)).toLocaleString("en-US")}/month`;

export const FAMILIES = [
  {
    id: "payment-assurance", name: "Payment Assurance API", status: "operational",
    job: "Before sending, whether the recipient can receive the payment. After settlement, what the payment actually delivered.",
    who: "Payment operations, exchanges, custodians and wallet teams.",
    auth: "None for these endpoints.",
    limits: "Payment Review and delivered amounts: 10 requests a minute per caller. Other endpoints are cached reads; fair use applies.",
    pricing: "Free. Volume, scheduled checks and contracted terms are part of Institutional plans.",
    docs: "/docs/api/",
    endpoints: [
      ["GET /api/v1/destination-preflight", "Destination tag, deposit authorization and XRP preference, before you send", free, { tool: "destination-preflight" }],
      ["GET /api/v1/payment-receipt", "What a transaction delivered to its destination, with an evidence digest", free, { tool: "payment-receipt" }],
      ["POST /api/settlement-check", "An actual payment against the recipient, tag, sender, asset and amount you expected, field by field", free, { href: "/console/#intent" }],
      ["GET /api/delivered", "Delivered amounts across an account's recent payments, partial payments flagged", free, { href: "/console/#delivered" }],
      ["GET /api/v1/ticket-capacity", "Whether a planned batch has enough unused Tickets", free, { tool: "ticket-capacity" }],
    ],
  },
  {
    id: "issuer-risk", name: "Issuer Risk API", status: "operational",
    job: "What an issuer can still do to holders: freeze, claw back, require authorization, and how many keys must agree to act.",
    who: "Listing, risk and treasury teams accepting issued assets; custodians.",
    auth: "None for public endpoints. Fleet and issuer-holder scans take a paid Rippling key: Authorization: Bearer nsh_rip_…",
    limits: `Asset Risk: ${ASSET_RISK_LIMIT} uncached requests a minute. Rippling free tier: ${RIPPLING_PLANS.free.per_minute} a minute, ${RIPPLING_PLANS.free.per_day} a day.`,
    pricing: `Free for single checks. Fleet and holder scans: ${paidFrom(RIPPLING_PLANS)}.`,
    docs: "/docs/api/",
    endpoints: [
      ["GET /api/v1/asset-risk", "Issuer controls and an authority verdict, with funded depth for a position size", free, { tool: "asset-risk" }],
      ["GET /api/issuer-state", "An issuer's AccountRoot flags and signer list at a validated ledger", free, { tool: "issuer-state" }],
      ["GET /api/authority", "The issuer authority certificate: powers, keys and a fingerprint you can recompute", free, { href: "/certificate/" }],
      ["GET /api/issuer-history", "Each key, signer or power change an issuer has made", free, { href: "/console/#history" }],
      ["GET /api/v1/signer-quorum", "The smallest signer group that meets quorum, and any signer whose absence blocks it", free, { tool: "signer-quorum" }],
      ["GET /api/v1/rippling", "Balances in one wallet linked through trust lines with rippling enabled", free, { tool: "rippling" }],
      ["POST /api/v1/rippling/batch", "The same check across a fleet of wallets", paidFrom(RIPPLING_PLANS), { href: "#plans" }],
    ],
  },
  {
    id: "liquidity", name: "Funded Liquidity & Slippage API", status: "operational",
    job: "How much of a position the order book and AMM can actually fill, counting only offers their owners can fund.",
    who: "Trading desks, treasury teams and market makers sizing a trade or an exit.",
    auth: "None.",
    limits: `Asset Risk: ${ASSET_RISK_LIMIT} uncached requests a minute. Stablecoin depth: ${STABLECOIN_PLANS.free.per_minute} a minute on the free tier.`,
    pricing: "Free.",
    docs: "/docs/api/",
    endpoints: [
      ["GET /api/v1/asset-risk", "Funded depth and the fill for a given size, beside the issuer controls", free, { tool: "asset-risk" }],
      ["GET /api/book", "Quoted depth against depth an owner can deliver, for one book", free, { href: "/console/#book" }],
      ["GET /api/book-health", "Quoted against fillable on the books that matter most, at one ledger, by date", free, { href: "/book-health/" }],
      ["GET /api/v1/stablecoin/depth", "What the RLUSD or USDC pool and book absorb within 0.5%, 1%, 2% and 5%", free, { tool: "stablecoin-depth" }],
    ],
  },
  {
    id: "policy-decision", name: "Policy Decision API", status: "operational",
    job: "Evaluate an account against the desktop engine’s reference credential, reserve and transfer-ceiling rules. Returns GO, HOLD, NO-GO or INSUFFICIENT DATA with reasons and a receipt; incomplete required evidence produces no decision.",
    who: "Engineers evaluating deterministic account-level policy checks before integrating their own approved workflow.",
    auth: "None. Public ledger reads only; no keys, account login or private payment data.",
    limits: `${POLICY_LIMIT} requests a minute per caller per warm instance; 4 KB JSON body; bounded credential pagination. Not a distributed institutional quota.`,
    pricing: "Free. No billing changes or paid entitlement implied.",
    docs: "/developers/policy-decision/",
    today: "Uses the same rule implementation as the desktop engine. Reference profiles are configured examples, not legal standards or on-ledger domains. Custom institutional policies and adapters for destination, issuer risk, delivered amounts and liquidity remain planned for this endpoint.",
    endpoints: [["POST /api/v1/policy/decide", "Account, credentials and live reserve at one validated ledger, evaluated against a documented reference profile", free, { href: "/console/#policy" }]],
  },
  {
    id: "audit-evidence", name: "Audit Evidence API", status: "operational",
    job: "Evidence an auditor can re-run: every reading names its validated ledger and carries a SHA-256 receipt over the exact response.",
    who: "Auditors, finance and compliance teams, and issuers preparing attestations.",
    auth: "None for receipts on public responses. Reports, statements and reconciliation take a paid Stablecoin Desk key: Authorization: Bearer nsh_stc_…",
    limits: "Per plan: requests a minute and payments per reconciliation, listed with the plans below.",
    pricing: `Receipts are free. Reports and statements: ${paidFrom(STABLECOIN_PLANS)}. Ledger Evidence Reports are ordered one at a time.`,
    docs: "/docs/evidence/",
    endpoints: [
      ["Every operational response", "A receipt: algorithm, digest and the ledger it was read at. Check one below.", free, { href: "#verify" }],
      ["GET /api/v1/stablecoin/report", "Controls and exit depth in one report with a SHA-256 receipt", paidFrom(STABLECOIN_PLANS), { href: "#stablecoin-plans" }],
      ["GET /api/v1/stablecoin/statement", "A wallet's RLUSD or USDC balance at the last ledger of a date, for month-end", paidFrom(STABLECOIN_PLANS), { href: "#stablecoin-plans" }],
      ["POST /api/v1/stablecoin/reconcile", "A batch of expected stablecoin payments checked against the ledger", paidFrom(STABLECOIN_PLANS), { href: "#stablecoin-plans" }],
      ["Ledger Evidence Report", "A written report on an issuer or wallet, ordered and delivered as a document", "Ordered per report", { href: "/evidence-report/" }],
    ],
  },
  {
    id: "stablecoins", name: "Stablecoin Intelligence API", status: "operational",
    job: "RLUSD and USDC on the XRP Ledger: issuer powers, supply changes, exit depth, lookalike tokens and payment checks, at one ledger.",
    who: "Payment providers, treasuries and exchanges holding or settling in stablecoins.",
    auth: "None for read endpoints. Paid endpoints take a Stablecoin Desk key: Authorization: Bearer nsh_stc_…",
    limits: `Free tier: ${STABLECOIN_PLANS.free.per_minute} requests a minute. Paid plans raise this (see below).`,
    pricing: `Read endpoints are free. Reconciliation, reports and statements: ${paidFrom(STABLECOIN_PLANS)}.`,
    docs: "/stablecoins/",
    endpoints: [
      ["GET /api/v1/stablecoin/controls", "Whether the issuer can claw back or freeze, and how many keys must agree", free, { tool: "stablecoin-controls" }],
      ["GET /api/v1/stablecoin/supply-log", "Net XRPL supply change over 1, 7 and 30 days", free, { tool: "stablecoin-supply-log" }],
      ["GET /api/v1/stablecoin/events", "Each key, signer or power change the issuer has made, with dates", free, { tool: "stablecoin-events" }],
      ["GET /api/v1/stablecoin/lookalikes", "Tokens in a wallet that copy the RLUSD or USDC code from another issuer", free, { tool: "stablecoin-lookalikes" }],
      ["GET /api/v1/stablecoin/preflight", "Whether RLUSD or USDC can arrive: trust line, limit, freezes, authorization", free, { tool: "stablecoin-preflight" }],
      ["GET /api/v1/stablecoin/payment", "What a stablecoin payment delivered, with lookalike and partial-payment flags", free, { tool: "stablecoin-payment" }],
      ["GET /api/v1/stablecoin/compare", "Supply, powers, quorum and depth for both coins at one ledger", free, { tool: "stablecoin-compare" }],
      ["GET /api/v1/stablecoin/crosschain", "RLUSD on the XRP Ledger and on Ethereum, side by side, never summed", free, { tool: "stablecoin-crosschain" }],
    ],
  },
];

const STATUS = { operational: ["Operational", "live"], planned: ["Planned", "planned"] };
const escHtml = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function renderExample(example) {
  if (!example) return "";
  const when = example.captured_at ? example.captured_at.slice(0, 10) : "";
  const method = example.request.startsWith("POST ") ? "POST" : "GET";
  const endpoint = example.request.replace(/^(GET|POST) /, "");
  const command = `curl -s "https://www.noshashi.app${endpoint}"${method === "POST" ? ` -H 'Content-Type: application/json' --data '${JSON.stringify(example.request_body)}'` : ""}`;
  return `<details class="mp-example"><summary>Example request and recorded response</summary>
      <pre class="mp-code"><code>${escHtml(command)}</code></pre>
      <p class="mp-recorded">Recorded from XRPL Mainnet at ledger ${example.ledger_index == null ? "—" : Number(example.ledger_index).toLocaleString("en-US")}, ${escHtml(when)}. Receipt <code>${escHtml(String(example.receipt_digest).slice(0, 16))}…</code>. Long arrays are shortened here; the live response is complete and verifies against its receipt.</p>
      <pre class="mp-code mp-json" tabindex="0"><code>${escHtml(JSON.stringify(example.excerpt, null, 2))}</code></pre></details>`;
}

function renderFamilies(examples) {
  const index = FAMILIES.map((f) => `<li><a href="#${f.id}"><span>${f.name}</span><b class="mp-status" data-status="${STATUS[f.status][1]}">${STATUS[f.status][0]}</b></a></li>`).join("");
  const cards = FAMILIES.map((f) => `
  <article class="mp-family" id="${f.id}" aria-labelledby="${f.id}-t">
    <div class="mp-family-head">
      <div><h3 id="${f.id}-t">${f.name}</h3><p class="mp-family-job">${f.job}</p></div>
      <b class="mp-status" data-status="${STATUS[f.status][1]}">${STATUS[f.status][0]}</b>
    </div>
    <dl class="mp-terms">
      <div><dt>For</dt><dd>${f.who}</dd></div>
      <div><dt>Authentication</dt><dd>${escHtml(f.auth).replace(/Authorization: Bearer (nsh_[a-z]+_…)/, "<code>Authorization: Bearer $1</code>")}</dd></div>
      <div><dt>Limits</dt><dd>${f.limits}</dd></div>
      <div><dt>Pricing</dt><dd>${f.pricing}</dd></div>
    </dl>
    ${f.today ? `<p class="mp-today"><b>Available today:</b> ${f.today}</p>` : ""}
    ${f.endpoints.length ? `<table class="mp-endpoints"><caption class="sr-only">${f.name} endpoints</caption>
      <thead><tr><th scope="col">Endpoint</th><th scope="col">What it answers</th><th scope="col">Access</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead>
      <tbody>${f.endpoints.map(([endpoint, what, access, go]) => `<tr><td><code>${endpoint}</code></td><td>${what}</td><td class="mp-access">${access}</td><td>${go.tool
        ? `<a class="mp-try" href="#lab" data-mp-tool="${go.tool}">Try</a>`
        : `<a class="mp-try" href="${go.href}">Open</a>`}</td></tr>`).join("")}</tbody></table>` : ""}
    <p class="mp-family-links"><a href="${f.docs}">${f.status === "planned" ? "Tell us your policy" : "Documentation"}</a>${f.status === "planned" ? "" : `<a href="/contact/?topic=institutions">Integration help</a>`}</p>
    ${renderExample(examples[f.id])}
  </article>`).join("");
  return `<section id="api-catalog" class="mp-section mp-catalog" aria-labelledby="catalog-heading">
  <h2 id="catalog-heading">Six API products</h2>
  <p>Grouped by the decision each one supports. <b>Operational</b> means the endpoint answers from validated XRPL Mainnet today. <b>Planned</b> means it is designed but not offered yet.</p>
  <ol class="mp-index">${index}</ol>
  ${cards}
</section>`;
}

function renderAudience() {
  const rows = [
    ["Small teams & builders", "Start with public checks, inspect the JSON and test one workflow before integrating.", "/developers/"],
    ["Treasury teams", "Review issuer controls, stablecoin delivery and funded depth with source context attached.", "/marketplace/#stablecoins"],
    ["Exchanges & custodians", "Inspect listing controls, destination requirements and what a payment delivered.", "/marketplace/#payment-assurance"],
    ["Trading & liquidity desks", "Compare quoted offers with funded liquidity before relying on a displayed market.", "/marketplace/#liquidity"],
    ["Institutions & audit teams", "Discuss a scoped evaluation of reproducible ledger evidence and review requirements.", "/contact/?topic=institutions"],
  ];
  return `<section class="ft-audiences" id="for-teams" aria-labelledby="ft-teams-title"><div><p class="eyebrow">Who it is for</p><h2 id="ft-teams-title">For the people<br><em>behind the decision.</em></h2><p>From one developer to an institutional review team. Choose the workflow you need to investigate.</p><a class="ft-text-link" href="/console/">Open the Console ↗</a></div><ul class="ft-audience-list">${rows.map(([name, use, href]) => `<li><a href="${href}"><div><b>${name}</b><p>${use}</p></div><span aria-hidden="true">↗</span></a></li>`).join("")}</ul></section>`;
}

function renderCoverage() {
  return `<nav class="ft-coverage" aria-label="Networks, assets and evidence coverage"><p>Coverage &amp; evidence</p><div class="ft-coverage-marks"><a href="/docs/xrpl-data/">XRP <span>Ledger</span></a><a href="#stablecoins">RLUSD</a><a href="#stablecoins">USDC <span>on XRPL</span></a><a href="/docs/receipts/">SHA-256 <span>receipts</span></a></div></nav>`;
}

function renderQuestions() {
  const questions = [
    ["Can a small team try this without an account?", 'Yes. Start with the public browser checks and free API endpoints. Paid endpoints require the credentials and access shown in their contract. <a href="/console/">Open the Console</a>.'],
    ["Does NOSHASHI sign or send payments?", "No. These tools read public ledger state. They do not sign, hold keys, submit transactions or execute trades. Never enter a seed or recovery phrase."],
    ["Which capabilities are available?", "The catalogue marks operational and planned APIs separately. A planned capability is not available for integration. Confirm delivered scope before agreeing a pilot or institutional contract."],
    ["What does the receipt establish?", 'A SHA-256 receipt checks the integrity of the recorded response. It is not a digital signature or independent verification of consensus, reserves or legal rights. <a href="/docs/receipts/">Read the receipt rules</a>.'],
    ["How do we evaluate an institutional workflow?", 'Bring one payment, issuer or liquidity review to discuss. Agree the sample, deliverables and acceptance criteria before work starts. <a href="/contact/?topic=institutions">Discuss a scoped evaluation</a>.'],
  ];
  return `<section class="ft-faq" id="api-questions" aria-labelledby="ft-faq-title"><div><p class="eyebrow">Questions &amp; answers</p><h2 id="ft-faq-title">Before you<br><em>begin.</em></h2><p>Scope, access and evidence. A few useful things to know.</p><a class="ft-text-link" href="/contact/">Ask a person ↗</a></div><div>${questions.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join("")}</div></section>`;
}

export async function buildMarketplace(write) {
  let examples = {};
  try { examples = JSON.parse(await readFile(new URL("../data/api-examples.json", import.meta.url), "utf8")).examples ?? {}; } catch { /* no recordings yet: the catalogue renders without them */ }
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
  const corridorSample = {
    schema: "noshashi.xrp-corridor.sample.v1",
    mode: "synthetic",
    scenario: "destination-bank-outage",
    currency: "PHP",
    targetMinor: "500000000",
    status: "SHORTFALL",
    singleRouteCapacityMinor: "300000000",
    uncoveredMinor: "200000000",
    routes: [
      { route: "alternate-provider", status: "BLOCKED", reason: "SHARED_FAILED_DEPENDENCY" },
      { route: "independent-fiat-backup", status: "SHORTFALL", capacityMinor: "300000000" },
    ],
  };
  await write("marketplace/xrp-corridor/sample.json", JSON.stringify(corridorSample, null, 2) + "\n");
  const body = `<div class="page-head">
  <p class="eyebrow">NOSHASHI · XRPL API products</p>
  <h1>Payment assurance, risk and <em>liquidity, as APIs.</em></h1>
  <p>Six API products, each built around a decision a payments, treasury or compliance team has to make. Operational APIs answer from validated XRPL Mainnet today and return a SHA-256 receipt; planned ones are marked as planned. Try any operational endpoint below without an account.</p>
  <nav class="mp-actions" aria-label="Marketplace sections">
    <a class="btn" href="#api-catalog">Browse the six APIs</a>
    <a class="btn ghost" href="#lab">Try an API live</a>
  </nav>
  <p class="ft-context-links"><a href="#for-teams">Who it is for</a><a href="#plans">Paid plans from $${Math.min(...plans.map(([, p]) => p.monthly_usd), ...coinPlans.map(([, p]) => p.monthly_usd)).toLocaleString("en-US")}/month</a><a href="/docs/api/">API reference</a><a href="/beta/">Beta evaluation</a></p>
</div>
<section class="mp-section" id="withdrawal-rehearsal-sandbox" aria-labelledby="wr-sandbox-title">
  <article class="panel">
    <p class="eyebrow">NOSHASHI Labs · Research preview</p>
    <h2 id="wr-sandbox-title">Withdrawal Rehearsal</h2>
    <p>Review approvals, custody, delivery, and accounting before and after a signing change. Run four fixed sample cases and download their evidence. Read the separate public NEAR evidence note. This is not part of the live XRPL APIs.</p>
    <p><a class="btn" href="/withdrawal-rehearsal/">Open research preview</a> <a class="btn ghost" href="/withdrawal-rehearsal/#api">Sample API</a></p>
  </article>
</section>
<section class="mp-section" id="xrp-corridor-readiness" aria-labelledby="corridor-title">
  <article class="panel">
    <p class="eyebrow">NOSHASHI Labs · Live ledger screen · Paid evaluation by quote</p>
    <h2 id="corridor-title">XRP Corridor Readiness</h2>
    <p>For bank payments and treasury teams evaluating an XRP bridge for cross-border fiat payouts. See whether an independent backup route can cover the required destination amount by the deadline if the primary route fails.</p>
    <p><strong>Fictional fallback scenario:</strong> A second provider shares the failed destination bank. The independent fallback covers ₱3M of a ₱5M obligation, leaving a ₱2M shortfall.</p>
    <p><code>GET /api/v1/xrp-corridor/readiness?targetRlusd=1000&amp;bandBps=100</code> checks currently visible XRP-to-RLUSD funded order-book depth at a validated ledger. It returns an evidence receipt and leaves fiat delivery, bank cutoffs and fallback independence <strong>unverified</strong>.</p>
    <p><code>GET /marketplace/xrp-corridor/sample.json</code> returns a free, fixed fictional example. The sample accepts no bank data and does not connect to providers, place payments, or approve production routes.</p>
    <p>Request a paid, scoped evaluation for one corridor and its fallback. Scope, acceptance criteria and price are agreed before purchase. The mainnet screen is free; bank-side evaluation is scoped separately.</p>
    <p><a class="btn" href="mailto:founder@noshashi.app?subject=XRP%20Corridor%20Readiness%20evaluation">Request a paid evaluation</a> <a class="btn ghost" href="/api/v1/xrp-corridor/readiness?targetRlusd=1000&amp;bandBps=100">Run live ledger check</a> <a class="btn ghost" href="/marketplace/xrp-corridor/sample.json">View fictional fallback sample</a></p>
  </article>
</section>
${renderCoverage()}
${renderAudience()}
${renderFamilies(examples)}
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
</section>
${renderQuestions()}`;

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
