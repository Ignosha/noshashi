/*
 * Builds the Operator add-on into operator-desktop/ui/:
 *   plus.js     the window's Today / leads ledger / news / voice sections
 *   menubar.js  the menu bar panel
 *   plus.css    copied from web/plus.css
 *
 * Each script is one classic (IIFE) file with a fixed name: the app loads
 * its pages from file://, where WebKit does not load ES modules, and the
 * pages' CSP only allows scripts from the bundle. NOSHX Core and its page
 * index are bundled in, so answers need no server.
 *
 *   node operator-desktop/web/build.mjs           build
 *   node operator-desktop/web/build.mjs --check   fail if ui/ is stale
 */
import { build } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copyFile, readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

const here = path.dirname(fileURLToPath(import.meta.url));
const ui = path.resolve(here, "../ui");
const check = process.argv.includes("--check");
const out = check ? await mkdtemp(path.join(tmpdir(), "operator-ui-")) : ui;

for (const entry of ["plus", "menubar"]) {
  process.env.OPERATOR_ENTRY = entry;
  process.env.OPERATOR_OUT = out;
  await build({ configFile: path.join(here, "vite.config.mts") });
}
await copyFile(path.join(here, "plus.css"), path.join(out, "plus.css"));

if (check) {
  let stale = [];
  for (const f of ["plus.js", "menubar.js", "plus.css"]) {
    const [a, b] = await Promise.all([readFile(path.join(out, f)), readFile(path.join(ui, f)).catch(() => Buffer.alloc(0))]);
    if (!a.equals(b)) stale.push(f);
  }
  await rm(out, { recursive: true, force: true });
  if (stale.length) {
    console.error(`operator-desktop/ui is stale: ${stale.join(", ")}. Run: node operator-desktop/web/build.mjs`);
    process.exit(1);
  }
  console.log("operator-desktop/ui is up to date.");
} else console.log("Built operator-desktop/ui/plus.js, menubar.js and plus.css.");
