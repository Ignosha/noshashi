const repo = "https://github.com/Ignosha/noshashi";
const merged = (number) => [`Change #${number} on GitHub`, `${repo}/pull/${number}`];
const published = (tag) => [`Release ${tag} on GitHub`, `${repo}/releases/tag/${tag}`];

export const MILESTONES = [
  {
    id: "withdrawal-feedback",
    date: "2026-12-08",
    type: "Beta feedback",
    title: "A clearer HOLD in Withdrawal Rehearsal",
    summary: "The sample now puts the missing accounting record directly under HOLD and shows the amount as 1 NEAR. On a repeat test, a community tester understood the reason without opening the checklist.",
    action: ["Try Withdrawal Rehearsal", "/withdrawal-rehearsal/"],
    evidence: merged(263),
  },
  {
    id: "deposit-triage",
    date: "2026-12-08",
    type: "Public beta",
    title: "A workspace for deposit exceptions",
    summary: "Review a deposit discrepancy and work through who should investigate next. The workspace can replay evidence locally without writing to the ledger.",
    action: ["Open Deposit Exception Triage", "/settlement-desk/triage/"],
    evidence: merged(253),
  },
  {
    id: "rlusd-reconciliation",
    date: "2026-12-08",
    type: "Interactive example",
    title: "An RLUSD case showing a ledger and books mismatch",
    summary: "In this fictional case, 100 RLUSD was approved and delivered, but 200 RLUSD was recorded. Try deciding what to do with the discrepancy and inspect the evidence.",
    action: ["Run the fictional RLUSD case", "/continuity/rlusd-case/"],
    evidence: merged(251),
  },
  {
    id: "xrp-corridor",
    date: "2026-12-08",
    type: "Live ledger data",
    title: "XRP corridor readiness on the marketplace",
    summary: "Inspect read-only XRP/RLUSD order-book evidence from the validated XRP Ledger. This can inform a liquidity review; it does not establish whether a bank or fiat payout can complete.",
    action: ["Explore XRP Corridor Readiness", "/marketplace/#xrp-corridor-readiness"],
    evidence: merged(265),
  },
  {
    id: "academy-paths",
    date: "2026-12-08",
    type: "Education",
    title: "Clearer Academy learning paths",
    summary: "The Academy now makes it easier to choose a learning path and find the right starting point for a walkthrough.",
    action: ["Open NOSHASHI Academy", "/academy/"],
    evidence: merged(231),
  },
  {
    id: "stellar-review",
    date: "2026-12-06",
    type: "Public beta",
    title: "Read-only Stellar USDC withdrawal review",
    summary: "Review a Stellar USDC withdrawal while keeping on-chain confirmation separate from the payout status reported by an external provider.",
    action: ["Explore Stellar withdrawal review", "/stellar/#withdrawal-assurance"],
    evidence: merged(262),
  },
  {
    id: "operator-release",
    date: "2026-12-06",
    type: "Published release",
    title: "NOSHASHI Operator 0.2.24 for Mac",
    summary: "Published a universal macOS build with install instructions and downloadable checksums in the release record.",
    action: ["View Operator downloads", `${repo}/releases/tag/operator-v0.2.24#assets`],
    evidence: published("operator-v0.2.24"),
  },
  {
    id: "academy-graphite",
    date: "2026-11-04",
    type: "Published release",
    title: "Academy adopted the Ledger Desk design",
    summary: "Academy 0.2.1 introduced the graphite palette and clearer course navigation while preserving existing lessons and saved progress.",
    action: ["Open NOSHASHI Academy", "/academy/"],
    evidence: published("academy-v0.2.1"),
  },
  {
    id: "ledger-desk",
    date: "2026-11-01",
    type: "Published release",
    title: "The Ledger Desk redesign shipped",
    summary: "Version 1.0.26 refreshed the desktop review workspace and added accessible command search, a direct settlement check, and a clearer display of quoted and funded liquidity.",
    action: ["View desktop downloads", "/#download"],
    evidence: published("v1.0.26"),
  },
  {
    id: "invoice-check",
    date: "2026-10-27",
    type: "Published release",
    title: "Invoice checks began comparing the actual amount delivered",
    summary: "Version 1.0.23 added a read-only XRPL invoice review for the recipient, optional destination tag, asset, and delivered amount.",
    action: ["View desktop downloads", "/#download"],
    evidence: published("v1.0.23"),
  },
];

const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => escapes[char]);
const formatDate = new Intl.DateTimeFormat("en-US", {
  year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
});
const link = ([label, href]) => `<a href="${esc(href)}">${esc(label)}</a>`;

export function renderMilestones() {
  const rows = MILESTONES.map(({ id, date, type, title, summary, action, evidence }) => `
    <li class="milestone-row" id="${esc(id)}">
      <div class="milestone-meta">
        <time datetime="${esc(date)}">${formatDate.format(new Date(`${date}T00:00:00Z`))}</time>
        <span>${esc(type)}</span>
      </div>
      <div class="milestone-entry">
        <h3>${esc(title)}</h3>
        <p>${esc(summary)}</p>
        <div class="milestone-links">${link(action)}${link(evidence)}</div>
      </div>
    </li>`).join("");

  return `<section class="milestone-record" id="milestones" aria-labelledby="milestone-title">
  <div class="section-head">
    <p class="eyebrow">Release record</p>
    <h2 id="milestone-title">Project milestones</h2>
    <p>Selected published releases and public beta improvements, newest first. Every entry links to what you can try and the change that shipped it.</p>
  </div>
  <ol class="milestone-list">${rows}</ol>
  <nav class="milestone-links milestone-archive" aria-label="Release history">
    <a href="${repo}/releases">All published releases</a>
    <a href="${repo}/blob/main/CHANGELOG.md">Version-by-version changelog</a>
  </nav>
  <div class="panel milestone-feedback" id="developer-feedback">
    <div>
      <p class="eyebrow">Developer feedback</p>
      <h3>Try one workflow</h3>
      <p>Pick an example and tell us where the evidence stopped being clear. Share what you expected and what you found. Use synthetic data or public transaction IDs only.</p>
    </div>
    <a class="btn ghost" href="${repo}/issues/255">Open the GitHub feedback thread</a>
  </div>
</section>`;
}
