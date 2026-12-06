// Explains a generated-asset gate failure in plain English.
//
// The gates themselves (`check:noshx-web`, `check:academy-web` and the
// terminal-account step) already fail correctly: they rebuild a committed
// bundle and compare it with what is in the tree. What they do not do is say
// what went stale or why it matters, and a bare `git diff --exit-code --stat`
// listing sixty renamed chunks reads as sixty problems rather than one.
//
// That cost a day. The pricing page changed in #225 and #227 without either
// bundle being rebuilt, CI went red on main, and because the failure named no
// cause nobody acted on it — while two assistants answered pricing questions
// from the superseded page.
//
// This script runs after a failure, reads the rebuilt output the gate left in
// the working tree, and reports: which bundle is stale, how much of the diff
// is real as against content-hash churn, any price-shaped text the rebuild
// adds, and the one command that fixes it. It is a reporter, not a gate: it
// always exits 0 and never writes to the tree, so it cannot mask or widen a
// failure.

import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, appendFileSync } from "node:fs";

const TARGETS = [
  {
    path: "site/assets/noshx",
    label: "the website's NOSHX assistant",
    fix: "npm run site:noshx",
    reads: "the support console on noshashi.app answers from this bundle",
  },
  {
    path: "site/academy/app",
    label: "the Academy workstation",
    fix: "npm run site:academy",
    reads: "the in-browser workstation and its assistant load from this bundle",
  },
  {
    path: "site/assets/terminal-account",
    label: "the terminal account bundle",
    fix: "npm run site:terminal-account",
    reads: "the account surface loads from this bundle",
  },
];

// Vite names a chunk by the hash of its contents, and embeds that name in
// every chunk importing it. One changed file therefore renames a long chain of
// untouched ones. Normalising the names away is what separates the real change
// from the cascade.
const HASHED = /-[A-Za-z0-9_-]{8}\.(js|css)/g;
const normalise = (buf) => buf.toString("latin1").replace(HASHED, "-HASH.$1");

// Deliberately narrow: a currency amount, or a rate phrase next to one. Broad
// enough to catch "$299", "$75,000", "per API / month"; narrow enough not to
// fire on every minified identifier.
const PRICE = /\$[0-9][0-9,.]*|\bper (?:month|year|seat|API)\b|\ba month\b/g;

const git = (args) => {
  try {
    return execFileSync("git", args, { maxBuffer: 1 << 30 });
  } catch {
    return null;
  }
};

function drift(path) {
  const out = git(["status", "--porcelain", "--", path]);
  if (!out) return [];
  return out
    .toString("utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => ({ code: line.slice(0, 2).trim(), file: line.slice(3).trim() }));
}

function committed(file) {
  return git(["show", `HEAD:${file}`]);
}

function working(file) {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

function analyse(entries) {
  // Compare contents as multisets, keyed on the hash-normalised bytes, so a
  // chunk that only changed filename pairs with itself however many
  // same-named siblings it has.
  const before = new Map();
  const after = new Map();
  const add = (map, key, meta) => {
    const row = map.get(key) ?? { count: 0, meta };
    row.count += 1;
    map.set(key, row);
  };

  for (const { code, file } of entries) {
    if (code === "D" || code === "M") {
      const buf = committed(file);
      if (buf) add(before, normalise(buf), { file, bytes: buf.byteLength, buf });
    }
    if (code === "??" || code === "M") {
      const buf = working(file);
      if (buf) add(after, normalise(buf), { file, bytes: buf.byteLength, buf });
    }
  }

  let unchanged = 0;
  const onlyBefore = [];
  const onlyAfter = [];
  for (const [key, row] of before) {
    const other = after.get(key);
    const shared = Math.min(row.count, other?.count ?? 0);
    unchanged += shared;
    for (let i = shared; i < row.count; i += 1) onlyBefore.push(row.meta);
  }
  for (const [key, row] of after) {
    const other = before.get(key);
    const shared = Math.min(row.count, other?.count ?? 0);
    for (let i = shared; i < row.count; i += 1) onlyAfter.push(row.meta);
  }

  // These three carry the build digest and the new asset names by
  // construction, so they always differ when anything else does. Naming them
  // keeps them from reading as three more problems.
  const mechanical = (file) =>
    /\/(build-version\.json|sw\.js|index\.html)$/.test(file);

  const priceOf = (list) => {
    const found = new Set();
    for (const { buf } of list) {
      for (const m of buf.toString("latin1").matchAll(PRICE)) found.add(m[0]);
    }
    return found;
  };
  const wasPriced = priceOf(onlyBefore);
  const nowPriced = priceOf(onlyAfter);
  const added = [...nowPriced].filter((p) => !wasPriced.has(p));
  const removed = [...wasPriced].filter((p) => !nowPriced.has(p));

  return {
    unchanged,
    onlyBefore,
    onlyAfter,
    added,
    removed,
    paths: entries.length,
    substantive: onlyAfter.filter((m) => !mechanical(m.file)),
    mechanical: onlyAfter.filter((m) => mechanical(m.file)),
  };
}

const report = [];
let anyStale = false;

for (const target of TARGETS) {
  if (!existsSync(target.path)) continue;
  const entries = drift(target.path);
  if (entries.length === 0) continue;
  anyStale = true;
  const a = analyse(entries);

  report.push(`## ${target.label} is stale`);
  report.push("");
  report.push(`\`${target.path}\` is generated output that is committed, because ${target.reads}. The copy in the repository no longer matches what its sources build.`);
  report.push("");
  report.push(`- paths touched: **${a.paths}** — a renamed chunk shows twice here, once removed and once added`);
  report.push(`- renamed only, identical once content-hash filenames are normalised: **${a.unchanged}**`);
  report.push(`- carrying a real content change: **${a.substantive.length}**`);
  for (const m of a.substantive.slice(0, 6)) {
    report.push(`  - \`${m.file.split("/").pop()}\` (${m.bytes} bytes)`);
  }
  if (a.mechanical.length > 0) {
    report.push(
      `- carrying the new build digest and asset names: **${a.mechanical.length}** (${a.mechanical
        .map((m) => `\`${m.file.split("/").pop()}\``)
        .join(", ")})`,
    );
  }
  if (a.substantive.length <= 2 && a.unchanged > 5) {
    report.push("");
    report.push(
      `So this is a small change in ${a.substantive.length === 1 ? "one file" : `${a.substantive.length} files`}, not ${a.paths} problems: a chunk's filename is the hash of its contents, so changing one renames every chunk that imports it.`,
    );
  }
  if (a.added.length > 0 || a.removed.length > 0) {
    report.push("");
    report.push("**This looks like a pricing or plan change that was published without rebuilding.**");
    if (a.added.length > 0) {
      report.push(`Present in the rebuild and missing from the committed copy: ${a.added.map((p) => `\`${p}\``).join(", ")}`);
    }
    if (a.removed.length > 0) {
      report.push(`In the committed copy and gone from the rebuild: ${a.removed.map((p) => `\`${p}\``).join(", ")}`);
    }
    report.push("");
    report.push("Until it is rebuilt, this surface answers questions about price from the superseded page.");
  }
  report.push("");
  report.push("**To fix it**");
  report.push("");
  report.push("```bash");
  report.push(target.fix);
  report.push("```");
  report.push("");
  report.push(`Then commit the changed files under \`${target.path}\`. No source file needs editing: the rebuild is the fix.`);
  report.push("");
}

if (!anyStale) {
  console.log("Generated bundles are all in step with their sources; this failure is something else.");
  process.exit(0);
}

const body = report.join("\n");
console.log("");
console.log(body);
console.log("");

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `# A committed bundle is out of step with its sources\n\n${body}\n`,
  );
}

// One annotation, so the cause is visible on the checks tab without opening
// the log. Newlines have to be encoded for the workflow command to carry them.
const stale = TARGETS.filter((t) => existsSync(t.path) && drift(t.path).length > 0);
const line = stale
  .map((t) => `${t.label}: rebuild with \`${t.fix}\` and commit ${t.path}`)
  .join(" %0A ");
console.log(`::error title=Committed bundle is stale::${line}`);

process.exit(0);
