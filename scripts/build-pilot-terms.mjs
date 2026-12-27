/**
 * /legal/pilot-terms/ — built only when PILOT_TERMS.approved is true.
 *
 * Preview for counsel without publishing anything:
 *   node scripts/build-pilot-terms.mjs --preview /path/to/preview.html
 */
import { writeFile } from "node:fs/promises";
import { renderPage, breadcrumb } from "../api/_lib/shell.js";
import { PILOT_TERMS, digest } from "../api/_lib/pilot-terms.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function pilotTermsPage(terms = PILOT_TERMS) {
  const sections = terms.sections.map(([h, b]) => `<h2 style="margin-top:28px">${esc(h)}</h2><p>${esc(b)}</p>`).join("");
  const body = `<div class="page-head">
  <p class="eyebrow">Legal · version ${esc(terms.version)}</p>
  <h1>${esc(terms.title)}</h1>
  <p>These terms apply when you order the reconciliation pilot. If anything here is unclear, write to <a href="mailto:founder@noshashi.app">founder@noshashi.app</a> before you accept.</p>
</div>
<section class="er-note" style="max-width:76ch;font-size:14px;color:var(--ink)">
  ${sections}
  <h2 style="margin-top:28px">Fingerprint</h2>
  <p>SHA-256 of the text of these terms (title, version line, then each heading and its paragraph, separated by blank lines): <code>${digest(terms)}</code>. The pilot order records this fingerprint with your acceptance.</p>
</section>`;
  return renderPage({
    title: terms.title,
    description: "The terms that apply to the NOSHASHI XRPL payment reconciliation pilot: scope, what NOSHASHI does not do, ownership, liability and law.",
    path: terms.path,
    body,
    structured: [breadcrumb(terms.title, terms.path)],
  });
}

export async function buildPilotTerms(write, terms = PILOT_TERMS) {
  if (!terms.approved) return false;
  await write("legal/pilot-terms/index.html", pilotTermsPage(terms));
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [flag, out] = process.argv.slice(2);
  if (flag !== "--preview" || !out) { console.error("Usage: node scripts/build-pilot-terms.mjs --preview <file.html>"); process.exit(2); }
  await writeFile(out, pilotTermsPage());
  console.error(`wrote ${out} (preview only; approved=${PILOT_TERMS.approved})`);
}
