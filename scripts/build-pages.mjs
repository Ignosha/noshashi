/*
 * The top-level destinations: /platform/, /solutions/, /resources/,
 * /about/ and /design-partners/.
 *
 * Each page answers one question in a headline and a sentence, then
 * points at the place the detail already lives. Nothing here describes
 * a capability the code does not have: plan names come from
 * src/lib/billing/catalog.ts, and anything the catalog marks "coming
 * soon" is labelled as in development rather than sold.
 */
import { renderPage, breadcrumb } from "../api/_lib/shell.js";

const PLAN = { free: "Free", pro: "Pro", inst: "Institutional", ent: "Enterprise" };

function head(eyebrow, title, intro) {
  return `<div class="page-head"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${intro}</p></div>`;
}

function band(title, text, actions) {
  return `<section><div class="band"><div><h2>${title}</h2><p>${text}</p></div><div class="cta">${actions}</div></div></section>`;
}

const DEMO = `<a class="btn" href="/contact/?topic=institutions">Request a demo</a>`;
const TOOLS = `<a class="btn ghost" href="/#public">Explore free tools</a>`;

/* ── /platform/ ───────────────────────────────────────────────────── */
const CAPABILITIES = [
  ["ISSUER CONTROLS", "Who can freeze, claw back or gate an asset", "Reads the issuer's freeze, clawback and authorization settings and whether each right has been given up.", [PLAN.free, PLAN.pro], "/certificate/", "Check an issuer"],
  ["PAYMENT VERIFICATION", "What a payment actually delivered", "Separates the amount requested from the amount delivered, so partial payments are never credited at face value.", [PLAN.free], "/delivered/", "Verify a payment"],
  ["FUNDED LIQUIDITY", "Depth funded at the snapshot", "Compares quoted offers with funded depth at the selected ledger. A snapshot is not a guarantee of execution.", [PLAN.free, PLAN.pro], "/book-health/", "Measure a book"],
  ["EXPOSURE", "What you hold, and who controls it", "Lists every trust line on an account and whether each issuer can still freeze it.", [PLAN.free], "/#public", "Read an account"],
  ["DECISIONS", "GO, HOLD or NO-GO against your policy", "Applies a written, versioned policy to the facts and shows the result and reason for every rule.", [PLAN.pro], "/docs/policies/", "How policies work"],
  ["EVIDENCE", "A receipt for every decision", "A SHA-256 receipt over a fixed form of the decision, plus the ledger it was read at. SHA-256 audit exports on Institutional; a digest is not a digital signature.", [PLAN.pro, PLAN.inst], "/docs/receipts/", "How receipts work"],
  ["SCREENING", "Deposits and withdrawals", "Flags counterfeit tokens, phishing dust, lookalike addresses and OFAC-listed senders up to three hops back.", [PLAN.ent], "/enterprise/", "Enterprise screening"],
  ["ISSUANCE SURVEILLANCE", "Who holds your tokens", "Walks an issuer's trust lines to show who holds the supply and how concentrated it is.", [PLAN.inst], "/pricing/", "See the plan"],
];

function capabilityCards() {
  return CAPABILITIES.map(([num, title, text, plans, href, go]) => `<div class="panel">
  <p class="num">${num}</p><h3>${title}</h3><p>${text}</p>
  <p class="where">${plans.map((p) => `<span class="chip ok">${p}</span>`).join("")}</p>
  <a class="go" href="${href}">${go} &rarr;</a>
</div>`).join("\n");
}

async function buildPlatform(write) {
  const body = `${head("PLATFORM", "One place to read, check and prove what is on the XRP Ledger.",
    "NOSHASHI turns public ledger data into answers you can act on and evidence you can keep.")}

<section>
  <div class="sec-head"><p class="eyebrow">Capabilities</p><h2>What it does today</h2>
    <p>Each card names the plan that includes it. Free capabilities run on this website with no account. Paid workstation and API capabilities remain beta; Institutional and higher require an agreed contract.</p></div>
  <p class="mono"><a href="/terminal/">Open the read-only Cloud Terminal beta →</a></p>
  <div class="grid g2">${capabilityCards()}</div>
</section>

<section>
  <div class="sec-head"><p class="eyebrow">How it works</p><h2>From ledger data to verifiable evidence.</h2></div>
  <ol class="steps4">
    <li><p class="num">01 · VERIFY</p><h3>Read the ledger</h3><p>Inspect the relevant XRPL data from validated ledgers.</p></li>
    <li><p class="num">02 · INVESTIGATE</p><h3>Run the checks</h3><p>Issuer controls, delivered amounts, fillable depth and account settings.</p></li>
    <li><p class="num">03 · DECIDE</p><h3>Apply your policy</h3><p>Review GO / HOLD / NO-GO findings and the rule scope. A policy result is not legal clearance.</p></li>
    <li><p class="num">04 · PROVE</p><h3>Keep the proof</h3><p>A SHA-256 receipt and exportable evidence for review. It detects changes to the recorded body; it does not identify its author or independently verify ledger proofs.</p></li>
  </ol>
</section>

<section>
  <div class="sec-head"><p class="eyebrow">Where it runs</p><h2>Three ways to use it</h2></div>
  <div class="grid g3">
    <a class="panel card-link" href="/#public"><p class="num">WEB TOOLS</p><h3>Free, in your browser</h3><p>Address, payment, order-book, exposure, NFT and node checks on live data.</p><span class="go">Try them &rarr;</span></a>
    <a class="panel card-link" href="/#download"><p class="num">DESKTOP APP</p><h3>macOS, Windows, Linux</h3><p>The full workstation. Free to download, read-only, and it never holds keys.</p><span class="go">Download &rarr;</span></a>
    <a class="panel card-link" href="/developers/"><p class="num">COMPLIANCE API</p><h3>From your own systems</h3><p>The same readings and rule evaluation, called over HTTPS. Included from Pro.</p><span class="go">Developer portal &rarr;</span></a>
  </div>
</section>

<section>
  <div class="sec-head"><p class="eyebrow">In development</p><h2>Not sold until it ships</h2>
    <p>These are listed in the plans as coming soon and are not part of any current offer.</p></div>
  <div class="grid g2">
    <div class="panel"><span class="chip soon">In development</span><h3>Single sign-on</h3><p>For Institutional teams.</p></div>
    <div class="panel"><span class="chip soon">In development</span><h3>Dedicated environment</h3><p>For Enterprise deployments.</p></div>
  </div>
  <p class="micro">Everything in progress is tracked publicly on the <a href="/progress/">progress page</a>.</p>
</section>

${band("Read-only by design.", "No custody. No private-key storage. No transaction signing. See exactly how in the trust centre.",
    `<a class="btn ghost" href="/trust/">Trust &amp; security</a>${DEMO}`)}`;

  await write("platform/index.html", renderPage({
    title: "Platform · NOSHASHI",
    description: "XRPL asset intelligence: issuer controls, payment verification, funded-depth snapshots and traceable evidence, from validated ledger data.",
    path: "/platform/",
    current: "platform",
    body,
    structured: [breadcrumb("Platform", "/platform/")],
  }));
}

/* ── /solutions/ ──────────────────────────────────────────────────── */
const SOLUTIONS = [
  {
    id: "exchanges", num: "EXCHANGES & PAYMENT OPERATORS",
    title: "Credit what arrived. Reject what is fake.",
    problem: "A payment can succeed and deliver a fraction of its stated amount, and deposits can carry counterfeit tokens or phishing dust.",
    uses: [
      ["Delivered-amount checks", PLAN.free, "/delivered/"],
      ["Deposit and withdrawal screening", PLAN.ent, "/enterprise/"],
      ["Webhooks into your systems", PLAN.inst, "/developers/"],
    ],
    start: ["/delivered/", "Verify a payment"],
  },
  {
    id: "trading", num: "TRADING & LIQUIDITY TEAMS",
    title: "Size positions on depth that can fill.",
    problem: "Offers stay listed after their owners spend the funds, so books look deeper than they are.",
    uses: [
      ["Fundable versus advertised depth", PLAN.free, "/book-health/"],
      ["Redemption stress testing", PLAN.pro, "/pricing/"],
      ["Counterparty concentration and drift alerts", PLAN.pro, "/pricing/"],
    ],
    start: ["/book-health/", "Measure a book"],
  },
  {
    id: "issuers", num: "TOKEN ISSUERS & TREASURY",
    title: "Prove your controls. Know your holders.",
    problem: "Holders, exchanges and auditors want to see which powers an issuer keeps, and who holds the supply.",
    uses: [
      ["Authority certificate and issuer badge", PLAN.free, "/certificate/"],
      ["Treasury report", PLAN.free, "/treasury/"],
      ["Issuance surveillance and proof of reserves", PLAN.inst, "/pricing/"],
    ],
    start: ["/certificate/", "Check your issuer"],
  },
  {
    id: "compliance", num: "COMPLIANCE & RISK",
    title: "Decisions you can defend.",
    problem: "A decision without its evidence is hard to defend to an auditor or regulator months later.",
    uses: [
      ["Versioned policy: GO, HOLD or NO-GO", PLAN.pro, "/docs/policies/"],
      ["Receipt vault", PLAN.pro, "/docs/receipts/"],
      ["Append-only audit log, hashed exports, regulator seats", PLAN.inst, "/enterprise/"],
    ],
    start: ["/contact/?topic=institutions", "Discuss your workflow"],
  },
];

async function buildSolutions(write) {
  const cards = SOLUTIONS.map((s) => `<section id="${s.id}">
  <div class="panel">
    <p class="num">${s.num}</p>
    <h2 style="font-size:clamp(20px,2.2vw,26px);margin:8px 0 8px">${s.title}</h2>
    <p>${s.problem}</p>
    <ul class="ticks">${s.uses.map(([u, plan, href]) => `<li><a href="${href}">${u}</a> <span class="chip ok">${plan}</span></li>`).join("")}</ul>
    <p class="cta" style="margin-top:18px"><a class="btn ghost" href="${s.start[0]}">${s.start[1]}</a></p>
  </div>
</section>`).join("\n");

  const body = `${head("SOLUTIONS", "Built for people who need to know.",
    "Four teams that move or hold value on the XRP Ledger, and what NOSHASHI does for each.")}

<section>
  <div class="grid g4">
    ${SOLUTIONS.map((s) => `<a class="panel card-link" href="#${s.id}"><p class="num">${s.num}</p><h3>${s.title}</h3><span class="go">See how &rarr;</span></a>`).join("\n    ")}
  </div>
</section>

${cards}

<section id="developers">
  <div class="panel">
    <p class="num">DEVELOPERS & XRPL BUSINESSES</p>
    <h2 style="font-size:clamp(20px,2.2vw,26px);margin:8px 0 8px">Build on the same readings.</h2>
    <p>Call the Compliance API from your own product. Included from Pro.</p>
    <p class="cta" style="margin-top:18px"><a class="btn ghost" href="/developers/">Developer portal</a></p>
  </div>
</section>

${band("Not sure where you fit?", "Tell us the workflow. We will show what exists today and what does not.",
    `${TOOLS}<a class="btn" href="/design-partners/">Become a design partner</a>`)}`;

  await write("solutions/index.html", renderPage({
    title: "Solutions · NOSHASHI",
    description: "NOSHASHI for XRPL exchanges and payment operators, trading desks, token issuers and treasury teams, and compliance and risk teams.",
    path: "/solutions/",
    current: "solutions",
    body,
    structured: [breadcrumb("Solutions", "/solutions/")],
  }));
}

/* ── /resources/ ──────────────────────────────────────────────────── */
const RESOURCES = [
  ["Learn", [
    ["/academy/", "Start here: NOSHASHI Academy", "What NOSHASHI does, which tool to use and how the ledger works, in short free lessons."],
    ["/guide/", "Plain-language guide", "One page that explains the basics with no jargon."],
    ["/tutorials/", "Video tutorials", "See each tool work on the live ledger."],
    ["/guides/", "Workflow guides", "Step by step for real work tasks."],
    ["/tutorial/", "Desktop app tutorial", "Every screen in the app, and how to use it, in ten minutes."],
    ["/learn/", "The full written course", "Everything in depth, with a word list and a PDF."],
    ["/misread/", "The ledger can be misread", "Real mainnet cases where a basic reading is wrong."],
  ]],
  ["Research", [
    ["/research/", "Research findings", "What we measured, how, and the ledger it came from."],
    ["/book-health/", "Book health", "Advertised against fundable depth, measured live."],
    ["/treasury/", "Treasury report", "What a treasury could really exit."],
  ]],
  ["Build", [
    ["/docs/", "Documentation", "Architecture, data, analysis engines, policies and receipts."],
    ["/developers/", "Developers & API", "The Compliance API and its endpoints."],
    ["/docs/release-notes/", "Release notes", "What changed in each build."],
  ]],
  ["Company & trust", [
    ["/trust/", "Trust & security", "What NOSHASHI can and cannot do, and how to verify it."],
    ["/status/", "Status", "Live service status and the mission log."],
    ["/progress/", "Progress", "What shipped and what is being built."],
    ["/news/", "Newsroom", "XRP and XRPL news in one place."],
    ["/brief/", "Product brief", "NOSHASHI on one page, for sharing."],
    ["/legal/", "Legal & accessibility", "Terms, privacy and accessibility."],
  ]],
];

async function buildResources(write) {
  const groups = RESOURCES.map(([title, items]) => `<section>
  <div class="sec-head"><p class="eyebrow">${title}</p></div>
  <div class="grid g3">
    ${items.map(([href, name, text]) => `<a class="panel card-link" href="${href}"><h3>${name}</h3><p>${text}</p><span class="go">Open &rarr;</span></a>`).join("\n    ")}
  </div>
</section>`).join("\n");

  const body = `${head("RESOURCES", "The detail, when you want it.",
    "Methodology, research, documentation and release history, in one place.")}
${groups}
${band("Prefer to see it working?", "The free tools run on live ledger data in your browser.", `${TOOLS}${DEMO}`)}`;

  await write("resources/index.html", renderPage({
    title: "Resources · NOSHASHI",
    description: "NOSHASHI research, methodology, documentation, release notes, trust and status, in one place.",
    path: "/resources/",
    current: "resources",
    body,
    structured: [breadcrumb("Resources", "/resources/")],
  }));
}

/* ── /about/ ──────────────────────────────────────────────────────── */
async function buildAbout(write) {
  const body = `${head("ABOUT", "Evidence over assumptions.",
    "NOSHASHI Labs builds read-only intelligence for the XRP Ledger, so the people moving value on it can see what is really there.")}

<section>
  <div class="grid g3">
    <div class="panel"><p class="num">WHAT WE BELIEVE</p><h3>Show the evidence</h3><p>An answer is only as good as what it was read from, so every answer names its ledger and its rule.</p></div>
    <div class="panel"><p class="num">HOW WE BUILD</p><h3>Read-only, always</h3><p>NOSHASHI never holds keys, signs transactions or moves funds.</p></div>
    <div class="panel"><p class="num">IN THE OPEN</p><h3>Public source code</h3><p>The code is public on GitHub, and progress and status are published on this site.</p></div>
  </div>
</section>

<section>
  <div class="sec-head"><p class="eyebrow">Where we are</p><h2>Early, and honest about it.</h2>
    <p>Builds are in beta and not code-signed yet. We are looking for a small number of design partners to test NOSHASHI against real workflows.</p></div>
  <p class="cta"><a class="btn ghost" href="/progress/">See progress</a><a class="btn ghost" href="https://github.com/Ignosha/noshashi" rel="noopener">GitHub</a></p>
</section>

${band("Talk to the founder.", "A straight answer from the person who built it.",
    `<a class="btn ghost" href="/design-partners/">Design partners</a><a class="btn" href="/contact/">Contact</a>`)}`;

  await write("about/index.html", renderPage({
    title: "About · NOSHASHI",
    description: "NOSHASHI Labs builds read-only XRPL asset intelligence: evidence from the ledger, no custody, public source code.",
    path: "/about/",
    current: "about",
    body,
    structured: [breadcrumb("About", "/about/")],
  }));
}

/* ── /design-partners/ ────────────────────────────────────────────── */
async function buildDesignPartners(write) {
  const body = `<div class="desk">${head("Enterprise pilot", "Evaluate one XRPL workflow.",
    "Work with the NOSHASHI team to agree what you want to test, what evidence you need, and how you will measure success.")}

<section>
  <div class="grid g2">
    <div class="panel">
      <p class="num">WHAT YOU GET</p>
      <ul class="ticks">
        <li>Working sessions with the founder on your actual workflow.</li>
        <li>An honest view of what NOSHASHI does today, and what it does not.</li>
        <li>A written evaluation summary: inputs, ledger references, findings, gaps and next steps.</li>
      </ul>
    </div>
    <div class="panel">
      <p class="num">WHAT WE ASK</p>
      <ul class="ticks">
        <li>A real operational problem to test against.</li>
        <li>Agreed criteria for what success looks like.</li>
        <li>Structured feedback during the evaluation.</li>
      </ul>
    </div>
  </div>
</section>

<section>
  <div class="sec-head"><p class="eyebrow">How a pilot works</p><h2>Five steps, no surprises.</h2></div>
  <ol class="steps4 steps5">
    <li><p class="num">01</p><p>You name an operational problem.</p></li>
    <li><p class="num">02</p><p>We show the existing capability that addresses it.</p></li>
    <li><p class="num">03</p><p>We agree the inputs, deliverables, baseline and success measures in writing.</p></li>
    <li><p class="num">04</p><p>You compare the same cases against your current workflow.</p></li>
    <li><p class="num">05</p><p>We review discrepancies and decide whether to propose a paid pilot or contract.</p></li>
  </ol>
</section>

<section>
  <div class="sec-head"><p class="eyebrow">A scoped evaluation</p><h2>Define the question before the pilot.</h2>
    <p>Choose one workflow: issuer onboarding, payment-credit review or funded-depth assessment. Agree a sample of public ledger cases, a review period, named reviewers and the output you need before work starts.</p></div>
  <div class="grid g2">
    <div class="panel"><h3>Deliverables to agree</h3><p>A case list, ledger and rule references, exportable evidence, a discrepancy log and a written review of limitations. Integration work, access, support and any fee are scoped separately.</p></div>
    <div class="panel"><h3>Success measures to agree</h3><p>Compare review time per case, the share of required evidence fields completed and discrepancies identified against your baseline. These are proposed measures, not achieved customer outcomes or promised savings.</p></div>
  </div>
</section>

<section id="pilot-documents" aria-labelledby="pilot-documents-title">
  <div class="sec-head">
    <p class="eyebrow">Procurement review</p>
    <h2 id="pilot-documents-title">Review the pilot before signing.</h2>
    <p>The proposed $25,000 XRPL deposit pilot covers one workflow, up to 100 historical cases, and 30–45 days from kickoff. Review the scope and draft terms before requesting a pilot.</p>
  </div>
  <div class="grid g2">
    <div class="panel">
      <h3>Buyer brief</h3>
      <p>See the inputs, deliverables, and how we would measure time to triage and whether a reviewer can reproduce the findings.</p>
      <a class="btn ghost" href="/design-partners/xrpl-pilot-brief.md" download>Download the buyer brief (.md)</a>
    </div>
    <div class="panel">
      <h3>Draft pilot agreement</h3>
      <p>Review proposed responsibilities, data handling, reporting, and closeout terms. Final terms depend on the agreed scope and vendor review.</p>
      <a class="btn ghost" href="/design-partners/draft-pilot-agreement.md" download>Download the draft agreement (.md)</a>
    </div>
  </div>
  <p class="micro"><a href="/trust/">Trust &amp; security</a> · <a href="/docs/security/">Security documentation</a> · The <a href="/marketplace/pilot/">$1,250 historical payment review</a> is a separate offer.</p>
</section>

<section id="withdrawal-assurance" aria-labelledby="withdrawal-title">
  <div class="sec-head">
    <h2 id="withdrawal-title">Withdrawal Assurance pilot</h2>
    <p>Evaluate one XRPL withdrawal workflow alongside your existing controls. Agree on a test set, replay approved and exception cases, and measure review time and evidence completeness. The proposed full pilot is \$25,000, subject to scope and written agreement.</p>
    <p><a href="/continuity-rehearsal/">Open the recorded payment and verify its sample receipt</a> · <a href="/trust/#audit-readiness">Review audit readiness</a></p>
    <p><a href="/stellar/#withdrawal-assurance">Try the Stellar USDC withdrawal preview</a></p>
  </div>
  <div class="panel">
    <h3>Estimate the value of reviewer time saved</h3>
    <p id="pilot-roi-note">Replace these illustrative annual inputs with your own. Count audit preparation separately from transaction review. Labor capacity is measured at loaded labor cost. The estimate excludes avoided fines, implementation costs and incident losses. Enter the full cost you want to compare over the same period.</p>
    <form id="pilot-roi-form" class="form-grid" aria-describedby="pilot-roi-note">
      <label for="roi-reviews">Reviews per year</label>
      <input id="roi-reviews" name="reviews" type="number" min="0" step="1" value="12000" required>
      <label for="roi-minutes">Minutes saved per review</label>
      <input id="roi-minutes" name="minutesSaved" type="number" min="0" step="any" value="4" required>
      <label for="roi-hourly">Loaded reviewer cost per hour (USD)</label>
      <input id="roi-hourly" name="hourlyCost" type="number" min="0" step="any" value="65" required>
      <label for="roi-audit">Additional audit preparation hours saved per year</label>
      <input id="roi-audit" name="auditHours" type="number" min="0" step="any" value="30" required>
      <label for="roi-fee">Fee for the comparison period (USD)</label>
      <input id="roi-fee" name="fee" type="number" min="0" step="any" value="40000" required>
      <output for="roi-reviews roi-minutes roi-hourly roi-audit roi-fee" aria-live="polite"></output>
    </form>
    <noscript><p>Enable JavaScript to calculate the estimate in this browser.</p></noscript>
  </div>
  <p><a class="btn" href="#apply">Request a pilot</a></p>
</section>

<section id="apply">
  <div class="sec-head"><p class="eyebrow">Request a review or pilot</p><h2>Tell us what you want checked.</h2>
    <p><strong>Deposit review:</strong> free for the first five small teams, for one deposit problem each. After that, $1,250 one time for up to 20 past public XRPL payments (<a href="/marketplace/pilot/">read the terms</a>).</p>
    <p>Tell us what you want to test. Use public or redacted examples, not customer records or secrets. Want to see it first? <a href="/institutional-demo/">Try the interactive demo</a>.</p></div>
  <form class="form-grid" id="partner-form" novalidate style="max-width:760px">
    <div class="form-row split">
      <div class="form-field"><label for="p-name">Name</label><input id="p-name" name="name" type="text" autocomplete="name" maxlength="120" required></div>
      <div class="form-field"><label for="p-email">Work email</label><input id="p-email" name="email" type="email" autocomplete="email" maxlength="200" required></div>
    </div>
    <div class="form-row split">
      <div class="form-field"><label for="p-org">Organization</label><input id="p-org" name="org" type="text" autocomplete="organization" maxlength="160" required></div>
      <div class="form-field"><label for="p-role">Role</label><input id="p-role" name="role" type="text" autocomplete="organization-title" maxlength="80" required></div>
    </div>
    <div class="form-row">
      <div class="form-field"><label for="p-problem">What would you like to evaluate?</label><textarea id="p-problem" name="problem" maxlength="3000" placeholder="For example: deposit reconciliation; check a small batch of public cases and compare minutes per review. For a private deployment, tell us what needs to stay in your environment." required></textarea></div>
    </div>
    <div class="form-trap" aria-hidden="true"><label for="p_company">Leave this field empty</label><input id="p_company" name="company_website" type="text" tabindex="-1" autocomplete="off"></div>
    <div class="form-actions">
      <button class="btn" type="submit" id="p-send">Request a pilot</button>
      <p class="form-status" id="p-status" role="status" aria-live="polite"></p>
    </div>
  </form>
  <p class="micro">Prefer email? <a href="mailto:institutions@noshashi.app">institutions@noshashi.app</a>. A request does not commit you to a purchase. Any pilot scope and terms are agreed in writing first.</p>
</section></div>`;

  await write("design-partners/index.html", renderPage({
    title: "Enterprise pilot & design partners · NOSHASHI",
    description: "Evaluate NOSHASHI against a real XRPL workflow with the team that builds it, and help set what gets built next.",
    path: "/design-partners/",
    current: "",
    body,
    scripts: `<script src="/assets/partner.js" defer></script>
<script type="module" src="/assets/pilot-roi.mjs"></script>`,
    structured: [breadcrumb("Design partners", "/design-partners/")],
  }));
}


/* ── /institutional-demo/ ─────────────────────────────────────────── */
/*
 * The self-serve evaluation: a guided, live walk through the three
 * workflows the product already supports, a test checklist, structured
 * feedback and an issue form. Every figure is read when the visitor
 * presses a button (site/assets/demo.js); nothing on the page is sample
 * data. Scenarios the code cannot run yet are listed, not demoed.
 */
function stepList(items) {
  return `<div class="dprog"><span class="dcount">Step 1 of ${items.length}</span><span class="dbar"><i></i></span></div>
  <ol class="dsteps">${items.map(([t, why], i) => `<li class="dstep${i === 0 ? " active" : ""}"><span class="dnum" aria-hidden="true">${i + 1}</span><p class="dh">${t.replace(/^\d+ · /, "")} <span class="dwhy">${why}</span></p><div class="dout" aria-live="polite"></div></li>`).join("")}</ol>`;
}

/*
 * The guided demo, test checklist, feedback and issue forms. Shared by
 * /institutional-demo/ and the workspace's /app/demo/; demo.js drives both.
 */
export function demoSections() {
  return `<section id="demo">
  <div class="sec-head"><p class="eyebrow">Interactive demo</p><h2>Three workflows, live on mainnet.</h2>
    <p>Pick a scenario, use the example or your own input, and follow the five steps. Every figure is read from the XRP Ledger when you press the button.</p></div>
  <div class="dtabs" role="tablist" aria-label="Demo scenarios">
    <button type="button" role="tab" class="dtab on" aria-selected="true" data-scenario-tab="issuer">A · Issuer risk</button>
    <button type="button" role="tab" class="dtab" aria-selected="false" data-scenario-tab="payment">B · Payment verification</button>
    <button type="button" role="tab" class="dtab" aria-selected="false" data-scenario-tab="liquidity">C · Liquidity</button>
  </div>

  <div class="dpanel panel" data-scenario="issuer">
    <p class="dgoal"><b>You are testing:</b> which issuer controls could affect a token you hold or accept.</p>
    <form class="checkbar" autocomplete="off">
      <label class="sr-only" for="dIssuer">Issuer address</label>
      <input id="dIssuer" type="text" spellcheck="false" placeholder="Issuer address (starts with r)">
      <button class="btn" type="submit">Read the issuer</button>
    </form>
    <p class="checknote">Examples: <button type="button" class="sample" data-example="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B">Bitstamp (USD)</button> · <button type="button" class="sample" data-example="rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq">GateHub (EUR)</button> · <button type="button" class="sample" data-example="rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De">Ripple (RLUSD)</button></p>
    ${stepList([
      ["1 · Select an issuer", "A public XRPL issuer address."],
      ["2 · Inspect its settings", "Freeze, clawback, authorization, transfer fee and keys, at the validated ledger."],
      ["3 · What the controls mean", "Each setting in plain language."],
      ["4 · The ledger evidence", "The ledger index and fields the answer came from."],
      ["5 · Check the source", "Open the same data somewhere we do not control."],
    ])}
  </div>

  <div class="dpanel panel" data-scenario="payment" hidden>
    <p class="dgoal"><b>You are testing:</b> what a payment actually delivered, rather than what it asked for.</p>
    <form class="checkbar" autocomplete="off">
      <label class="sr-only" for="dHash">Transaction hash</label>
      <input id="dHash" type="text" spellcheck="false" placeholder="Transaction hash (64 hex characters)">
      <button class="btn" type="submit">Verify the payment</button>
    </form>
    <p class="checknote">No hash to hand? <button type="button" class="sample" data-find>Find a real payment from the last few ledgers</button></p>
    ${stepList([
      ["1 · Load a transaction", "Any public payment hash."],
      ["2 · Retrieve it", "The validated transaction and its result."],
      ["3 · Requested against delivered", "The Amount field beside delivered_amount."],
      ["4 · What it means", "The result, and its limits."],
      ["5 · Verify independently", "The same transaction on a public explorer."],
    ])}
  </div>

  <div class="dpanel panel" data-scenario="liquidity" hidden>
    <p class="dgoal"><b>You are testing:</b> how much of an order book could actually trade, not just what it advertises.</p>
    <form class="checkbar" autocomplete="off">
      <label class="sr-only" for="dPair">Trading pair</label>
      <select id="dPair">
        <option value="USD|rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B">USD · Bitstamp</option>
        <option value="USD|rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq">USD · GateHub</option>
        <option value="EUR|rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq">EUR · GateHub</option>
        <option value="524C555344000000000000000000000000000000|rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De">RLUSD · Ripple</option>
      </select>
      <button class="btn" type="submit">Measure the book</button>
    </form>
    ${stepList([
      ["1 · Select a pair", "XRP against an issued currency."],
      ["2 · Retrieve the book", "Both sides at one validated ledger, and how fresh it is."],
      ["3 · Advertised depth", "What the book quotes within the band."],
      ["4 · Executable liquidity", "What the offers' owners can actually fund, and the spread."],
      ["5 · Limits of the calculation", "Band, AMM pools, depth cap and slippage."],
    ])}
  </div>

  <p class="micro">Not in the demo yet: tester accounts and order-size slippage curves. Neither is offered yet; shipped work appears on the <a href="/progress/">progress page</a>.</p>
</section>

<section id="tasks">
  <div class="sec-head"><p class="eyebrow">Test scenarios</p><h2>Five tasks for an evaluation.</h2>
    <p>Do them in any order. Progress is saved in this browser only.</p></div>
  <div class="panel dtaskcard">
    <div class="dprog" style="margin-top:0"><span class="dcount" id="taskMeter">0 of 5 complete</span><span class="dbar"><i id="taskBar" style="width:0"></i></span></div>
    <ul class="dtasks">
      <li><label><input type="checkbox" data-task="scenario-issuer"> Run scenario A on an issuer your team holds or lists.</label></li>
      <li><label><input type="checkbox" data-task="scenario-payment"> Run scenario B on a payment your team received.</label></li>
      <li><label><input type="checkbox" data-task="scenario-liquidity"> Run scenario C on a pair you trade or price.</label></li>
      <li><label><input type="checkbox" data-task="compare"> Compare one result with the tool you use today.</label></li>
      <li><label><input type="checkbox" data-task="feedback"> Send the feedback below.</label></li>
    </ul>
    <button type="button" class="sample" id="taskReset" style="margin-top:14px">Reset progress</button>
  </div>
</section>

<section id="feedback">
  <div class="dsplit">
    <div class="sec-head"><p class="eyebrow">Feedback</p><h2>Tell us what you found.</h2>
      <p>Five questions. Answer the ones that apply; the founder reads every reply.</p>
      <p class="dnote">Never send private keys, seed phrases or credentials. This demo never needs them.</p></div>
    <div class="panel dformcard">
  <form class="form-grid compact" id="feedbackForm" novalidate>
    <div class="form-row split">
      <div class="form-field"><label for="fbScenario">Scenario</label><select id="fbScenario" name="scenario"><option>Issuer risk</option><option>Payment verification</option><option>Liquidity</option><option>General</option></select></div>
      <div class="form-field"><label for="fbEmail">Work email</label><input id="fbEmail" name="email" type="email" autocomplete="email" maxlength="200" required></div>
    </div>
    <div class="form-row split">
      <div class="form-field"><label for="fbName">Name <span style="text-transform:none;letter-spacing:0">(optional)</span></label><input id="fbName" name="name" type="text" autocomplete="name" maxlength="120"></div>
      <div class="form-field"><label for="fbOrg">Organization <span style="text-transform:none;letter-spacing:0">(optional)</span></label><input id="fbOrg" name="org" type="text" autocomplete="organization" maxlength="160"></div>
    </div>
    <div class="form-row"><div class="form-field"><label for="fbExpected">What did you expect the tool to do?</label><textarea id="fbExpected" name="expected" maxlength="800"></textarea></div></div>
    <div class="form-row"><div class="form-field"><label for="fbConfusing">What was confusing or missing?</label><textarea id="fbConfusing" name="confusing" maxlength="800"></textarea></div></div>
    <div class="form-row"><div class="form-field"><label for="fbToday">How do you solve this problem today?</label><textarea id="fbToday" name="today" maxlength="800"></textarea></div></div>
    <div class="form-row"><div class="form-field"><label for="fbValue">Would solving it save time, reduce risk or improve a decision?</label><textarea id="fbValue" name="value" maxlength="800"></textarea></div></div>
    <div class="form-row"><div class="form-field"><label for="fbPay">What would NOSHASHI need to deliver for your organization to pay for it?</label><textarea id="fbPay" name="pay" maxlength="800"></textarea></div></div>
    <div class="form-trap" aria-hidden="true"><label for="fb_company">Leave this field empty</label><input id="fb_company" name="company_website" type="text" tabindex="-1" autocomplete="off"></div>
    <div class="form-actions"><button class="btn" type="submit">Send feedback</button><p class="form-status" id="feedbackStatus" role="status" aria-live="polite"></p></div>
  </form>
    </div>
  </div>
</section>

<section id="issue">
  <details class="ddrawer">
    <summary>Got a wrong or confusing result? Report it</summary>
    <div class="panel dformcard" style="margin-top:14px">
  <form class="form-grid compact" id="issueForm" novalidate>
    <div class="form-row split">
      <div class="form-field"><label for="isScenario">Scenario</label><select id="isScenario" name="scenario"><option>Issuer risk</option><option>Payment verification</option><option>Liquidity</option><option>Other</option></select></div>
      <div class="form-field"><label for="isEmail">Email</label><input id="isEmail" name="email" type="email" autocomplete="email" maxlength="200" required></div>
    </div>
    <div class="form-row"><div class="form-field"><label for="isInput">Address, hash or pair you used</label><input id="isInput" name="input" type="text" spellcheck="false" maxlength="200"></div></div>
    <div class="form-row"><div class="form-field"><label for="isWhat">What happened</label><textarea id="isWhat" name="what" maxlength="1500" required></textarea></div></div>
    <div class="form-row"><div class="form-field"><label for="isExpected">What you expected</label><textarea id="isExpected" name="expected" maxlength="800"></textarea></div></div>
    <div class="form-trap" aria-hidden="true"><label for="is_company">Leave this field empty</label><input id="is_company" name="company_website" type="text" tabindex="-1" autocomplete="off"></div>
    <div class="form-actions"><button class="btn" type="submit">Report the issue</button><p class="form-status" id="issueStatus" role="status" aria-live="polite"></p></div>
  </form>
    </div>
  </details>
</section>

`;
}

async function buildInstitutionalDemo(write) {
  const body = `<div class="page-head"><p class="eyebrow">NOSHASHI INSTITUTIONAL ACCESS</p>
  <h1>Understand the ledger. Evaluate the evidence.</h1>
  <p>Explore NOSHASHI's XRPL intelligence tools, test real workflows, and help shape the next generation of asset analysis and transaction verification.</p>
  <p class="cta" style="margin-top:22px"><a class="btn" href="#demo">Launch interactive demo</a><a class="btn ghost" href="/design-partners/#apply">Apply for early access</a></p>
  <p class="micro">Evaluate available tools using public ledger data, without connecting a wallet or exposing private keys.</p>
</div>

<section>
  <div class="grid g3">
    <div class="panel"><p class="num">01 · EXPLORE</p><h3>Explore</h3><p>Experience the available NOSHASHI tools through guided demonstrations.</p></div>
    <div class="panel"><p class="num">02 · EVALUATE</p><h3>Evaluate</h3><p>Complete practical tasks based on real XRPL workflows.</p></div>
    <div class="panel"><p class="num">03 · INFLUENCE</p><h3>Influence</h3><p>Share feedback directly with the NOSHASHI team and help prioritize future improvements.</p></div>
  </div>
</section>

${demoSections()}
${band("Want a 20-minute walkthrough?", "One real problem, the evidence NOSHASHI produces, and your chance to challenge it.",
    `<a class="btn ghost" href="/contact/?topic=institutions">Request a meeting</a><a class="btn" href="/design-partners/#apply">Apply for early access</a>`)}`;

  await write("institutional-demo/index.html", renderPage({
    title: "Institutional demo · NOSHASHI",
    description: "Evaluate NOSHASHI on live XRPL data: issuer risk, payment verification and liquidity, in a guided five-step demo. No wallet, no keys.",
    path: "/institutional-demo/",
    current: "demo",
    body,
    scripts: `<script src="/assets/demo.js" defer></script>`,
    structured: [breadcrumb("Institutional demo", "/institutional-demo/")],
  }));
}

export async function buildRedesignPages(write) {
  await buildInstitutionalDemo(write);
  await buildPlatform(write);
  await buildSolutions(write);
  await buildResources(write);
  await buildAbout(write);
  await buildDesignPartners(write);
}

export const REDESIGN_PAGES = [
  ["/institutional-demo/", "weekly", "0.9"],
  ["/platform/", "monthly", "0.9"],
  ["/solutions/", "monthly", "0.9"],
  ["/resources/", "monthly", "0.7"],
  ["/about/", "monthly", "0.6"],
  ["/design-partners/", "monthly", "0.8"],
];
