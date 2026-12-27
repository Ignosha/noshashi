/*
 * The document shell for every server-rendered page.
 *
 * One nav and one footer, defined once. The landing page carries its
 * own copy inline for historical reasons; when the two disagree the
 * generator in scripts/build-site.mjs rewrites the landing page's copy
 * from the lists here, so there is still a single source of truth.
 *
 * Sign-in and the workspace are deliberately absent. They were removed
 * from the product surface, and a nav link is the place a removal like
 * that is most often forgotten.
 */

import { esc, attrUrl } from "./html.js";
import { MARK } from "./brand-mark.js";

/*
 * The canonical origin.
 *
 * This has to be the host that actually returns 200. The apex
 * `noshashi.app` 308-redirects to `www`, so every canonical tag,
 * sitemap entry and JSON-LD URL naming the apex was pointing a crawler
 * at a URL that immediately redirects — the page asserting one address
 * while the server insists on another. Google resolves it, but the two
 * signals disagree and the resolution is not ours to control.
 *
 * Set PUBLIC_SITE_URL to change it. To make the bare domain canonical
 * instead, flip the primary domain in the Vercel project *and* set this
 * — changing one without the other just reverses the mismatch.
 */
export const ORIGIN = (process.env.PUBLIC_SITE_URL || "https://www.noshashi.app").replace(/\/+$/, "");

// The flower. Generated from scripts/gen-brand.mjs so the site, the
// console and the app icon cannot drift apart.
export { MARK };

// Seven destinations, in the order a buyer works through them: try it
// (Console), see what can be integrated (APIs), what it costs, how to
// build with it, the workflow guides, the evidence behind it, and a person.
// Products, the free tools and the company page are one click away in
// the footer (FOOTER_GROUPS) and from the Console, so a visitor never
// has to scan a dozen links to find where to start. None of the seven is
// `optional`: every one stays in the bar down to the menu breakpoint,
// and the phone menu copies all of them.
export const NAV = [
  { href: "/console/", label: "Console", key: "console" },
  { href: "/marketplace/", label: "APIs", key: "marketplace" },
  { href: "/pricing/", label: "Pricing", i18n: "nav.pricing" },
  { href: "/developers/", label: "Developers", key: "developers" },
  { href: "/guides/", label: "Guides", key: "guides" },
  { href: "/research/", label: "Research", key: "research" },
  { href: "/contact/", label: "Support", key: "contact" },
];

// The two actions in the bar. The Console is the product; a demo is for
// teams that want a person to walk them through it first.
export const NAV_ACTIONS = {
  primary: { href: "/console/", label: "Open Console", i18n: "nav.console" },
  secondary: { href: "/contact/?topic=institutions", label: "Request a demo", i18n: "nav.demo" },
};

// The footer is the full map of the site, grouped by the same six
// destinations so a technical page is always findable without crowding
// the header.
export const FOOTER_GROUPS = [
  { title: "Products", links: [
    { href: "/products/", label: "All products" },
    { href: "/marketplace/", label: "API Marketplace" },
    { href: "/console/", label: "API Console" },
    { href: "/tutorials/", label: "Video tutorials" },
    { href: "/continuity/", label: "Continuity · deposit reconciliation" },
    { href: "/rippling/", label: "Rippling Exposure API" },
    { href: "/stablecoins/", label: "Stablecoin Desk API · RLUSD" },
    { href: "/presign-guard/", label: "Pre-Sign Guard" },
    { href: "/watch/", label: "Issuer Watch" },
    { href: "/verified/", label: "Verified Issuer" },
    { href: "/listing-review/", label: "Listing review" },
    { href: "/history/", label: "Issuer history" },
    { href: "/evidence-report/", label: "Ledger Evidence Report" },
  ] },
  { title: "Platform", links: [
    { href: "/platform/", label: "Platform overview" },
    { href: "/terminal/", label: "Cloud Terminal · public beta" },
    { href: "/app/", label: "Workspace" },
    { href: "/tutorial/", label: "Desktop app tutorial" },
    { href: "/institutional-demo/", label: "Interactive demo" },
    { href: "/#public", label: "Free tools" },
    { href: "/#download", label: "Download" },
    { href: "/pricing/", label: "Pricing" },
    { href: "/developers/", label: "Developers & API" },
    { href: "/docs/", label: "Documentation" },
  ] },
  { title: "Solutions", links: [
    { href: "/solutions/#exchanges", label: "Exchanges & payments" },
    { href: "/solutions/#trading", label: "Trading & liquidity" },
    { href: "/solutions/#issuers", label: "Issuers & treasury" },
    { href: "/solutions/#compliance", label: "Compliance & risk" },
    { href: "/enterprise/", label: "Enterprise" },
    { href: "/strategic-infrastructure/", label: "Strategic infrastructure" },
  ] },
  { title: "Free tools", links: [
    { href: "/tokens/", label: "XRPL token directory" },
    { href: "/xapp/", label: "Check an address" },
    { href: "/certificate/", label: "Authority certificate" },
    { href: "/badge/", label: "Issuer badge" },
    { href: "/alerts/", label: "Issuer alerts" },
    { href: "/delivered/", label: "Delivered-amount export" },
    { href: "/treasury/", label: "Treasury report" },
    { href: "/book-health/", label: "Book health" },
    { href: "/domain-proof/", label: "Domain proof" },
    { href: "/rippling/", label: "Rippling exposure check" },
  ] },
  { title: "Resources", links: [
    { href: "/academy/", label: "NOSHASHI Academy · start here" },
    { href: "/resources/", label: "All resources" },
    { href: "/research/", label: "Research findings" },
    { href: "/press/", label: "Press & media" },
    { href: "/misread/", label: "The ledger can be misread" },
    { href: "/learn/", label: "Full written course" },
    { href: "/guides/", label: "Workflow guides" },
    { href: "/guide/", label: "Plain-language guide" },
    { href: "/intelligence/", label: "Intelligence & briefs" },
    { href: "/news/", label: "External headlines" },
    { href: "/progress/", label: "Progress & releases" },
    { href: "/status/", label: "Status" },
  ] },
  { title: "Company", links: [
    { href: "/about/", label: "About" },
    { href: "/design-partners/", label: "Design partners" },
    { href: "/partners/", label: "Partner programs" },
    { href: "/contact/", label: "Contact" },
    { href: "/brief/", label: "Product brief" },
    { href: "/trust/", label: "Trust & security" },
    { href: "/legal/", label: "Legal & accessibility" },
    { href: "https://github.com/Ignosha/noshashi", label: "GitHub" },
  ] },
];

// Flat list, kept for anything that wants every footer destination.
export const FOOTER_LINKS = FOOTER_GROUPS.flatMap((g) => g.links);

/** The shared header. `current` marks the active page for a11y and style. */
export function renderHeader(current = "") {
  const links = NAV.map((item) => {
    const active = item.key && item.key === current;
    return `<a class="nav-link${item.optional ? " optional" : ""}${item.wide ? " wide" : ""}" href="${attrUrl(item.href)}"${
      active ? ' aria-current="page"' : ""
    }>${item.i18n ? `<span data-i18n="${item.i18n}">${esc(item.label)}</span>` : esc(item.label)}</a>`;
  }).join("\n      ");

  return `<header>
  <div class="shell nav">
    <a class="brand" href="/" style="color:var(--ink)">${MARK}<span>NOSHASHI</span></a>
    <nav class="nav-links" aria-label="Primary">
      ${links}
      <button class="theme-toggle" id="themeToggle" type="button" aria-label="Switch to light mode">
        <span aria-hidden="true">◐</span><span id="themeLabel" data-i18n="theme.light">LIGHT</span>
      </button>
      <a class="btn ghost" href="${attrUrl(NAV_ACTIONS.secondary.href)}"><span data-i18n="${NAV_ACTIONS.secondary.i18n}">${esc(NAV_ACTIONS.secondary.label)}</span></a>
      <a class="btn" href="${attrUrl(NAV_ACTIONS.primary.href)}"><span data-i18n="${NAV_ACTIONS.primary.i18n}">${esc(NAV_ACTIONS.primary.label)}</span></a>
    </nav>
  </div>
</header>`;
}

export function renderFooter() {
  const groups = FOOTER_GROUPS.map(
    (g) => `<div class="foot-group"><p class="foot-h">${esc(g.title)}</p>${g.links
      .map((l) => `<a href="${attrUrl(l.href)}"${l.href.startsWith("http") ? ' rel="noopener"' : ""}>${esc(l.label)}</a>`)
      .join("")}</div>`
  ).join("\n      ");
  return `<footer>
  <div class="shell foot">
    <nav class="foot-map" aria-label="Site map">
      ${groups}
    </nav>
    <p class="mono foot-legal">© ${new Date().getUTCFullYear()} NOSHASHI Labs · Read-only XRPL intelligence · No custody, no keys, no signing · Independent: not affiliated with Ripple or the XRPL Foundation. "XRP" names the asset only.</p>
  </div>
</footer>`;
}

/**
 * Theme script, inlined in <head> before any paint.
 *
 * It has to run before the body renders or a visitor who chose light
 * mode gets a dark flash on every navigation. Small enough to inline,
 * and inlining is the only placement that avoids the flash.
 */
export const THEME_BOOT = `<script>
(function(){try{var t=localStorage.getItem("noshashi-theme");
document.documentElement.setAttribute("data-theme",t==="light"?"light":"dark");}catch(e){document.documentElement.setAttribute("data-theme","dark");}})();
</script>`;

export const THEME_TOGGLE = `<script>
(function(){
  var button=document.getElementById("themeToggle"),label=document.getElementById("themeLabel");
  if(!button)return;
  function sync(){var light=document.documentElement.getAttribute("data-theme")==="light";
    if(label)label.textContent=(window.__NOSHASHI_I18N||{})[light?"theme.dark":"theme.light"]||(light?"DARK":"LIGHT");
    button.setAttribute("aria-label",(window.__NOSHASHI_I18N||{})[light?"theme.ariaDark":"theme.ariaLight"]||(light?"Switch to dark mode":"Switch to light mode"));}
  sync();
  button.addEventListener("click",function(){
    var next=document.documentElement.getAttribute("data-theme")==="light"?"dark":"light";
    document.documentElement.setAttribute("data-theme",next);
    try{localStorage.setItem("noshashi-theme",next);}catch(e){}
    sync();});
})();
</script>`;

/**
 * Structured data.
 *
 * The reason the pages carry it at all: a crawler can read a headline
 * out of rendered HTML, but Organization and BreadcrumbList are what
 * let it connect these pages to one entity rather than treating each
 * as an orphan. Only facts already visible on the page go in here —
 * structured data that says more than the page does is cloaking.
 */
export function jsonLd(objects) {
  const graph = objects.filter(Boolean);
  if (!graph.length) return "";
  // </script> cannot appear inside a script element at any nesting.
  const json = JSON.stringify(graph.length === 1 ? graph[0] : { "@context": "https://schema.org", "@graph": graph })
    .replace(/</g, "\\u003c");
  return `<script type="application/ld+json">${json}</script>`;
}

export const ORGANIZATION = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "NOSHASHI Labs",
  url: `${ORIGIN}/`,
  logo: `${ORIGIN}/assets/ledger-mark-512.png`,
  description:
    "Compliance and market-intelligence tooling for the XRP Ledger. Reads validated ledger state and returns a GO, HOLD or NO-GO verdict with the evidence attached.",
  sameAs: ["https://github.com/Ignosha/noshashi"],
  contactPoint: [
    { "@type": "ContactPoint", contactType: "customer support", email: "support@noshashi.app" },
    { "@type": "ContactPoint", contactType: "sales", email: "institutions@noshashi.app" },
  ],
};

export function breadcrumb(name, path) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` },
      { "@type": "ListItem", position: 2, name, item: `${ORIGIN}${path}` },
    ],
  };
}

/**
 * Render a complete document.
 *
 * Everything a crawler needs is in the markup this returns: the copy,
 * the headings, the links and the structured data. No part of the page
 * waits on JavaScript to have content — script on these pages only
 * refreshes what is already there.
 */
/** The nav item a path sits under, for pages that do not name one. */
export function currentFor(path = "") {
  const item = NAV.find((i) => i.key && i.href !== "/" && path.startsWith(i.href));
  return item ? item.key : "";
}

export function renderPage({
  title,
  description,
  path,
  current = "",
  head = "",
  body,
  scripts = "",
  structured = [],
}) {
  const canonical = `${ORIGIN}${path}`;
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="NOSHASHI">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/ledger-mark-180.png">
<link rel="preload" as="font" type="font/woff2" href="/fonts/space-grotesk-500-latin.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/fonts/ibm-plex-mono-400-latin.woff2" crossorigin>
<link rel="stylesheet" href="/assets/fonts.css">
<link rel="stylesheet" href="/assets/core.css">
<link rel="stylesheet" href="/assets/modules.css">
<link rel="stylesheet" href="/assets/accent.css">
<script src="/assets/accent.js"></script>
${THEME_BOOT}
${jsonLd([ORGANIZATION, ...structured])}
${head}
<link rel="stylesheet" href="/assets/fintech-ledger.css">
</head>
<body data-fintech-refinement data-fintech-page="${esc(current || currentFor(path))}"${["/marketplace/", "/developers/", "/docs/", "/contact/", "/beta/"].includes(path) ? " data-fintech-landing" : ""}>
${renderHeader(current || currentFor(path))}
<main class="shell">
${body}
</main>
${renderFooter()}
<script src="/assets/i18n.js" defer></script>
<script src="/assets/nav.js" defer></script>
<script src="/assets/subscribe.js?v=20261101-first-use" defer></script>
<script src="/assets/chart.js" defer></script>
<script src="/assets/support.js" defer></script>
<script src="/assets/garden-field.js" defer></script>
${THEME_TOGGLE}
${scripts}
</body>
</html>`;
}
