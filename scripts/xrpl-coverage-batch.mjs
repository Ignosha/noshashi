/**
 * Read-only coverage batches over officially listed XRPL accounts.
 * Every row needs matching evidence from two separately operated providers at
 * one pinned validated ledger. Anything else stays UNKNOWN and never counts.
 * Provider agreement is not proof of consensus and never authorizes a payment.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isValidClassicAddress } from "ripple-address-codec";
import { UPSTREAMS } from "./autopsy-gateway.mjs";
import { canonicalEvidence } from "../supabase/functions/_shared/control-evidence-contract.mjs";
import { rpc } from "./xrpl-obligations.mjs";
import { corroboratePinnedAccountRoot } from "./xrpl-account-root-evidence.mjs";

export const SCHEMA = "noshashi.xrpl.coverage-batch.research.v0";
export const REGISTRY_URL = new URL("./fixtures/xrpl-commercial-accounts.json", import.meta.url);
const ripple = Object.freeze({name:"Ripple s2", url:"https://s2.ripple.com/"});
const tatum = Object.freeze({name:"Tatum", url:"https://ripple-mainnet.gateway.tatum.io"});
// The pair is chosen before the run. Disagreement is never retried elsewhere.
export const PROFILES = Object.freeze({
  ripple:Object.freeze([UPSTREAMS[0], ripple]),
  tatum:Object.freeze([UPSTREAMS[0], tatum]),
});
const HASH = /^[A-F0-9]{64}$/;
const DROPS = /^(0|[1-9]\d{0,17})$/;
const FLAGS = {requireDestinationTag:0x00020000, requireAuth:0x00040000, masterKeyDisabled:0x00100000,
  noFreeze:0x00200000, globalFreeze:0x00400000, depositAuth:0x01000000, allowClawback:0x80000000};
const digest = value => createHash("sha256").update(canonicalEvidence(value)).digest("hex");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Identity must come from an operator's own listing, not an on-ledger Domain. */
export function validateRegistry(registry) {
  if (!registry || typeof registry.sources !== "object" || !Array.isArray(registry.accounts))
    throw Error("INVALID_REGISTRY");
  const seen = new Set();
  for (const {account, operator, role, source} of registry.accounts) {
    const origin = Object.hasOwn(registry.sources, source ?? "") ? registry.sources[source] : null;
    if (!isValidClassicAddress(account) || seen.has(account) || !operator?.trim() ||
        !["issuer","operational","escrow"].includes(role) || origin?.operator !== operator ||
        !/^https:\/\//.test(origin.url ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(origin.retrieved ?? ""))
      throw Error("INVALID_REGISTRY");
    seen.add(account);
  }
  return registry.accounts;
}

function escrowTotal(result, account, pin) {
  if (result.account !== account || result.ledger_hash !== pin.ledgerHash ||
      result.ledger_index !== pin.ledgerIndex || result.marker !== undefined ||
      !Array.isArray(result.account_objects)) return null;
  let total = 0n;
  const ids = new Set();
  for (const item of result.account_objects) {
    if (item?.LedgerEntryType !== "Escrow" || typeof item.index !== "string" ||
        !HASH.test(item.index) || ids.has(item.index)) return null;
    ids.add(item.index);
    if (typeof item.Account !== "string") return null;
    if (item.Account !== account) continue; // Listed because it is the destination.
    if (typeof item.Amount !== "string" || !DROPS.test(item.Amount)) return null;
    total += BigInt(item.Amount);
  }
  return {drops:total.toString(), ids:[...ids].sort().join()};
}

async function observe(entry, pin, providers, fetchFn) {
  const query = {account:entry.account, ledger_hash:pin.ledgerHash};
  const replies = await Promise.all(providers.map(p => rpc(p, "account_info", query, fetchFn)));
  const control = corroboratePinnedAccountRoot(...replies, {account:entry.account, ledgerHash:pin.ledgerHash});
  if (control.status !== "CORROBORATED") return {reason:control.reasonCodes[0]};
  if (control.ledgerIndex !== pin.ledgerIndex) return {reason:"LEDGER_INDEX_CONFLICT"};
  const [a, b] = replies.map(reply => reply.account_data);
  if (typeof a.Balance !== "string" || !DROPS.test(a.Balance) ||
      !Number.isSafeInteger(a.OwnerCount) || a.OwnerCount < 0) return {reason:"METRIC_INVALID"};
  if (a.Balance !== b.Balance || a.OwnerCount !== b.OwnerCount) return {reason:"METRIC_DISAGREEMENT"};
  const metrics = {balanceDrops:a.Balance, ownerCount:a.OwnerCount};
  for (const [name, bit] of Object.entries(FLAGS)) metrics[name] = (a.Flags & bit) !== 0;
  if (entry.role === "escrow") {
    const [x, y] = (await Promise.all(providers.map(p => rpc(p, "account_objects",
      {...query, type:"escrow", limit:400}, fetchFn)))).map(r => escrowTotal(r, entry.account, pin));
    if (!x || !y) return {reason:"ESCROW_EVIDENCE_INCOMPLETE"};
    if (x.drops !== y.drops || x.ids !== y.ids) return {reason:"METRIC_DISAGREEMENT"};
    metrics.escrowedDrops = x.drops;
  }
  return {metrics};
}

/** One dated batch. hash is a pinned ledger, or undefined for the latest validated. */
export async function coverageBatch(registry, {hash, profile="ripple", accounts, fetchFn=fetch,
  pause=0, attempts=3, now=()=>new Date()} = {}) {
  const listed = validateRegistry(registry);
  if (!Object.hasOwn(PROFILES, profile)) throw Error("INVALID_PROFILE");
  if (hash !== undefined && !(typeof hash === "string" && HASH.test(hash))) throw Error("INVALID_LEDGER_HASH");
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 5) throw Error("INVALID_ATTEMPTS");
  const wanted = accounts === undefined ? null : new Set(accounts);
  if (wanted && [...wanted].some(a => !listed.some(e => e.account === a))) throw Error("ACCOUNT_NOT_LISTED");
  const providers = PROFILES[profile];
  const first = await rpc(providers[0], "ledger",
    hash === undefined ? {ledger_index:"validated"} : {ledger_hash:hash}, fetchFn);
  const pin = {ledgerHash:first.ledger_hash, ledgerIndex:first.ledger_index};
  if (hash !== undefined && pin.ledgerHash !== hash) throw Error("PIN_MISMATCH");
  const rows = [];
  for (const entry of listed.filter(e => !wanted || wanted.has(e.account))) {
    if (rows.length && pause) await wait(pause);
    let outcome;
    for (let n = 0; n < attempts; n++) {
      if (n && pause) await wait(pause * 2 ** n);
      try { outcome = await observe(entry, pin, providers, fetchFn); break; }
      // Only transport and RPC failures retry. An answered conflict stands.
      catch { outcome = {reason:"PROVIDER_UNAVAILABLE"}; }
    }
    rows.push({account:entry.account, operator:entry.operator, role:entry.role,
      status:outcome.metrics ? "CORROBORATED" : "UNKNOWN",
      reason:outcome.reason ?? null, metrics:outcome.metrics ?? null});
  }
  const verified = rows.filter(row => row.status === "CORROBORATED").length;
  const batch = {schema:SCHEMA, observedAt:now().toISOString(), ...pin,
    providers:providers.map(p => p.name), profile, authorizationGranted:false,
    status:rows.length && verified === rows.length ? "CORROBORATED" : verified ? "PARTIAL" : "UNKNOWN", rows};
  return {...batch, rowsDigest:rowsDigest(batch)};
}

function rowsDigest({ledgerHash, ledgerIndex, providers, rows}) {
  // Hash row digests, keeping each canonical input inside the shared size cap.
  return digest({ledgerHash, ledgerIndex, providers, rows:rows.map(digest)});
}

/** Union of distinct verified accounts. Counts are never summed across batches. */
export function uniqueCoverage(registry, batches) {
  const listed = new Map(validateRegistry(registry).map(entry => [entry.account, entry]));
  const verified = new Map();
  for (const batch of batches) {
    if (batch?.schema !== SCHEMA || !HASH.test(batch.ledgerHash ?? "") ||
        rowsDigest(batch) !== batch.rowsDigest) throw Error("BATCH_ALTERED");
    for (const row of batch.rows) {
      const entry = listed.get(row.account);
      if (row.status !== "CORROBORATED" || !row.metrics) continue;
      if (!entry || entry.operator !== row.operator || entry.role !== row.role) throw Error("BATCH_NOT_LISTED");
      verified.set(row.account, entry);
    }
  }
  const byOperator = {};
  for (const {operator} of verified.values()) byOperator[operator] = (byOperator[operator] ?? 0) + 1;
  return {listedAccounts:listed.size, verifiedAccounts:verified.size,
    operators:Object.keys(byOperator).length, byOperator,
    unknownAccounts:[...listed.keys()].filter(account => !verified.has(account)).sort()};
}

/** Re-read a recorded batch at its own ledger and compare every stored row. */
export async function replayBatch(registry, batch, options = {}) {
  uniqueCoverage(registry, [batch]);
  const again = await coverageBatch(registry, {...options, hash:batch.ledgerHash,
    accounts:batch.rows.map(row => row.account), profile:options.profile ?? batch.profile});
  const fresh = new Map(again.rows.map(row => [row.account, row]));
  const result = {matched:[], changed:[], unknown:[]};
  for (const row of batch.rows) {
    const other = fresh.get(row.account);
    const key = other?.status !== "CORROBORATED" || row.status !== "CORROBORATED" ? "unknown" :
      digest(other.metrics) === digest(row.metrics) ? "matched" : "changed";
    result[key].push(row.account);
  }
  return {status:result.changed.length ? "CHANGED" : result.unknown.length ? "UNKNOWN" : "MATCHED",
    ledgerHash:batch.ledgerHash, providers:again.providers, ...result};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  const registry = JSON.parse(readFileSync(REGISTRY_URL, "utf8"));
  const load = file => JSON.parse(readFileSync(file, "utf8"));
  const profile = process.env.NOSHASHI_COVERAGE_PROFILE;
  if (command === "run" && args[0]) {
    const batch = await coverageBatch(registry, {hash:args[1], pause:500, ...(profile ? {profile} : {})});
    writeFileSync(args[0], JSON.stringify(batch, null, 1) + "\n", {flag:"wx"}); // Never overwrite evidence.
    console.log(JSON.stringify({status:batch.status, ledgerIndex:batch.ledgerIndex,
      ...uniqueCoverage(registry, [batch])}, null, 2));
    if (batch.status !== "CORROBORATED") process.exitCode = 1;
  } else if (command === "coverage" && args.length) {
    console.log(JSON.stringify(uniqueCoverage(registry, args.map(load)), null, 2));
  } else if (command === "replay" && args[0]) {
    const result = await replayBatch(registry, load(args[0]), {pause:500, ...(profile ? {profile} : {})});
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== "MATCHED") process.exitCode = 1;
  } else {
    console.error("Usage: run OUT.json [LEDGER_HASH] | coverage BATCH.json... | replay BATCH.json");
    process.exitCode = 2;
  }
}
