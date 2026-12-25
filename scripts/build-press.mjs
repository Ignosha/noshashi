import { breadcrumb, ORIGIN, renderPage } from "../api/_lib/shell.js";
import { esc } from "../api/_lib/html.js";

export const PRESS_PAGES = [["/press/", "monthly", "0.7"]];
const checked = "2026-12-25";

// Entries here are curated external citations, not a scraped news feed.
// Add a primary publication only after checking author, original date and
// the direct evidence citation. Do not count a syndication as another story.
export const PRESS_REFERENCES = Object.freeze([
  Object.freeze({
    date: "2026-11-17",
    title: "XRP volume surges 99% to $62M, yet small sellers lose out",
    author: "Liam 'Akiba' Wright", publisher: "CryptoSlate",
    url: "https://cryptoslate.com/xrp-volume-surges-99-to-62m-yet-small-sellers-lose-out/",
    description: "Uses NOSHASHI book and pool evidence from November 9 and 16. CryptoSlate modeled XRP-to-RLUSD execution at different trade sizes; these were not completed trades.",
    evidence: [
      { label: "November 9 closing snapshot (JSON)", href: "/api/book-health?at=2026-11-09" },
      { label: "November 16 raw inputs (JSON)", href: "/api/treasury?format=raw&ledger=108367932&wallets=rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" },
    ],
  }),
  Object.freeze({
    date: "2026-11-06",
    title: "XRP sellers face massive slip as USD order book depth fakes size",
    author: "Liam 'Akiba' Wright", publisher: "CryptoSlate",
    url: "https://cryptoslate.com/xrp-sellers-face-massive-slip-as-usd-order-book-depth-fakes-size/",
    description: "References NOSHASHI’s dated order-book sample comparing displayed offer sizes with funded amounts for Bitstamp USD and RLUSD.",
    evidence: [
      { label: "November 4 closing snapshot (JSON)", href: "/api/book-health?at=2026-11-04" },
      { label: "Measurement method and scope", href: "/book-health/" },
    ],
  }),
]);

export const PRESS_SUMMARY = "NOSHASHI LABS develops read-only payment assurance and financial security tools. Public XRPL evidence helps operators inspect issuer controls, funded liquidity and delivered payment amounts. Evaluation tools compare intended payments with settlement and internal records; the institution retains execution and custody.";

const mediaKit = () => [
  "# NOSHASHI LABS / Press kit",
  "Updated " + checked,
  "",
  "## About",
  PRESS_SUMMARY,
  "",
  "Website: " + ORIGIN + "/",
  "Press and media: " + ORIGIN + "/press/",
  "Contact: " + ORIGIN + "/contact/?topic=other (subject: Press inquiry)",
  "Institutional evaluations: " + ORIGIN + "/contact/?topic=institutions",
  "",
  "## Independent coverage",
  ...PRESS_REFERENCES.flatMap(r => ["- " + r.publisher + " / " + r.author + " / " + r.date, "  " + r.title, "  " + r.url, "  " + r.description]),
  "",
  "## Attribution and limitations",
  "Editorial citations do not establish endorsement, partnership or customer status. NOSHASHI does not hold or move funds. A ledger receipt does not establish internal account credit. Capped liquidity samples and static models are not complete market depth, completed trades or cash-out guarantees.",
  "Measurement methodology: " + ORIGIN + "/book-health/",
  "Other findings and limitations: " + ORIGIN + "/research/",
  "Find current capability status: " + ORIGIN + "/status/",
  "Logomark (512px PNG): " + ORIGIN + "/assets/ledger-mark-512.png",
  "",
].join("\n");

function citation(r) {
  return `<article class="ph-card">
    <p class="eyebrow">ORIGINAL EXTERNAL REPORTING / <time datetime="${esc(r.date)}">${esc(r.date)}</time></p>
    <h3><a href="${esc(r.url)}" rel="noopener noreferrer">${esc(r.title)} <span aria-hidden="true">↗</span></a></h3>
    <p class="ph-source">${esc(r.publisher)} · ${esc(r.author)}</p>
    <p>${esc(r.description)}</p>
    <ul class="ph-links">${r.evidence.map(e => `<li><a href="${esc(e.href)}">${esc(e.label)}</a></li>`).join("")}</ul>
  </article>`;
}

export function renderPressPage() {
  const body = `<section class="ph-hero" aria-labelledby="ph-title">
    <p class="eyebrow">NOSHASHI LABS / PRESS &amp; MEDIA</p>
    <h1 id="ph-title">A public record.<br><em>Evidence in context.</em></h1>
    <p>${esc(PRESS_SUMMARY)}</p>
    <div class="ph-actions"><a class="btn" href="/press/media-kit.md" download="NOSHASHI-media-kit.md">Download media kit</a><a class="btn ghost" href="/contact/?topic=other">Press inquiry</a></div>
    <p class="ph-note">For press inquiries, use the subject “Press inquiry”. Please do not send client data or credentials.</p>
  </section>
  <nav class="ph-index" aria-label="Press sections"><a href="#coverage">Independent coverage</a><a href="#methodology">Methodology</a><a href="#assets">Media assets</a><a href="#institutions">Institutional review</a></nav>
  <section id="coverage" class="ph-section" aria-labelledby="ph-coverage">
    <p class="eyebrow">01 / EXTERNAL CITATIONS</p><h2 id="ph-coverage">Referenced in reporting.</h2>
    <p>Two original articles, publisher pages checked <time datetime="${checked}">${checked}</time>. These are independent editorial citations, not endorsements, partnerships or customers. Syndicated copies are not counted as separate coverage.</p>
    <div class="ph-grid">${PRESS_REFERENCES.map(citation).join("")}</div>
    <p class="ph-note">The published articles retain their original reporting dates; the JSON links above are dated queries, not archived copies of those articles or proof of every reported calculation. See ledger identifiers and sample disclosures in the responses.</p>
  </section>
  <section id="methodology" class="ph-section" aria-labelledby="ph-method">
    <p class="eyebrow">02 / RESEARCH METHOD</p><h2 id="ph-method">Read the evidence before the headline.</h2>
    <div class="ph-grid"><article class="ph-card"><h3>Funded versus quoted</h3><p>Historical book-health readings name the validated ledger and report the requested offer limit and price-band assumptions. The samples separate funded offer sizes from advertised sizes; AMM reserves are shown separately.</p><a href="/book-health/">Inspect the methodology and live reader ↗</a></article>
    <article class="ph-card"><h3>Scope and correction</h3><p>A sample does not prove full backing, bank-dollar redemption, completed execution or independently reconciled internal credit. New research requires source checking and exact-content owner approval before publication. Material corrections or retractions retain a public notice.</p><a href="/intelligence/">Visit the editorial desk ↗</a><br><a href="/research/">Read NOSHASHI findings ↗</a></article></div>
    <p class="ph-note">If a citation or calculation appears wrong, <a href="/contact/?topic=other">send a correction request</a> with the article, ledger identifier, and the discrepancy. No personal or customer information is needed.</p>
  </section>
  <section id="assets" class="ph-section" aria-labelledby="ph-assets">
    <p class="eyebrow">03 / MEDIA MATERIALS</p><h2 id="ph-assets">Use the verified record.</h2>
    <div class="ph-grid"><article class="ph-card"><h3>Company description and citations</h3><p>The text media kit contains the company description, direct article links, scope disclosures and contact routes.</p><a href="/press/media-kit.md" download="NOSHASHI-media-kit.md">Download text kit (Markdown)</a></article>
    <article class="ph-card"><h3>NOSHASHI mark</h3><p>Use the company’s existing mark; no publisher logos or third-party imagery are included.</p><img class="ph-mark" src="/assets/ledger-mark-180.png" width="90" height="90" alt="NOSHASHI circular ledger emblem"><br><a href="/assets/ledger-mark-512.png" download="NOSHASHI-mark.png">Download 512px PNG</a></article></div>
  </section>
  <section id="institutions" class="ph-section" aria-labelledby="ph-institutions">
    <p class="eyebrow">04 / INSTITUTIONAL INQUIRY</p><h2 id="ph-institutions">Bring one difficult payment question.</h2>
    <p>Explore the read-only workflows and discuss an explicitly scoped evaluation. Live signing, custody and customer-side integration are not proven by press coverage. Please use synthetic or authorized redacted records only.</p>
    <div class="ph-actions"><a class="btn" href="/contact/?topic=institutions">Discuss an institutional pilot</a><a class="btn ghost" href="/guides/">Explore workflow guides</a></div>
    <p class="ph-note">If you found us through this page, you may mention the press desk in your message. This page adds no visitor-level tracking.</p>
  </section>`;
  return renderPage({
    title: "Press & Media · NOSHASHI LABS",
    description: "Verified external reporting citations, research methodology, company media kit and institutional evaluation contacts.",
    path: "/press/", current: "press",
    head: '<link rel="stylesheet" href="/assets/press.css">',
    body, structured: [breadcrumb("Press & Media", "/press/")],
  });
}

export async function buildPress(write) {
  await write("press/index.html", renderPressPage());
  await write("press/media-kit.md", mediaKit());
}
