/**
 * Reviews a customer's payment instructions and writes one signed delivery.
 * Read-only on the ledger. No hosting, and no result ever authorizes a payment.
 *
 *   node scripts/pilot-delivery.mjs INSTRUCTIONS.json KEY_FOLDER NEW_DELIVERY_FOLDER [standard|ripple]
 */
import { createPublicKey, randomBytes, sign } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { RIPPLE_RPC, UPSTREAMS, corroborateAutopsy } from "./autopsy-gateway.mjs";
import { createEvidenceReceipt } from "./evidence-receipt.mjs";
import { matchesDelivery } from "./institutional-case-review.mjs";
import { askPassphrase, decryptKey, refuseGitFolder } from "./pilot-key.mjs";
import { CASE_SCHEMA, MANIFEST_SCHEMA, caseFile, decide, fingerprint, readInstructions, repeatedHashes, sha256, signedBytes, parsePilotJson, verifyDelivery } from "./pilot-verify.mjs";
import { lookupPinnedAccountRoot } from "./xrpl-account-root-lookup.mjs";
import { lookupPinnedPaymentControls } from "./xrpl-payment-controls.mjs";
import { lookupPinnedTrustLine } from "./xrpl-trustline-lookup.mjs";

const profile = servers => Object.freeze(servers.map(({name, url}) => Object.freeze({name, url})));
export const PROVIDERS = Object.freeze({standard:profile(UPSTREAMS), ripple:profile([UPSTREAMS[0], RIPPLE_RPC])});
const pauseFor = ms => new Promise(resolve => setTimeout(resolve, ms));

async function attempt(run, good, pause) {
  let result = null;
  for (let n = 0; n < 3; n++) {
    if (n) await pauseFor(pause * n);
    result = await run().catch(() => null);
    if (good(result)) return result;
  }
  return null;
}

async function reviewCase(instruction, repeated, {servers, fetchFn, pause}) {
  const tx = await attempt(() => corroborateAutopsy(instruction.hash, {servers, fetchFn}),
    r => r?.status === "VERIFIED_FACT", pause);
  const receipt = tx && createEvidenceReceipt(tx);
  const decision = decide(instruction, tx, repeated);
  // Two separately written comparisons must agree before anything is called a match.
  const {destination, asset, value, destinationTag} = instruction;
  const agreed = tx !== null && (!Object.hasOwn(instruction, "source") ||
    tx.paymentSource === instruction.source) && matchesDelivery({asset, value, destinationTag}, tx,
    {destination, destinationTagRequired:false}, {destinationTagRequired:false});
  if (tx && agreed !== decision.reasonCodes.every(code => code === "TRANSACTION_USED_BY_ANOTHER_CASE"))
    throw Error("COMPARISONS_DISAGREE: " + instruction.reference);
  let controlStatus = "NOT_APPLICABLE", controls = null;
  // XRP has no issuer, and a token returned to its issuer has no recipient trust line.
  if (tx?.paymentAsset && tx.paymentAsset.issuer !== tx.paymentDestination) {
    controls = await attempt(() => lookupPinnedPaymentControls({issuer:tx.paymentAsset.issuer,
      destination:tx.paymentDestination, currency:tx.paymentAsset.currency, ledgerHash:tx.ledgerHash}, {
      lookup:request => lookupPinnedAccountRoot(request, {servers, fetchFn}),
      trustLineLookup:request => lookupPinnedTrustLine(request, {servers, fetchFn}),
    }), r => r?.status === "CORROBORATED" && r.ledgerIndex === tx.ledgerIndex, pause);
    controlStatus = controls ? "CORROBORATED" : "UNKNOWN";
  } else if (!tx) controlStatus = "UNKNOWN";
  return {instruction, ...decision, receipt, controlStatus, controls};
}

export async function buildDelivery(folder, instructions, privateKey,
    {servers = PROVIDERS.standard, fetchFn = fetch, pause = 2000} = {}) {
  refuseGitFolder(folder);
  const selected = Object.values(PROVIDERS).find(pair => Array.isArray(servers) &&
    servers.length === pair.length && pair.every(({name, url}, index) =>
      servers[index]?.name === name && servers[index]?.url === url));
  if (!selected) throw Error("INVALID_PROVIDER_PROFILE");
  servers = selected;
  // Keep validation, all lookup waves, signing and self-verification on one batch.
  instructions = structuredClone(instructions);
  const cases = readInstructions(instructions), repeated = repeatedHashes(cases);
  const publicKey = createPublicKey(privateKey), deliveryId = randomBytes(16).toString("hex");
  const reviewed = [];
  for (let n = 0; n < cases.length; n += 2) // Two at a time stays within public limits.
    reviewed.push(...await Promise.all(cases.slice(n, n + 2).map(item =>
      reviewCase(item, repeated.has(item.hash), {servers, fetchFn, pause}))));
  const files = reviewed.map(result => Buffer.from(JSON.stringify({schema:CASE_SCHEMA, deliveryId, ...result,
    verdict:"HOLD", authorizationGranted:false}, null, 2) + "\n"));
  const manifest = Buffer.from(JSON.stringify({schema:MANIFEST_SCHEMA, deliveryId, createdAt:new Date().toISOString(),
    keyId:fingerprint(publicKey), providers:servers.map(s => s.name),
    cases:reviewed.map((r, n) => ({reference:r.instruction.reference, outcome:r.outcome, sha256:sha256(files[n])})),
    verdict:"HOLD", authorizationGranted:false}, null, 2) + "\n");
  mkdirSync(folder, {mode:0o700}); // Fails if it exists, so nothing is overwritten.
  mkdirSync(join(folder, "cases"));
  files.forEach((bytes, n) => writeFileSync(join(folder, "cases", caseFile(n)), bytes, {flag:"wx"}));
  writeFileSync(join(folder, "manifest.json"), manifest, {flag:"wx"});
  writeFileSync(join(folder, "manifest.sig"), sign(null, signedBytes(manifest), privateKey).toString("base64url") + "\n", {flag:"wx"});
  // Run the customer's own check before anything is handed over.
  return verifyDelivery(folder, instructions, publicKey.export({type:"spki", format:"pem"}), fingerprint(publicKey));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [input, keyFolder, folder, profile = "standard", extra] = process.argv.slice(2);
    if (!folder || extra || !Object.hasOwn(PROVIDERS, profile))
      throw Error("Usage: node scripts/pilot-delivery.mjs INSTRUCTIONS.json KEY_FOLDER NEW_DELIVERY_FOLDER [standard|ripple]");
    refuseGitFolder(folder);
    const instructions = parsePilotJson(readFileSync(input));
    readInstructions(instructions);
    const encrypted = JSON.parse(readFileSync(join(keyFolder, "signing-key.encrypted.json"), "utf8"));
    const key = decryptKey(encrypted, await askPassphrase("Passphrase: "));
    const {deliveryId, keyId, totals} = await buildDelivery(folder, instructions, key, {servers:PROVIDERS[profile]});
    console.log(JSON.stringify({status:"SIGNED_AND_CHECKED", deliveryId, keyId, totals}, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
