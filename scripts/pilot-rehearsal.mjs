/**
 * Rehearses a full pilot delivery on consecutive real mainnet payments, with a
 * throwaway key. The verifier is copied alone to another folder and run there
 * as the customer would run it. On Linux it runs with networking removed.
 *
 *   node scripts/pilot-rehearsal.mjs OUT.json START_LEDGER_INDEX [COUNT] [RECORDING.json]
 */
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify, samplePayments } from "./payment-rehearsal.mjs";
import { PROVIDERS, buildDelivery } from "./pilot-delivery.mjs";
import { decryptKey, encryptKey } from "./pilot-key.mjs";
import { INSTRUCTIONS_SCHEMA, fingerprint, readInstructions } from "./pilot-verify.mjs";

const [out, start, count = "100", recording] = process.argv.slice(2);
if (!out || !/^\d+$/.test(start ?? "") || !/^[1-9]\d{0,2}$/.test(count))
  throw Error("Usage: pilot-rehearsal.mjs OUT.json START_LEDGER_INDEX [COUNT] [RECORDING.json]");

const expected = [], cases = [], skipped = [];
for (const entry of await samplePayments(Number(start), Number(count))) {
  const tx = entry.tx_json, asked = tx.DeliverMax ?? tx.Amount, xrp = typeof asked === "string";
  const item = {reference:`PAY-${String(expected.length + 1).padStart(4, "0")}`, hash:entry.hash, destination:tx.Destination,
    asset:xrp ? null : {issuer:asked.issuer, currency:asked.currency}, value:xrp ? asked : asked.value,
    destinationTag:tx.DestinationTag ?? null};
  try { readInstructions({schema:INSTRUCTIONS_SCHEMA, cases:[item]}); }
  catch { skipped.push(entry.hash); continue; } // For example a token type the pilot does not cover.
  cases.push(item);
  expected.push(classify(entry) === "FULL" ? "MATCH" : "EXCEPTION");
}
// Mistakes a customer's file could contain, made from real matched payments.
const full = cases.filter((_, n) => expected[n] === "MATCH");
if (full.length < 5) throw Error("SAMPLE_TOO_SMALL");
const add = (item, outcome) => { cases.push(item); expected.push(outcome); };
add({...full[0], reference:"WRONG-AMOUNT", value:full[0].value + "1"}, "EXCEPTION");
add({...full[1], reference:"WRONG-TAG", destinationTag:((full[1].destinationTag ?? 0) + 1) % 2 ** 32}, "EXCEPTION");
add({...full[2], reference:"WRONG-RECIPIENT", destination:"rrrrrrrrrrrrrrrrrrrrrhoLvTp"}, "EXCEPTION");
add({...full[3], reference:"PAID-ONCE-CLAIMED-TWICE"}, "EXCEPTION");
add({...full[4], reference:"NO-SUCH-TRANSACTION", hash:randomBytes(32).toString("hex").toUpperCase()}, "UNKNOWN");
// The altered copies reuse a transaction, so their originals become exceptions too.
for (const item of full.slice(0, 4)) expected[cases.indexOf(item)] = "EXCEPTION";

const recorded = {};
const fetchFn = async (url, init) => {
  const reply = await fetch(url, init);
  if (recording && reply.ok) recorded[url + " " + init.body] = await reply.clone().json();
  return reply;
};
const root = mkdtempSync(join(tmpdir(), "noshashi-rehearsal-"));
try {
  const instructions = {schema:INSTRUCTIONS_SCHEMA, cases}, {privateKey, publicKey} = generateKeyPairSync("ed25519");
  const passphrase = randomBytes(24).toString("base64");
  const delivery = join(root, "sent"), customer = join(root, "customer");
  const built = await buildDelivery(delivery, instructions,
    decryptKey(encryptKey(privateKey, passphrase), passphrase), {servers:PROVIDERS.ripple, fetchFn});

  mkdirSync(customer);
  copyFileSync(fileURLToPath(new URL("./pilot-verify.mjs", import.meta.url)), join(customer, "pilot-verify.mjs"));
  writeFileSync(join(customer, "instructions.json"), JSON.stringify(instructions));
  const pem = key => key.export({type:"spki", format:"pem"});
  writeFileSync(join(customer, "key.pem"), pem(publicKey));
  const isolated = process.platform === "linux" &&
    spawnSync("unshare", ["-rn", "true"]).status === 0;
  const check = (folder, {file = "instructions.json", key = "key.pem", id = fingerprint(publicKey)} = {}) => {
    const args = [process.execPath, "pilot-verify.mjs", folder, file, key, id];
    const run = isolated ? spawnSync("unshare", ["-rn", ...args], {cwd:customer, env:{}, encoding:"utf8"}) :
      spawnSync(args[0], args.slice(1), {cwd:customer, env:{}, encoding:"utf8"});
    return {accepted:run.status === 0, message:run.status === 0 ? "ACCEPTED" : run.stderr.trim()};
  };
  const tampered = change => {
    const copy = mkdtempSync(join(root, "copy-"));
    cpSync(delivery, copy, {recursive:true});
    change(copy);
    return check(copy);
  };
  const other = generateKeyPairSync("ed25519");
  writeFileSync(join(customer, "other.pem"), pem(other.publicKey));
  writeFileSync(join(customer, "shorter.json"), JSON.stringify({...instructions, cases:cases.slice(1)}));
  const checks = {
    original:check(delivery),
    caseEdited:tampered(d => { const f = join(d, "cases", "0001.json");
      writeFileSync(f, readFileSync(f, "utf8").replace('"HOLD"', '"PASS"')); }),
    manifestEdited:tampered(d => { const f = join(d, "manifest.json");
      writeFileSync(f, readFileSync(f, "utf8").replace('"EXCEPTION"', '"MATCH"')); }),
    caseRemoved:tampered(d => rmSync(join(d, "cases", "0001.json"))),
    casesSwapped:tampered(d => { const [a, b] = ["0001.json", "0002.json"].map(n => join(d, "cases", n));
      const first = readFileSync(a); writeFileSync(a, readFileSync(b)); writeFileSync(b, first); }),
    fileAdded:tampered(d => writeFileSync(join(d, "cases", "9999.json"), "{}")),
    signatureEdited:tampered(d => appendFileSync(join(d, "manifest.sig"), " ")),
    otherInstructions:check(delivery, {file:"shorter.json"}),
    replacedKey:check(delivery, {key:"other.pem", id:fingerprint(other.publicKey)}),
    wrongFingerprint:check(delivery, {key:"other.pem"}),
  };
  const wrong = built.cases.filter((c, n) => c.outcome !== expected[n]).map(c => c.reference);
  const refusals = Object.entries(checks).filter(([name]) => name !== "original");
  const tally = key => built.cases.reduce((all, c) => ({...all, [c[key]]:(all[c[key]] ?? 0) + 1}), {});
  const status = !checks.original.accepted || refusals.some(([, c]) => c.accepted) ||
    built.cases.some((c, n) => c.outcome === "MATCH" && expected[n] !== "MATCH") ? "FAIL" :
    wrong.length || built.cases.some(c => c.controlStatus === "UNKNOWN" && c.outcome !== "UNKNOWN") ? "INCOMPLETE" : "PASS";
  const report = {schema:"noshashi.pilot-rehearsal.research.v0", observedAt:new Date().toISOString(),
    startLedger:Number(start), sampled:Number(count), providers:built.providers, throwawayKey:true,
    verifierRanWithoutNetwork:isolated, status, totals:built.totals, controls:tally("controlStatus"),
    unexpectedOutcomes:wrong, notAccepted:skipped,
    checks:Object.fromEntries(Object.entries(checks).map(([name, c]) => [name, c.message])), cases:built.cases};
  writeFileSync(out, JSON.stringify(report, null, 1) + "\n", {flag:"wx"});
  if (recording) writeFileSync(recording, JSON.stringify({instructions, expected, recorded}) + "\n", {flag:"wx"});
  console.log(JSON.stringify({...report, cases:undefined}, null, 2));
  if (status !== "PASS") process.exitCode = 1;
} finally { rmSync(root, {recursive:true, force:true}); }
