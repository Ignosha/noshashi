/*
 * /academy/ and /academy/certificate/: NOSHASHI Academy on the website.
 *
 * The Academy is a separate app (academy/). Its course content is
 * src/lib/academy/course.json, read here too, so the page lists exactly the
 * lessons the app teaches. The app itself runs in the browser at
 * /academy/app/ (built by `npm run site:academy`) and as a desktop app.
 *
 * /academy/certificate/ re-checks a certificate of completion: the link
 * carries what the certificate states, and the page recomputes its SHA-256
 * code in the browser. Nothing is sent or stored.
 */
import { readFileSync } from "node:fs";
import { renderPage, breadcrumb } from "../api/_lib/shell.js";
import { esc } from "../api/_lib/html.js";

const COURSE = JSON.parse(readFileSync(new URL("../src/lib/academy/course.json", import.meta.url), "utf8"));
const VERSION = JSON.parse(readFileSync(new URL("../academy/src-tauri/tauri.conf.json", import.meta.url), "utf8")).version;
const TESTNET = JSON.parse(readFileSync(new URL("../src/lib/academy/testnet-cases.json", import.meta.url), "utf8"));
const LABS = (readFileSync(new URL("../src/lib/learn/labs.ts", import.meta.url), "utf8").match(/^    id: "/gm) ?? []).length + 1;

/**
 * Set once a release tagged academy-v<version> is published (Actions ›
 * Academy › Run workflow with publish). Until then the page offers the
 * browser version and says the installers are coming, rather than linking
 * to a release that does not exist.
 */
const RELEASE_CATALOG = JSON.parse(readFileSync(new URL("../academy/release-catalog.json", import.meta.url), "utf8"));
const DESKTOP_RELEASED = !!RELEASE_CATALOG.academy;
const RELEASE_URL = RELEASE_CATALOG.academy?.url ?? "https://github.com/Ignosha/noshashi/releases";
const ARROW = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 3h10v10M3 13 13 3" stroke="currentColor" stroke-width="1.2"/></svg>';

export async function buildAcademy(write) {
  const lessonsIn = (id) => COURSE.lessons.filter((l) => l.level === id);
  const minutesIn = (id) => lessonsIn(id).reduce((n, l) => n + l.minutes, 0);
  const minutes = COURSE.lessons.reduce((n, l) => n + l.minutes, 0);
  const levels = COURSE.levels
    .map((level) => {
      const lessons = COURSE.lessons.filter((l) => l.level === level.id);
      return `<details class="ac-level"${level.n === 1 ? " open" : ""}>
  <summary><h3><span class="ac-index">${String(level.n).padStart(2, "0")}</span>${esc(level.title)}</h3><span class="ac-meta">${lessons.length} lessons · ${lessons.reduce((n, l) => n + l.minutes, 0)} min</span></summary>
  <p>${esc(level.blurb)}</p>
  <ol>${lessons
    .map((l) => `<li><a href="/academy/app/?lesson=${l.id}">${esc(l.title)}</a><span class="ac-meta">${l.minutes} min${l.video ? " · video" : ""}${l.labs.length ? " · lab" : ""}</span></li>`)
    .join("")}</ol>
</details>`;
    })
    .join("\n");

  const download = DESKTOP_RELEASED
    ? `<a href="${RELEASE_URL}" rel="noopener">Review published Academy downloads</a> for Mac, Windows and Linux.`
    : `<span class="ac-soon">Desktop installers for Mac, Windows and Linux come with the first Academy release.</span>`;

  const start = `/academy/app/?lesson=${COURSE.lessons[0].id}`;
  const row = ([when, question, href, tool, note]) =>
    `<tr><td>${when}</td><th scope="row">${question}</th><td><a href="${href}">${tool}</a></td><td>${note}</td></tr>`;

  const body = `<div class="ac-wrap">
<section class="ac-hero">
  <div class="ac-hero-copy">
    <p class="eyebrow">THE LEARNING DESK / FREE, SELF-PACED</p>
    <p class="ac-brand-name">Noshashi <em>Academy</em></p>
    <h1>Understand NOSHASHI.<br><em>Then the ledger behind it.</em></h1>
    <p class="ac-lead">Learn what NOSHASHI does, which tool to use, and how to check that a payment really arrived. No experience needed.</p>
    <p class="cta"><a class="btn" href="${start}">Start the 5-minute lesson ${ARROW}</a><a href="/academy/app/">Continue where you left off</a></p>
    <p class="ac-fine">No account. No wallet keys. Your progress stays on your device.</p>
  </div>
  <aside class="ac-fieldnotes" aria-label="What NOSHASHI does">
    <p class="eyebrow">NOSHASHI IN THREE LINES</p>
    <ol>
      <li><span>01</span><div><h2>It compares three records.</h2><p>What was approved, what arrived, and what your books say.</p></div></li>
      <li><span>02</span><div><h2>It shows where they differ.</h2><p>When it can't tell, it says so. It never guesses.</p></div></li>
      <li><span>03</span><div><h2>It keeps the evidence.</h2><p>Anyone can check the same reading later. It never holds or sends money.</p></div></li>
    </ol>
  </aside>
</section>

<section class="ac-course" aria-labelledby="training-paths">
  <p class="eyebrow">WHERE TO START</p>
  <h2 id="training-paths">Pick the one that sounds like you.</h2>
  <div class="ac-grid">
    <div><p class="eyebrow">NEW HERE</p><h3>“What is NOSHASHI?”</h3><p>${lessonsIn("L0").length} short lessons, about ${minutesIn("L0")} minutes. What it does, which tool to use, and one real payment checked from start to finish.</p><a href="${start}">Meet NOSHASHI</a></div>
    <div><p class="eyebrow">NEW TO THE XRP LEDGER</p><h3>“How does the ledger work?”</h3><p>Accounts, tokens and payments in plain words. Then who controls a token, and how to spot a payment that came up short.</p><a href="/academy/app/?lesson=a1">Start with ledger basics</a></div>
    <div><p class="eyebrow">READY TO PRACTICE</p><h3>“Let me try a case.”</h3><p>Decide whether an invoice was really paid, using a recorded training case. No wallet, and nothing can go wrong.</p><a href="/academy/app/?case=invoice">Try one payment lab</a></div>
  </div>
</section>

<section class="ac-course" aria-labelledby="which-tool">
  <p class="eyebrow">THE NOSHASHI MAP</p>
  <h2 id="which-tool">Which tool answers my question?</h2>
  <div class="ac-map" tabindex="0" role="region" aria-labelledby="which-tool"><table>
    <thead><tr><th scope="col">When</th><th scope="col">Your question</th><th scope="col">Tool</th><th scope="col">Cost</th></tr></thead>
    <tbody>
    ${[
      ["Before it moves", "Can someone freeze this token?", "/certificate/", "Authority certificate", "Free"],
      ["Before it moves", "How much of it could I really sell?", "/book-health/", "Book health", "Free"],
      ["Before it moves", "Is this safe to sign?", "/presign-guard/", "Pre-Sign Guard", "Open source, you host it"],
      ["After it settles", "How much really arrived?", "/delivered/", "Delivered-amount export", "Free"],
      ["After it settles", "Was the deposit credited once?", "/continuity/", "Continuity", "Free"],
      ["After it settles", "Could a retry pay twice?", "/replay-check/", "Replay Check", "Demo, made-up cases"],
      ["To prove it", "Who was allowed in this trade?", "/domain-proof/", "Domain proof", "Free"],
      ["To prove it", "Can I give an auditor a report?", "/evidence-report/", "Ledger Evidence Report", "Paid"],
      ["To keep watch", "Has the issuer changed its rules?", "/watch/", "Issuer Watch", "Paid"],
    ].map(row).join("\n    ")}
    </tbody>
  </table></div>
  <p class="ac-fine">Prefer to ask in plain words? Connect an AI assistant or your own systems from the <a href="/developers/">developer page</a>. See everything on <a href="/products/">Products</a> and current prices on <a href="/pricing/">Pricing</a>.</p>
</section>

<section class="ac-course" aria-labelledby="whole-course">
  <p class="eyebrow">THE WHOLE COURSE / ${COURSE.lessons.length} SHORT LESSONS / ABOUT ${minutes} MINUTES / FREE</p>
  <h2 id="whole-course">One small step at a time.</h2>
  <p>Open any lesson below, or <a href="/academy/app/?map=1">see your progress on the course map</a>.</p>
  ${levels}
  <section class="ac-level">
    <h3>Final check and certificate</h3>
    <p>${COURSE.exam.questions} questions, ${COURSE.exam.passPercent}% to pass, as many tries as you need. Pass every lesson and the final check for a certificate of completion, with a code anyone can <a href="/academy/certificate/">check here</a>. <a href="/academy/app/?practice=1">Take a practice test</a> or <a href="/academy/app/?review=due">review what you missed</a> any time.</p>
  </section>
</section>

<section class="ac-reading" aria-labelledby="ac-reading-title">
  <div><p class="eyebrow">OTHER WAYS TO LEARN</p><h2 id="ac-reading-title">Same ideas,<br><em>your way.</em></h2></div>
  <div>
    <ul class="ac-ways">
      <li><a href="/tutorials/">Watch the tools work</a><span>Short videos recorded on the live ledger.</span></li>
      <li><a href="/guide/">Read the plain-language guide</a><span>One page, no jargon left unexplained.</span></li>
      <li><a href="/learn/">Read the full course</a><span>Everything in depth, with a word list and a PDF.</span></li>
      <li><a href="/tutorial/">Learn the desktop app</a><span>Every screen, in about ten minutes.</span></li>
      <li><a href="/guides/">Follow a workflow guide</a><span>Step by step for real work tasks.</span></li>
    </ul>
    <p>In the Academy you can watch, listen, read or do. Captions, read-aloud, larger text, high contrast and break reminders are built in. After your first visit, lessons work offline; videos and live readings need a connection. <strong>On iPhone or iPad:</strong> open the Academy in Safari, then Share → Add to Home Screen.</p>
    <p>${LABS} hands-on labs use recorded ledger examples and ${TESTNET.cases.length} practice-network payments. ${download}</p>
  </div>
</section>

<div class="ac-next"><div><p class="eyebrow">THE NEXT STEP IS A SMALL ONE</p><h2>Five minutes is enough to start.</h2></div><a class="btn" href="${start}">Start the 5-minute lesson ${ARROW}</a></div>
<p class="ac-fine">The certificate records completion of a self-paced course; it is not a professional licence, accreditation or regulatory qualification. Its check code is a hash of the stated information, not a digital signature or independent proof of completion. Training cases are educational, not production approvals.</p>
</div>`;

  await write(
    "academy/index.html",
    renderPage({
      title: "NOSHASHI Academy · Learn NOSHASHI and the XRP Ledger",
      description: `Learn what NOSHASHI does, which tool to use and how the XRP Ledger works. ${COURSE.lessons.length} short free lessons with videos, practice and a certificate of completion.`,
      path: "/academy/",
      current: "resources",
      head: `<link rel="stylesheet" href="/assets/academy.css">`,
      body,
      structured: [breadcrumb("NOSHASHI Academy", "/academy/")],
    })
  );

  const verify = `<div class="ac-wrap">
<section class="ac-hero">
  <p class="eyebrow">NOSHASHI ACADEMY</p>
  <h1>Check a certificate of completion</h1>
  <p>Open the check link from a certificate. This page recomputes the certificate's code from what it states, in your browser. Nothing is sent or stored.</p>
</section>
<section id="ac-result" class="ac-result" aria-live="polite"><p>No certificate link was opened. A certificate's check link ends in a long code after a # sign.</p></section>
</div>`;

  await write(
    "academy/certificate/index.html",
    renderPage({
      title: "Check a certificate · NOSHASHI Academy",
      description: "Recompute a NOSHASHI Academy certificate's code from what it states. Runs in your browser; nothing is sent.",
      path: "/academy/certificate/",
      current: "resources",
      head: `<link rel="stylesheet" href="/assets/academy.css">`,
      body: verify,
      scripts: `<script src="/assets/academy-certificate.js" defer></script>`,
      structured: [breadcrumb("Check a certificate", "/academy/certificate/")],
    })
  );
}

export const ACADEMY_PAGES = [
  ["/academy/", "monthly", "0.8"],
  ["/academy/certificate/", "yearly", "0.3"],
];
