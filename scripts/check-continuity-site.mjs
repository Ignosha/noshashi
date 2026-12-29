// Regression checks: Continuity uses the existing Ledger Desk hero, not a competing visual system.
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContinuity } from "./build-products.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const html = readFileSync("site/index.html", "utf8");
const template = readFileSync("templates/home.html", "utf8");
const product = readFileSync("site/continuity-v2/index.html", "utf8");
const guide = readFileSync("site/continuity-v2/guide/index.html", "utf8");
const demo = "/continuity-rehearsal/continuity/demo/index.html";
const download = "/downloads/noshashi-continuity-browser.zip";
for (const page of [template, html]) {
  assert.match(page, /class="rh-title lx-hero"/);
  assert.match(page, /class="lx-headline rf-headline"/);
  // One paid offer (the deposit review) and one free check lead the page.
  assert.match(page, /<h1 class="lx-headline rf-headline">Verify payments\.<br><em>Keep the evidence\.<\/em><\/h1>/);
  assert.match(page, /<p class="rh-title-cta"><a class="rh-btn lg" href="\/design-partners\/\?workflow=continuity#apply">Get a deposit reviewed/);
  assert.match(page, /href="#lx-investigate">Check an issuer free/);
  const offer = page.slice(page.indexOf('id="pilot"'), page.indexOf('class="rh-mast"'));
  assert.match(offer, /Free for the first five small teams/);
  assert.match(offer, /\$1,250, one time, for up to 20 past payments/);
  assert.match(offer, /href="\/marketplace\/pilot\/"/);
  assert.match(offer, /href="\/continuity\/"/);
  const order = ['class="rh-title lx-hero"', 'id="pilot"', 'id="lx-investigate"', 'id="cases"', 'id="how-it-works"', 'id="all-tools"', 'id="feature-introduction"'].map((mark) => page.indexOf(mark));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), "offer, free check and cases come before the folded product list");
  // The larger contracts keep their own pages and are not sold here.
  assert.doesNotMatch(page, /Strategic Infrastructure"|"price":"(10000|20833)"|Enterprise pilot/);
  // The register is the homepage's one product list; the separate payment-assurance cards repeated it.
  assert.doesNotMatch(page, /id="payment-assurance"/);
  assert.match(page, /class="fi-note[^"]*">[\s\S]*?href="\/stellar\/"/);
  assert.match(page, /id="feature-introduction" aria-labelledby="fi-title"/);
  const register = page.slice(page.indexOf('id="feature-introduction"'), page.indexOf('id="vx-featured"'));
  assert.equal((register.match(/class="fi-entry"/g) ?? []).length, 9);
  for (const label of ["Ledger Desk", "Continuity", "Protect", "Replay Check", "Quantum Shield", "APIs &amp; evidence", "NOSHX AI", "Academy", "Research"]) {
    assert.ok(register.includes('<span class="fi-name">' + label + '</span>'));
  }
  // Products are grouped by payment stage, and the page says which rail is live.
  const stages = [...register.matchAll(/<h3 id="fi-stage-\d">([^<]+)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual(stages, ["Before it moves", "After it settles", "At month-end", "Learn the method"]);
  assert.match(register, /Live checks read the XRP Ledger\. ACH runs on fictional cases today/);
  // Technical depth is folded, not removed, and the live check stays in view.
  assert.equal((page.match(/<details class="fi-more"/g) ?? []).length, 2);
  assert.doesNotMatch(page.slice(0, page.indexOf('id="lx-investigate"')), /<details class="fi-more"/);
  // Ledger readings must never read as customer stories.
  assert.match(page, /id="cases"[\s\S]*?on the dates shown, not customer stories/);
  // One playback on entry, no replay control; one short access label per row.
  assert.doesNotMatch(register, /data-fi-replay|Replay animation/);
  const statuses = [...register.matchAll(/<span class="fi-status mono">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(statuses, ["Free", "Evaluation", "Demo", "Demo", "Free tier", "Evaluation", "Free", "Free", "Free"]);
  assert.match(page, /src="\/assets\/feature-register\.js"/);
  assert.match(page, /href="\/assets\/feature-register\.css"/);
  assert.ok(page.indexOf('id="continuity-walkthrough"') < page.indexOf('id="four-questions"'));
  // Keep the separate Continuity demo, download and guide.
  assert.match(page, /data-featured-workflow="continuity"[^>]*>[\s\S]{0,120}NOSHASHI: <em>Continuity<\/em>/);
  assert.match(page, /href="\/continuity-v2\/"/);
  assert.match(page, /href="\/design-partners\/#partner-form"/);
  assert.match(page, /No signing, custody or transaction submission/);
  assert.ok(page.includes(`href="${demo}"`));
  assert.ok(page.includes(`href="${download}" download`));
  assert.match(page, /<video controls playsinline preload="none"/);
  assert.match(page, /<track kind="captions" src="\/assets\/continuity-rehearsal\/walkthrough\.vtt"/);
  assert.doesNotMatch(page, /id="continuity-v2"/);
  assert.ok(page.indexOf('class="rh-title lx-hero"') < page.indexOf('id="vx-products"'), "Continuity must lead the homepage");
}
assert.match(product, /href="\/design-partners\/#partner-form"/);
assert.match(product, /No signing, custody or transaction submission/);
assert.match(product, /Not yet validated/);
assert.match(product, /prefers-reduced-motion:reduce/);
for (const page of [product, guide]) {
  assert.ok(page.includes(demo));
  assert.ok(page.includes(download));
}
assert.match(guide, /<audio controls preload="none" aria-labelledby="guide-narration-title"/);
assert.match(guide, /<source src="\/assets\/continuity-rehearsal\/guide-narration\.mp3" type="audio\/mpeg">/);
assert.match(guide, /<details id="guide-narration-transcript">/);
assert.ok(guide.includes(`href="${demo}" target="_blank" rel="noopener"`));
assert.ok(statSync("site" + demo).isFile());
for (const file of ["walkthrough.mp4", "walkthrough.vtt", "poster.webp", "guide-narration.mp3"]) {
  assert.ok(statSync(`site/assets/continuity-rehearsal/${file}`).size > 0);
}
const archive = readFileSync("site" + download);
const checksum = createHash("sha256").update(archive).digest("hex");
assert.equal(readFileSync(`site${download}.sha256`, "utf8"), `${checksum}  noshashi-continuity-browser.zip\n`);
const app = readFileSync("continuity/ContinuityApp.tsx", "utf8");
assert.match(app, /h-dvh/);
assert.match(app, /min-w-0 w-full/);
assert.match(app, /overflow-auto/);
assert.match(app, /aria-label="Continuity review results"/);
assert.match(app, /No private keys/);
// Render from the production generator so a checked-in artifact cannot hide a missing change.
const productOutput = new Map();
const packageDir = mkdtempSync(join(tmpdir(), "noshashi-continuity-site-"));
try {
  await buildContinuity(async (path, text) => productOutput.set(path, text), packageDir);
} finally {
  rmSync(packageDir, { recursive: true, force: true });
}
for (const page of [productOutput.get("continuity/index.html"), readFileSync("site/continuity/index.html", "utf8")]) {
  assert.match(page, /id="ct-sample-result" hidden[\s\S]*?Export sample evidence[\s\S]*?href="\/design-partners\/\?workflow=continuity#apply">Review one payment with us/);
  assert.match(page, /<details class="ct-clip">[\s\S]*?<video controls playsinline preload="none"[\s\S]*?src="\/assets\/continuity-duplicate-credit\.mp4"/);
}
assert.ok(statSync("site/assets/continuity-duplicate-credit.mp4").size > 0);
console.log("Continuity Ledger Desk homepage and narrow-window static checks passed.");
