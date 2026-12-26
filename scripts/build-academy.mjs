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
      return `<details class="ac-level">
  <summary><h3><span class="ac-index">${level.n}</span>${esc(level.title)}</h3><span class="ac-meta">${lessons.length} lessons · ${lessons.reduce((n, l) => n + l.minutes, 0)} min</span></summary>
  <p>${esc(level.blurb)}</p>
  <ol>${lessons
    .map((l) => `<li data-lesson="${l.id}"><a href="/academy/app/?lesson=${l.id}">${esc(l.title)}</a><span class="ac-meta">${l.minutes} min${l.video ? " · video" : ""}${l.labs.length ? " · lab" : ""}</span></li>`)
    .join("")}</ol>
</details>`;
    })
    .join("\n");

  const download = DESKTOP_RELEASED
    ? `<a href="${RELEASE_URL}" rel="noopener">Review published Academy downloads</a> for Mac, Windows and Linux.`
    : `<span class="ac-soon">Desktop installers for Mac, Windows and Linux come with the first Academy release.</span>`;

  const start = `/academy/app/?lesson=${COURSE.lessons[0].id}`;
  /** The tools, sorted by the moment someone needs one. */
  const MOMENTS = [
    ["before", "Before I pay", [
      ["Can someone freeze this token?", "Shows what the company behind a token can still do to the people who hold it.", "/certificate/", "Authority certificate", "Free"],
      ["How much of it could I really sell?", "Separates offers with real money behind them from offers that only look real.", "/book-health/", "Book health", "Free"],
      ["Is this payment safe to sign?", "Runs on your own servers and answers approve, reject or retry before anyone signs.", "/presign-guard/", "Pre-Sign Guard", "Open source, you host it"],
    ]],
    ["after", "After it arrives", [
      ["How much really arrived?", "Lists what each payment promised beside what it delivered, in a file you can keep.", "/delivered/", "Delivered-amount export", "Free"],
      ["Did we record the deposit once?", "Compares one deposit with your books and flags missing or double entries.", "/continuity/", "Continuity", "Free"],
      ["Could trying again pay twice?", "Shows which payments are risky to resend after an outage.", "/replay-check/", "Replay Check", "Demo with made-up cases"],
    ]],
    ["prove", "When I need proof", [
      ["Was everyone in this trade allowed?", "Looks up who was approved at the moment of the trade, not who is approved today.", "/domain-proof/", "Domain proof", "Free"],
      ["Can I hand an auditor a report?", "A written report with the evidence behind it, ready to share.", "/evidence-report/", "Ledger Evidence Report", "Paid"],
      ["Has a token's issuer changed the rules?", "Emails you when an issuer changes its powers over a token.", "/watch/", "Issuer Watch", "Paid"],
    ]],
  ];
  const finder = MOMENTS.map(([id, label, tools]) => `<div class="ac-tools" data-moment="${id}" data-label="${label}">
      <h3>${label}</h3>
      ${tools.map(([q, answer, href, tool, cost]) => `<details name="ac-tool"><summary>${q}</summary><div><p>${answer}</p><p><a href="${href}">Open ${tool}</a><span class="ac-meta">${cost}</span></p></div></details>`).join("\n      ")}
    </div>`).join("\n    ");

  /** The words a newcomer meets first. */
  const WORDS = [
    ["Ledger", "A public record book. It gets a new page every few seconds, and finished pages never change."],
    ["Token issuer", "The company behind a token. A token is its promise, a bit like a gift card from a shop."],
    ["Freeze", "A power many issuers keep: they can stop you from moving the token."],
    ["Delivered amount", "What really arrived. It can be less than the amount the payment stated."],
    ["Receipt", "A saved answer that says where NOSHASHI looked, so someone else can check it later."],
    ["Permissioned domain", "A market with a guest list. Only approved accounts can trade there."],
  ];

  const body = `<div class="ac-wrap">
<section class="ac-hero">
  <div class="ac-hero-copy">
    <p class="ac-brand-name">Noshashi <em>Academy</em></p>
    <h1>Did the money<br><em>really arrive?</em></h1>
    <p class="ac-lead">NOSHASHI checks payments and keeps the proof. Learn how in short, free lessons. No experience needed.</p>
    <p class="cta"><a class="btn" id="ac-start" href="${start}">Start the 5-minute lesson ${ARROW}</a></p>
    <p class="ac-fine" id="ac-progress">No account. No wallet. Your progress stays on your device.</p>
  </div>
  <section class="ac-try" id="ac-try" aria-labelledby="ac-try-title">
    <p class="eyebrow">TRY IT / A REAL PAYMENT, 27 AUGUST 2026</p>
    <h2 id="ac-try-title">What should the books say?</h2>
    <dl><div><dt>Payment said</dt><dd>999,333 LRC</dd></div><div><dt>Ledger said</dt><dd>Successful</dd></div></dl>
    <div id="ac-try-body"><p>Only 3,959 LRC arrived. “Successful” means the ledger accepted the payment, not that all of it was delivered. The books should record 3,959.</p></div>
    <p class="ac-fine">LRC is a token. An account was swapping with itself, so nobody lost money.</p>
  </section>
</section>

<section class="ac-course" aria-labelledby="ac-how">
  <h2 id="ac-how">NOSHASHI asks three questions.</h2>
  <ol class="ac-three">
    <li><span>1</span><div><h3>What was approved?</h3><p>The amount and the account you agreed to pay.</p></div></li>
    <li><span>2</span><div><h3>What arrived?</h3><p>The amount the public ledger shows was delivered.</p></div></li>
    <li><span>3</span><div><h3>What do your books say?</h3><p>All three should match. If they don't, you see where.</p></div></li>
  </ol>
  <p>It only reads. It never holds your money, asks for your keys or sends a payment. If it can't tell, it says so.</p>
</section>

<section class="ac-course" aria-labelledby="which-tool">
  <h2 id="which-tool">Find the right tool.</h2>
  <p id="ac-finder-help">Pick a question to see the tool that answers it.</p>
  <div class="ac-finder" id="ac-finder">
    ${finder}
  </div>
  <p class="ac-fine"><a href="/products/">See every product</a> or <a href="/pricing/">compare prices</a>.</p>
</section>

<section class="ac-course" aria-labelledby="training-paths">
  <h2 id="training-paths">Where would you like to start?</h2>
  <div class="ac-paths">
    <a href="${start}"><strong>I'm new to NOSHASHI</strong><span>${lessonsIn("L0").length} lessons, about ${minutesIn("L0")} minutes</span></a>
    <a href="/academy/app/?lesson=a1"><strong>I'm new to the XRP Ledger</strong><span>Accounts, tokens and payments in plain words</span></a>
    <a href="/academy/app/?case=invoice"><strong>Try one payment lab</strong><span>Was this invoice really paid? You decide</span></a>
  </div>
</section>

<section class="ac-course" aria-labelledby="ac-words">
  <h2 id="ac-words">Six words worth knowing.</h2>
  <p>Tap a word to see what it means.</p>
  <div class="ac-words">
    ${WORDS.map(([w, m]) => `<details><summary>${w}</summary><p>${m}</p></details>`).join("\n    ")}
  </div>
</section>

<section class="ac-course" aria-labelledby="whole-course">
  <h2 id="whole-course">The whole course.</h2>
  <p>${COURSE.lessons.length} short lessons, about ${minutes} minutes in all. Open any one, or <a href="/academy/app/?map=1">see your course map</a>.</p>
  ${levels}
  <details class="ac-level"><summary><h3>Final check and certificate</h3></summary>
    <p>${COURSE.exam.questions} questions, ${COURSE.exam.passPercent}% to pass, as many tries as you need. Pass every lesson and the final check to earn a certificate of completion, with a code anyone can <a href="/academy/certificate/">check here</a>.</p>
    <p><a href="/academy/app/?practice=1">Take a practice test</a> or <a href="/academy/app/?review=due">review what you missed</a> any time.</p>
  </details>
  <details class="ac-level"><summary><h3>Other ways to learn</h3></summary>
    <ul class="ac-ways">
      <li><a href="/tutorials/">Watch the tools work</a><span>Short videos recorded on the live ledger</span></li>
      <li><a href="/guide/">Plain-language guide</a><span>The basics on one page</span></li>
      <li><a href="/learn/">Full written course</a><span>Everything in depth, with a word list and a PDF</span></li>
      <li><a href="/tutorial/">Desktop app tutorial</a><span>Every screen, in about ten minutes</span></li>
      <li><a href="/guides/">Workflow guides</a><span>Step by step for real work tasks</span></li>
    </ul>
  </details>
  <details class="ac-level"><summary><h3>Reading help, offline use and downloads</h3></summary>
    <p>Lessons have read-aloud, larger text, high contrast and break reminders. Videos have captions. After your first visit, lessons work offline; videos and live readings need a connection.</p>
    <p><strong>On iPhone or iPad:</strong> open the Academy in Safari, then Share → Add to Home Screen.</p>
    <p>${LABS} hands-on labs use recorded ledger examples and ${TESTNET.cases.length} practice-network payments. ${download}</p>
  </details>
</section>

<p class="ac-fine">The certificate records completion of a self-paced course. It is not a professional licence, accreditation or regulatory qualification. Its check code is a hash of the stated information, not a digital signature or independent proof of completion. Training cases are educational, not production approvals.</p>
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
      scripts: `<script src="/assets/academy-page.js" defer></script>`,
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
