import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildGuides, GUIDE_PAGES } from "./build-guides.mjs";

const pages = new Map();
await buildGuides(async (file, html) => pages.set(file, html));
assert.equal(pages.size, 1);
assert.equal(GUIDE_PAGES[0][0], "/guides/");
const html = pages.get("guides/index.html");
assert.match(html, /href="\/guides\/" aria-current="page"/);
for (const id of ["investigate", "before-sending", "verify", "api"]) {
  assert.equal([...html.matchAll(new RegExp(`id="${id}"`, "g"))].length, 1);
  assert.match(html, new RegExp(`href="#${id}"`));
}
assert.match(html, /href="\/continuity\/rlusd-case\/"/);
assert.match(html, /href="\/evidence-report\/#payout-exception"/);
assert.match(html, /FICTIONAL WALKTHROUGH/);
assert.match(html, /Protect: evaluation only/);
assert.match(html, /No production signer integration/);
for (const url of [
  "/api/v1/destination-preflight?account=rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B",
  "/api/v1/payment-receipt?hash=5FC7E155879CC2D22515706B487D6025DF6B67F261B347B5226C22FE47338840",
]) {
  assert.ok(html.includes(url), `Missing verified endpoint ${url}`);
}
const link = html.match(/href="(mailto:institutions@noshashi\.app\?[^"]+)"/)?.[1];
assert.ok(link, "Email scopes have a verified destination");
const params = new URL(link.replaceAll("&amp;", "&")).searchParams;
assert.equal(params.get("subject"), "NOSHASHI API integration scope");
assert.match(params.get("body"), /Approximate requests per month/);
assert.match(params.get("body"), /Do not include keys or customer data/);
assert.doesNotMatch(html, /checkout\.stripe\.com|<form\b|<input\b/);

const build = await readFile(new URL("./build-site.mjs", import.meta.url), "utf8");
assert.match(build, /await buildGuides\(write\)/);
assert.match(build, /\.\.\.GUIDE_PAGES/);
const home = await readFile(new URL("../templates/home.html", import.meta.url), "utf8");
assert.match(home, /href="\/guides\/">Browse guides/);
const marketplace = await readFile(new URL("./build-marketplace.mjs", import.meta.url), "utf8");
assert.match(marketplace, /href="\/guides\/#api">API quickstart/);
console.log("Workflow guides: generated navigation, anchors, examples, email intake, and build wiring passed.");
