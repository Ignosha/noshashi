import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { evaluationPack } from "../build-settlement-evaluation.mjs";
import { evaluateSettlement } from "../../api/_lib/settlement-exceptions.js";

const sector = 2048;

// Read the two boot files from the pinned ISO 9660 image. The original
// CD stays attached so Tiny Core can load its graphical extensions.
function isoFile(iso, path) {
  const pvd = 16 * sector;
  if (iso.toString("ascii", pvd, pvd + 7) !== "\x01CD001\x01") throw new Error("Invalid Tiny Core ISO");
  let entry = pvd + 156;
  for (const name of path) {
    const start = iso.readUInt32LE(entry + 2) * sector;
    const end = start + iso.readUInt32LE(entry + 10);
    let found = false;
    for (let pos = start; pos < end;) {
      const size = iso[pos];
      if (!size) {
        pos = (Math.floor(pos / sector) + 1) * sector;
        continue;
      }
      if (iso.toString("ascii", pos + 33, pos + 33 + iso[pos + 32]) === name) {
        entry = pos;
        found = true;
        break;
      }
      pos += size;
    }
    if (!found) throw new Error("Tiny Core ISO entry missing: " + name);
  }
  const offset = iso.readUInt32LE(entry + 2) * sector;
  return iso.subarray(offset, offset + iso.readUInt32LE(entry + 10));
}

function archive(entries) {
  const pad = bytes => Buffer.alloc((4 - (bytes % 4)) % 4);
  return Buffer.concat([...entries, ["TRAILER!!!", 0, ""]].flatMap(([path, mode, content], index) => {
    const name = Buffer.from(path + "\0");
    const data = Buffer.from(content);
    const fields = [index + 1, mode, 0, 0, 1, 0, data.length, 0, 0, 0, 0, name.length, 0];
    const header = Buffer.from("070701" + fields.map(n => n.toString(16).padStart(8, "0")).join(""));
    return [header, name, pad(header.length + name.length), data, pad(data.length)];
  }));
}

export async function buildNoshashiGuest(output) {
  const extensions = ["oniguruma.tcz", "jq.tcz", "ncursesw.tcz", "readline.tcz", "sqlite3.tcz", "sqlite3-bin.tcz"];
  const [iso, cli, startup, pack, wallpaper, packages, emulator] = await Promise.all([
    readFile(new URL("tinycore.iso", output)),
    readFile(new URL("noshashi.sh", import.meta.url)),
    readFile(new URL("start-noshashi.sh", import.meta.url)),
    evaluationPack(),
    readFile(new URL("../../site/assets/ledger-mark-512.png", import.meta.url)),
    Promise.all(extensions.map(name => readFile(new URL(name, output)))),
    readFile(new URL("v86.wasm", output)),
  ]);
  const base = pack.cases[0];
  const expected = { ...base.expectation, invoice_id: "NOSHASHI-LINUX-DEMO", expected_amount: "1000" };
  // Exercise the normal settlement rules with an entirely synthetic transaction.
  const demoHash = "D".repeat(64);
  const evidence = {
    hash: demoHash, ledger_index: 1, validated: true, TransactionType: "Payment",
    Destination: expected.destination, DestinationTag: expected.destination_tag,
    meta: { TransactionResult: "tesSUCCESS", delivered_amount: { ...base.evidence.meta.delivered_amount, value: "800" } },
  };
  const demo = evaluateSettlement(expected, evidence, demoHash);
  if (demo.status !== "EXCEPTION" || !demo.findings.includes("UNDERPAYMENT")) {
    throw new Error("Linux demo no longer reproduces the expected repayment shortfall");
  }
  const dir = "usr/local/share/noshashi";
  const overlay = archive([
    ["usr/local/share", 0o40755, ""],
    [dir, 0o40755, ""],
    ["etc/skel/.X.d", 0o40755, ""],
    ["etc/skel/.X.d/80-noshashi", 0o100755, startup],
    ["opt/noshashi-apps", 0o40755, ""],
    ...extensions.map((name, index) => ["opt/noshashi-apps/" + name, 0o100644, packages[index]]),
    [dir + "/emblem.png", 0o100644, wallpaper],
    ["usr/local/bin/noshashi", 0o100755, cli],
    [dir + "/demo.txt", 0o100644, `\n  NOSHASHI / REPAYMENT CHECK\n  Synthetic example · no real payment\n\n  Due:       ${expected.expected_amount} units\n  Delivered: ${demo.delivered.value} units\n  Shortfall: 200 units\n  Result:    ${demo.status} / ${demo.findings.join(", ")}\n\n`],
    [dir + "/demo.json", 0o100644, JSON.stringify({ scenario: "Synthetic; no actual transaction or ledger read", demo }, null, 2) + "\n"],
    [dir + "/cases.txt", 0o100644, ["demo — synthetic repayment shortfall", ...pack.cases.map(c => c.id + " — " + c.title), "Use noshashi report CASE to inspect a case."].join("\n") + "\n"],
    ...pack.cases.map(c => [dir + "/" + c.id + ".json", 0o100644, JSON.stringify({ scenario: pack.label, source: pack.source, case: c }, null, 2) + "\n"]),
  ]);
  const kernel = isoFile(iso, ["BOOT", "VMLINUZ.;1"]);
  const initrd = Buffer.concat([isoFile(iso, ["BOOT", "CORE.GZ;1"]), gzipSync(overlay)]);
  const revision = createHash("sha256").update(emulator).update(iso).update(initrd).digest("hex").slice(0, 20);
  await Promise.all([
    writeFile(new URL("vmlinuz", output), kernel),
    writeFile(new URL("noshashi-initrd.gz", output), initrd),
    writeFile(new URL("guest-version.json", output), JSON.stringify({ revision })),
  ]);
}
