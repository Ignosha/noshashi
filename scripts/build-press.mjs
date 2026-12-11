import { renderPage, breadcrumb } from "../api/_lib/shell.js";
export const PRESS_PAGES = [["/press/", "monthly", "0.8"]];
export const COVERAGE = [
 { title: "XRP volume surges 99% to $62M, yet small sellers lose out", url: "https://cryptoslate.com/xrp-volume-surges-99-to-62m-yet-small-sellers-lose-out/", topic: "XRP/RLUSD liquidity and modeled execution costs" },
 { title: "XRP sellers face massive slip as USD order book depth fakes size", url: "https://cryptoslate.com/xrp-sellers-face-massive-slip-as-usd-order-book-depth-fakes-size/", topic: "Quoted versus funded order-book liquidity" }
];
export async function buildPress(write) {
 const cards = COVERAGE.map(c => `<article class="press-card"><p class="eyebrow">CryptoSlate · External reporting · November 2026</p><h2><a href="${c.url}" rel="noopener">${c.title}</a></h2><p>${c.topic}</p></article>`).join("");
 await write("press/index.html", renderPage({
 title: "Press & Media | NOSHASHI Labs", description: "External reporting referencing NOSHASHI research, research resources and institutional inquiries.", path: "/press/", current: "press", structured: [breadcrumb("Press & Media", "/press/")],
 head: '<link rel="stylesheet" href="/assets/press.css">',
 body: `<section class="press-hero"><p class="eyebrow">NOSHASHI / PRESS &amp; MEDIA</p><h1>Intelligence worth reporting.</h1><p>Independent digital-asset research grounded in ledger evidence.</p><p><a class="btn" href="/research/">Explore research</a> <a class="btn ghost" href="/press/media-kit.txt" download>Download media kit</a></p></section><section aria-labelledby="coverage-heading"><h2 id="coverage-heading">Referenced in reporting</h2><div class="press-grid">${cards}</div><p>Editorial citations are not endorsements, customer relationships or partnerships. Historical samples and modeled execution estimates do not represent completed trades or the entire market.</p></section><section class="press-card"><h2>Work with NOSHASHI</h2><p>For research inquiries, methodology questions, data licensing discussions or institutional evaluations, contact our team.</p><p><a class="btn" href="/contact/">Contact NOSHASHI</a> <a class="btn ghost" href="/enterprise/">Institutional access</a></p></section>`
 }));
 await write("press/media-kit.txt", "NOSHASHI Labs — Media information\nWebsite: https://www.noshashi.app/\nResearch: https://www.noshashi.app/research/\nContact: https://www.noshashi.app/contact/\nNOSHASHI develops digital-asset risk and ledger intelligence tools.\nExternal research citations (not endorsements):\n"+COVERAGE.map(c=>c.title+" — "+c.url).join("\n")+"\n");
 await write("assets/press.css", ".press-hero{padding:clamp(2rem,7vw,6rem) 0 2rem;max-width:850px}.press-hero h1{font-size:clamp(2.2rem,6vw,4.5rem);line-height:1.08}.press-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1rem}.press-card{border:1px solid var(--line,#6b7280);border-radius:12px;padding:clamp(1rem,3vw,2rem);margin-block:1rem;overflow-wrap:anywhere}.press-card h2{font-size:1.4rem}.press-card a:focus-visible,.press-hero a:focus-visible{outline:2px solid currentColor;outline-offset:4px}");
}
