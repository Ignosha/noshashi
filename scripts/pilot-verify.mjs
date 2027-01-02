#!/usr/bin/env node
/**
 * Checks a NOSHASHI pilot delivery offline. One file, no packages, no network.
 * Get this file, the public key and its fingerprint separately from the
 * delivery. A delivery cannot vouch for the key that signed it.
 *
 *   node pilot-verify.mjs DELIVERY_FOLDER INSTRUCTIONS.json PUBLIC_KEY.pem FINGERPRINT
 */
import { isUtf8 } from "node:buffer";
import { createHash, createPublicKey, verify } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const SOURCE_SCHEMA = "noshashi.pilot-instructions.research.v1";
export const INSTRUCTIONS_SCHEMA = "noshashi.pilot-instructions.research.v0";
export const MANIFEST_SCHEMA = "noshashi.pilot-delivery.research.v0";
export const CASE_SCHEMA = "noshashi.pilot-case.research.v0";
export const MAX_CASES = 500;
// Ledger settings worth reading before relying on a match. They do not change the outcome.
const SETTINGS = ["requireDestinationTag", "destinationDepositAuth", "issuerRequireAuth", "issuerGlobalFreeze",
  "trustLineFrozen", "issuerDeepFrozen", "holderDeepFrozen", "issuerAllowClawback"];
const LIMIT = 1024 * 1024;
// Keep this check standalone for the single-file offline verifier.
// XRPL issued amounts have a 16-digit mantissa and exponent -96 through 80.
function validIssuedValue(value) {
  if (typeof value !== "string" || value.length > 180 || value === "0" ||
      !/^(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/.test(value)) return false;
  const [whole, fraction = ""] = value.split(".");
  const digits = (whole + fraction).replace(/^0+/, "");
  const wireExponent = digits.length - fraction.length - 16;
  return wireExponent >= -96 && wireExponent <= 80 && digits.replace(/0+$/, "").length <= 16;
}

const validDrops = value => typeof value === "string" && /^(?:[1-9]\d{0,16}|100000000000000000)$/.test(value);
const issuedCurrency = code => typeof code === "string" && code !== "XRP" &&
  /^(?:[A-Za-z0-9]{3}|(?!00)[0-9A-F]{40})$/.test(code);
const ADDRESS = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HEX64 = /^[0-9A-F]{64}$/;

export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
export const signedBytes = manifest => Buffer.concat([Buffer.from(MANIFEST_SCHEMA + "\n"), manifest]);
export const caseFile = index => `${String(index + 1).padStart(4, "0")}.json`;

// JSON.parse validates the grammar but keeps only the last duplicate field.
// Scan the original tokens so every reader sees one value per decoded key.
export function parsePilotJson(bytes) {
  if (!isUtf8(bytes)) throw Error("INVALID_JSON_ENCODING");
  const text = bytes.toString("utf8");
  const value = JSON.parse(text);
  const objects = [];
  for (const [token] of text.matchAll(/[{}]|"(?:[^"\\]|\\.)*"(\s*:)?/g)) {
    if (token === "{") objects.push(new Set());
    else if (token === "}") objects.pop();
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0,-1));
      const keys = objects.at(-1);
      if (keys.has(key)) throw Error("DUPLICATE_JSON_FIELD");
      keys.add(key);
    }
  }
  return value;
}

function fields(value, names) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).sort().join() === [...names].sort().join();
}

function stable(value) {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value !== null && typeof value === "object")
    return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + stable(value[k])).join(",") + "}";
  return JSON.stringify(value);
}
const same = (a, b) => stable(a) === stable(b);

/** Returns the cases, or throws naming the first bad one. Nothing is corrected silently. */
export function readInstructions(input) {
  if (!fields(input, ["schema", "cases"]) || ![INSTRUCTIONS_SCHEMA, SOURCE_SCHEMA].includes(input.schema) ||
      !Array.isArray(input.cases) || !input.cases.length || input.cases.length > MAX_CASES)
    throw Error("INVALID_INSTRUCTIONS_FILE");
  const seen = new Set();
  input.cases.forEach((item, index) => {
    const bad = field => { throw Error(`INVALID_INSTRUCTION case ${index + 1}: ${field}`); };
    const names = ["reference", "hash", "destination", "asset", "value", "destinationTag"];
    if (input.schema === SOURCE_SCHEMA) names.push("source");
    if (!fields(item, names)) bad("fields");
    if (input.schema === SOURCE_SCHEMA && (typeof item.source !== "string" || !ADDRESS.test(item.source)))
      bad("source");
    const {reference, hash, destination, asset, value, destinationTag:tag} = item;
    if (typeof reference !== "string" || !REFERENCE.test(reference) || seen.has(reference)) bad("reference");
    seen.add(reference);
    if (typeof hash !== "string" || !HEX64.test(hash)) bad("hash");
    if (typeof destination !== "string" || !ADDRESS.test(destination)) bad("destination");
    if (tag !== null && (!Number.isInteger(tag) || tag < 0 || tag > 0xffffffff)) bad("destinationTag");
    if (asset === null) {
      if (!validDrops(value)) bad("value");
      return;
    }
    if (!fields(asset, ["issuer", "currency"]) || typeof asset.issuer !== "string" || !ADDRESS.test(asset.issuer) ||
        !issuedCurrency(asset.currency)) bad("asset");
    if (!validIssuedValue(value)) bad("value");
  });
  return input.cases;
}

/** Every way the delivered payment differs from the instruction. Empty means it matches. */
export function differences(wanted, tx) {
  if (tx.disposition !== "SUCCESS") return ["PAYMENT_FAILED"];
  if (!tx.paymentDestination) return ["NOT_A_PAYMENT"];
  const found = [];
  if (Object.hasOwn(wanted, "source") && wanted.source !== tx.paymentSource) found.push("SOURCE_DIFFERS");
  if (tx.paymentDestination !== wanted.destination) found.push("RECIPIENT_DIFFERS");
  if (tx.paymentDestinationTag !== wanted.destinationTag) found.push("DESTINATION_TAG_DIFFERS");
  const unit = wanted.asset === null ? "drops" : "issued";
  if (!same(tx.paymentAsset, wanted.asset) || tx.deliveredAmount?.unit !== unit) found.push("ASSET_DIFFERS");
  else if (tx.deliveredAmount.value !== wanted.value) found.push("AMOUNT_DIFFERS");
  return found;
}

/** The outcome that the evidence supports, recomputed by the customer. */
export function decide(wanted, tx, repeated) {
  if (tx === null) return {outcome:"UNKNOWN", reasonCodes:["LEDGER_EVIDENCE_UNAVAILABLE"]};
  if (Object.hasOwn(wanted, "source") && tx.paymentDestination &&
      (typeof tx.paymentSource !== "string" || !ADDRESS.test(tx.paymentSource)))
    return {outcome:"UNKNOWN", reasonCodes:["SOURCE_UNAVAILABLE"]};
  const reasonCodes = differences(wanted, tx);
  if (repeated) reasonCodes.push("TRANSACTION_USED_BY_ANOTHER_CASE");
  return {outcome:reasonCodes.length ? "EXCEPTION" : "MATCH", reasonCodes};
}

export function repeatedHashes(cases) {
  const once = new Set(), twice = new Set();
  for (const {hash} of cases) (once.has(hash) ? twice : once).add(hash);
  return twice;
}

// Files that Windows and macOS add by themselves when a folder is opened. Never read.
const list = folder => readdirSync(folder)
  .filter(name => ![".DS_Store", "Thumbs.db", "desktop.ini"].includes(name)).sort();

function readRegular(path) {
  // lstat reports links on every system. NOFOLLOW also closes the gap where the platform has it.
  if (!lstatSync(path).isFile()) throw Error("NOT_A_REGULAR_FILE");
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > LIMIT) throw Error("FILE_REFUSED");
    return readFileSync(fd);
  } finally { closeSync(fd); }
}

export function readPublicKey(pem) {
  // createPublicKey would also accept a private key and derive from it.
  if (!/^-----BEGIN PUBLIC KEY-----\s[A-Za-z0-9+/=\s]+-----END PUBLIC KEY-----\s*$/.test(pem))
    throw Error("INVALID_PUBLIC_KEY");
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== "ed25519") throw Error("INVALID_PUBLIC_KEY");
  return key;
}
export const fingerprint = key => sha256(key.export({type:"spki", format:"der"}));

function observedByBoth(rows, providers) {
  if (!Array.isArray(rows) || rows.length !== 2) return false;
  const names = new Set();
  for (const row of rows) {
    if (row?.status !== "OBSERVED" || !Array.isArray(row.reasonCodes) || row.reasonCodes.length !== 0 ||
        typeof row.provider !== "string") return false;
    names.add(row.provider);
  }
  return names.size === 2 && providers.every(name => names.has(name));
}

// A valid signature alone does not establish consistency of the nested observations.
function consistentControls(c, tx) {
  const {destination:d, issuer:i, trustLine:l} = c.evidence ?? {};
  const root = "noshashi.xrpl.account-root.corroborated.v0";
  const providers = [...tx.evidenceSources].sort();
  const corroborated = row => row?.status === "CORROBORATED" &&
    (!Object.hasOwn(row, "sourceCount") || row.sourceCount === 2) &&
    row.independentlyAuthenticated === false && same(row.reasonCodes, []);
  const pinned = (row, schema) => row?.schema === schema && corroborated(row) &&
    Array.isArray(row.evidenceSources) && same([...row.evidenceSources].sort(), providers) &&
    observedByBoth(row.providerDiagnostics, providers) &&
    row.ledgerHash === tx.ledgerHash && row.ledgerIndex === tx.ledgerIndex;
  return corroborated(c) && c.schema === "noshashi.xrpl.payment-controls.research.v0" &&
    d?.sourceCount === 2 && i?.sourceCount === 2 &&
    pinned(d, root) && pinned(i, root) && pinned(l, "noshashi.xrpl.trustline.corroborated.v1") &&
    d.account === tx.paymentDestination && i.account === tx.paymentAsset.issuer &&
    l.holder === d.account && l.issuer === i.account && l.currency === tx.paymentAsset.currency &&
    d.requireDestinationTag === c.requireDestinationTag && d.depositAuth === c.destinationDepositAuth &&
    i.globalFreeze === c.issuerGlobalFreeze && i.requireAuth === c.issuerRequireAuth &&
    i.allowClawback === c.issuerAllowClawback && typeof l.trustLineAuthorized === "boolean" &&
    ["trustLineFrozen", "issuerDeepFrozen", "holderDeepFrozen", "trustLineAuthorized"]
      .every(key => l[key] === c[key]) &&
    c.issuerAuthorizationConditionMet === (!i.requireAuth || l.trustLineAuthorized);
}

function consistentPayment(tx) {
  const {paymentDestination, paymentDestinationTag:tag, paymentSource, deliveredAmount} = tx;
  if (paymentDestination === null)
    return tag === null && paymentSource == null && deliveredAmount === null;
  if (typeof paymentDestination !== "string" || !ADDRESS.test(paymentDestination)) return false;
  if (tag !== null && (!Number.isInteger(tag) || tag < 0 || tag > 0xffffffff)) return false;
  // Older receipts can omit the sender. Source-bound comparisons handle that as UNKNOWN.
  if (paymentSource != null && (typeof paymentSource !== "string" || !ADDRESS.test(paymentSource))) return false;
  return tx.disposition === "SUCCESS" ? deliveredAmount != null : deliveredAmount === null;
}

function evidence(record) {
  const {receipt} = record;
  if (receipt === null) return null;
  const tx = receipt?.evidence;
  // The outer signature does not turn the embedded digest into a signed receipt.
  if (!fields(receipt, ["schema", "evidence", "digestAlgorithm", "evidenceDigest",
        "signed", "independentlyAuthenticated", "disclaimer"]) ||
      receipt.signed !== false || receipt.independentlyAuthenticated !== false ||
      receipt.disclaimer !== "Digest checks local integrity only; no signer authentication or ledger consensus proof." ||
      !tx || typeof tx.resultCode !== "string" || !/^(tesSUCCESS|tec[A-Za-z0-9_]+)$/.test(tx.resultCode) ||
      !same(tx.reasonCodes, tx.resultCode === "tesSUCCESS" ? [] : [tx.resultCode]) ||
      !consistentPayment(tx) ||
      (tx.deliveredAmount !== null && !fields(tx.deliveredAmount, ["unit","value"])) ||
      (tx.paymentAsset === null && tx.deliveredAmount !== null &&
        (tx.deliveredAmount.unit !== "drops" || !validDrops(tx.deliveredAmount.value))) ||
      (tx.paymentAsset !== null && (!fields(tx.paymentAsset, ["issuer","currency"]) ||
        typeof tx.paymentAsset.issuer !== "string" || !ADDRESS.test(tx.paymentAsset.issuer) ||
        !issuedCurrency(tx.paymentAsset.currency) || tx.deliveredAmount?.unit !== "issued" ||
        !validIssuedValue(tx.deliveredAmount.value))) ||
      tx.disposition !== (tx.resultCode === "tesSUCCESS" ? "SUCCESS" : "FAILED") ||
      receipt.schema !== "noshashi.evidence-receipt.research.v0" || receipt.digestAlgorithm !== "sha256" ||
      receipt.evidenceDigest !== sha256(stable(tx)) || tx.schema !== "noshashi.autopsy.v1" ||
      tx.network !== "xrpl-mainnet" || tx.status !== "VERIFIED_FACT" || tx.validated !== true ||
      tx.simulated !== false || tx.provenance !== "two-rpc-providers" ||
      !Array.isArray(tx.evidenceSources) || new Set(tx.evidenceSources).size !== 2 ||
      typeof tx.ledgerHash !== "string" || !HEX64.test(tx.ledgerHash) || !Number.isSafeInteger(tx.ledgerIndex) || tx.ledgerIndex <= 0 ||
      tx.hash !== record.instruction.hash) throw Error("INVALID_RECEIPT");
  return tx;
}

/** Throws a short code on the first problem. Returns verified facts only. */
export function verifyDelivery(folder, instructions, publicKeyPem, expectedFingerprint) {
  const wanted = readInstructions(instructions);
  const key = readPublicKey(publicKeyPem), keyId = fingerprint(key);
  if (typeof expectedFingerprint !== "string" ||
      expectedFingerprint.replace(/[\s:]/g, "").toLowerCase() !== keyId) throw Error("FINGERPRINT_MISMATCH");
  const bytes = readRegular(join(folder, "manifest.json"));
  const signature = readRegular(join(folder, "manifest.sig")).toString("utf8");
  // Exact form only: a changed signature file is refused even if it decodes the same.
  if (!/^[A-Za-z0-9_-]{86}\n$/.test(signature) ||
      Buffer.from(signature, "base64url").toString("base64url") + "\n" !== signature ||
      !verify(null, signedBytes(bytes), key, Buffer.from(signature, "base64url"))) throw Error("SIGNATURE_INVALID");

  const manifest = parsePilotJson(bytes);
  if (!fields(manifest, ["schema", "deliveryId", "createdAt", "keyId", "providers", "cases", "verdict", "authorizationGranted"]) ||
      manifest.schema !== MANIFEST_SCHEMA || manifest.keyId !== keyId || manifest.verdict !== "HOLD" ||
      manifest.authorizationGranted !== false || !/^[0-9a-f]{32}$/.test(manifest.deliveryId) ||
      !Number.isFinite(Date.parse(manifest.createdAt)) || !Array.isArray(manifest.cases)) throw Error("INVALID_MANIFEST");
  // Check even when no transaction was available for comparison.
  if (!same(manifest.providers, ["InFTF", "Ripple"]) &&
      !same(manifest.providers, ["InFTF", "Honeycluster"])) throw Error("PROVIDERS_DIFFER");
  if (manifest.cases.length !== wanted.length) throw Error("CASE_COUNT_DIFFERS");

  const names = wanted.map((_, index) => caseFile(index));
  if (!same(list(folder), ["cases", "manifest.json", "manifest.sig"]) ||
      !lstatSync(join(folder, "cases")).isDirectory() ||
      !same(list(join(folder, "cases")), names)) throw Error("UNEXPECTED_OR_MISSING_FILE");

  const repeated = repeatedHashes(wanted);
  const cases = wanted.map((instruction, index) => {
    const listed = manifest.cases[index], raw = readRegular(join(folder, "cases", names[index]));
    if (!fields(listed, ["reference", "outcome", "sha256"]) || listed.sha256 !== sha256(raw))
      throw Error("CASE_FILE_CHANGED");
    const record = parsePilotJson(raw);
    if (!fields(record, ["schema", "deliveryId", "instruction", "outcome", "reasonCodes", "receipt",
      "controlStatus", "controls", "verdict", "authorizationGranted"]) || record.schema !== CASE_SCHEMA ||
        record.deliveryId !== manifest.deliveryId || record.verdict !== "HOLD" ||
        record.authorizationGranted !== false) throw Error("INVALID_CASE");
    if (!same(record.instruction, instruction) || listed.reference !== instruction.reference)
      throw Error("INSTRUCTION_DIFFERS");
    const tx = evidence(record);
    if (tx && !same([...tx.evidenceSources].sort(), [...manifest.providers].sort())) throw Error("PROVIDERS_DIFFER");
    const expected = decide(instruction, tx, repeated.has(instruction.hash));
    if (!same(expected, {outcome:record.outcome, reasonCodes:record.reasonCodes}) ||
        listed.outcome !== expected.outcome) throw Error("OUTCOME_NOT_SUPPORTED");
    const {controlStatus:status, controls} = record;
    const applies = !tx || Boolean(tx.paymentAsset && tx.paymentAsset.issuer !== tx.paymentDestination);
    if (!(applies ? ["CORROBORATED", "UNKNOWN"] : ["NOT_APPLICABLE"]).includes(status) ||
        (status === "CORROBORATED") !== (controls !== null) || (controls !== null &&
        (!tx || controls.status !== "CORROBORATED" || controls.ledgerHash !== tx.ledgerHash ||
         controls.ledgerIndex !== tx.ledgerIndex || controls.authorizationGranted !== false ||
         SETTINGS.some(name => typeof controls[name] !== "boolean") ||
         !consistentControls(controls, tx)))) throw Error("INVALID_CONTROLS");
    return {reference:instruction.reference, evidenceDigest:record.receipt?.evidenceDigest ?? null,
      sourceRequired:instructions.schema === SOURCE_SCHEMA, ...expected, controlStatus:status,
      trustLineAuthorized:controls?.trustLineAuthorized ?? null,
      issuerAuthorizationConditionMet:controls?.issuerAuthorizationConditionMet ?? null,
      settingsOn:SETTINGS.filter(name => controls?.[name] === true), ledgerIndex:tx?.ledgerIndex ?? null};
  });
  const count = outcome => cases.filter(c => c.outcome === outcome).length;
  return {status:"DELIVERY_VERIFIED", deliveryId:manifest.deliveryId, createdAt:manifest.createdAt, keyId,
    providers:manifest.providers, totals:{MATCH:count("MATCH"), EXCEPTION:count("EXCEPTION"), UNKNOWN:count("UNKNOWN")},
    cases, authorizationGranted:false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 4)
      throw Error("Usage: node pilot-verify.mjs DELIVERY_FOLDER INSTRUCTIONS.json PUBLIC_KEY.pem FINGERPRINT");
    const [folder, instructions, key, expected] = args;
    const result = verifyDelivery(folder, parsePilotJson(readFileSync(instructions)), readFileSync(key, "utf8"), expected);
    console.log(JSON.stringify(result, null, 2));
    console.log("\nThe signature, files and results check out against your instructions." +
      "\nThis does not approve any payment, and it does not query the ledger again.");
  } catch (error) {
    console.error("DELIVERY REFUSED: " + (error.code ?? error.message));
    process.exitCode = 1;
  }
}

// Verify a supplied history under one independently trusted key before comparing hashes.
export function verifyDeliveryHistory(entries, publicKeyPem, expectedFingerprint) {
  if (!Array.isArray(entries) || entries.length < 2) throw Error("HISTORY_REQUIRED");
  const seen = new Set(), repeated = new Set();
  for (const {folder, instructions} of entries) {
    verifyDelivery(folder, instructions, publicKeyPem, expectedFingerprint);
    for (const {hash} of instructions.cases) {
      if (seen.has(hash)) repeated.add(hash);
      seen.add(hash);
    }
  }
  return {status:repeated.size ? "EXCEPTION" : "NO_REPEAT_IN_SUPPLIED_HISTORY",
    repeatedHashes:[...repeated].sort(), authorizationGranted:false};
}
