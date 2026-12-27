#!/usr/bin/env node
// Local-only replay of operator-provided evidence. Never calls ledger or web APIs.
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { assembleBook, quotedVsFillable, DISCLOSURES } from "../api/_lib/book.js";
import { evidenceCsv } from "../api/_lib/report-export.js";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_BUCKETS = 288;
const MAX_SNAPSHOTS = 288;
const isSha = value => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const ADDRESS = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const CURRENCY = /^(?:[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}|[0-9a-f]{40})$/i;
const sha = value => createHash("sha256").update(value).digest("hex").toUpperCase();
const fail = message => { throw new Error(message); };
const instant = value => {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) fail("Use exact UTC timestamps");
  const t = Date.parse(value);
  if (!Number.isFinite(t) || new Date(t).toISOString() !== (value.includes(".") ? value : value.replace("Z", ".000Z"))) fail("Invalid UTC timestamp");
  return t;
};
function validAmount(value, currency, issuer, funded = false) {
  const xrp = currency === "XRP";
  if (xrp ? typeof value !== "string" || !/^\d+$/.test(value) :
    !value || typeof value !== "object" || value.currency !== currency || value.issuer !== issuer ||
      typeof value.value !== "string" || !/^\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(value.value)) return false;
  const n = Number(xrp ? value : value.value);
  return Number.isFinite(n) && (funded ? n >= 0 : n > 0);
}
function validateSide(rows, count, gets, pays, issuer) {
  if (!Array.isArray(rows) || count !== rows.length || rows.length > 100) fail("Missing or inconsistent offer coverage");
  for (const o of rows) {
    if (!o || !validAmount(o.TakerGets, gets, issuer) || !validAmount(o.TakerPays, pays, issuer) ||
      (Object.hasOwn(o, "taker_gets_funded") !== Object.hasOwn(o, "taker_pays_funded")) ||
      (o.taker_gets_funded !== undefined && !validAmount(o.taker_gets_funded, gets, issuer, true)) ||
      (o.taker_pays_funded !== undefined && !validAmount(o.taker_pays_funded, pays, issuer, true))) fail("Offer amount or market identity did not match");
  }
}

/** Replay the raw response already available through /api/book?format=raw.
 * Buckets measure supplied observations only, not availability of every ledger. */
export function replayArchive(input) {
  const { currency, issuer, from, to, cadence_minutes: cadence, snapshots } = input ?? {};
  if (typeof currency !== "string" || !CURRENCY.test(currency) || currency === "XRP" || currency !== currency.toUpperCase() ||
      typeof issuer !== "string" || !ADDRESS.test(issuer)) fail("Use an exact uppercase issued currency and classic issuer address");
  const start = instant(from), end = instant(to);
  if (!Number.isSafeInteger(cadence) || cadence < 5 || cadence > 1440) fail("Cadence must be 5–1440 integer minutes");
  const step = cadence * 60_000, count = (end - start) / step;
  if (!Number.isInteger(count) || count < 1 || count > MAX_BUCKETS) fail("Window must contain 1–288 whole cadence intervals");
  if (!Array.isArray(snapshots) || snapshots.length > MAX_SNAPSHOTS) fail("Supply at most 288 raw snapshots");
  const seen = new Map(), hashes = new Set(), buckets = Array.from({length:count}, (_,i)=>({from:new Date(start+i*step).toISOString(), to:new Date(start+(i+1)*step).toISOString(), observations:[]}));
  for (const entry of snapshots) {
    const { source, reply: r } = entry ?? {};
    if (typeof source !== "string" || !source.trim() || source.length > 200) fail("Supply a bounded operator-declared source label");
    if (!r || r.currency !== currency || r.issuer !== issuer || !Number.isSafeInteger(r.ledger_index) || r.ledger_index < 32570 || !isSha(r.ledger_hash) || r.levels_requested !== 100) fail("Snapshot market or ledger provenance is invalid");
    const t = instant(r.close_time);
    if (t < start || t >= end) fail("Snapshot outside the requested UTC window");
    validateSide(r.bids, r.offers_read?.bids, "XRP", currency, issuer);
    validateSide(r.asks, r.offers_read?.asks, currency, "XRP", issuer);
    const digest = sha(JSON.stringify(r)), ledgerHash = r.ledger_hash.toUpperCase();
    if (seen.has(r.ledger_index)) {
      if (seen.get(r.ledger_index).digest !== digest) fail("Conflicting snapshots for the same ledger");
      continue;
    }
    if (hashes.has(ledgerHash)) fail("Same ledger hash asserted for distinct indexes");
    hashes.add(ledgerHash); seen.set(r.ledger_index, {digest, t});
    const book = assembleBook(r.bids, r.asks, r.ledger_index), depth = quotedVsFillable(book);
    const metrics = [book.mid, book.referenceBid, book.referenceAsk, depth.quotedBid, depth.quotedAsk, depth.fillableBid, depth.fillableAsk, depth.bidRatio, depth.askRatio];
    if (metrics.some(x => x !== undefined && !Number.isFinite(x)) ||
      [...book.bids,...book.asks].some(x => Object.values(x).some(v=>!Number.isFinite(v)))) fail("Computed depth exceeds numeric bounds");
    buckets[Math.floor((t-start)/step)].observations.push({
      ledger_index:r.ledger_index, ledger_hash:ledgerHash, close_time:r.close_time, source_label:source,
      snapshot_sha256:digest, offers_read:r.offers_read, reference_mid:book.mid ?? null,
      quoted:{bid:depth.quotedBid,ask:depth.quotedAsk}, fillable:{bid:depth.fillableBid,ask:depth.fillableAsk},
      fillable_ratio:{bid:depth.bidRatio ?? null,ask:depth.askRatio ?? null}, price_levels:{bids:book.bids,asks:book.asks},
    });
  }
  const ordered = [...seen.entries()].sort((a,b)=>a[0]-b[0]);
  if (ordered.some((r,i)=>i>0 && r[1].t<=ordered[i-1][1].t)) fail("Ledger indexes and close times conflict");
  let observed = 0;
  for (const b of buckets) {
    b.observations.sort((a,b)=>a.ledger_index-b.ledger_index);
    b.status = b.observations.length ? "SUPPLIED_OBSERVATION" : "NOT_OBSERVED";
    if (b.observations.length) observed++;
  }
  return {
    schema:"noshashi.offline-book-replay/1", currency, issuer, from, to, cadence_minutes:cadence,
    coverage:{expected_buckets:count, observed_buckets:observed, missing_buckets:count-observed, unique_snapshots:seen.size},
    buckets, input_sha256:sha(JSON.stringify(input)),
    limitations:["Operator supplied data only; source labels, network, ledger hashes and data rights have not been independently authenticated.",
      "Coverage means at least one supplied observation in a bucket, not every ledger or uninterrupted capture. Missing buckets are not zero depth. No interpolation.",
      "Supplied snapshots must come from authorized retained evidence, not an automated public-node crawler.", ...DISCLOSURES],
  };
}

/** Distinguish the builder's JSON.stringify(sources) fingerprint from the
 * delivered compact JSON array file's SHA-256. Require an external reference. */
export function verifyReport(raw, expected) {
  if (!isSha(expected)) fail("Supply the SHA-256 from a separately obtained report/reference");
  const parsed = JSON.parse(typeof raw === "string" ? raw : new TextDecoder("utf-8", {fatal:true}).decode(raw));
  const delivered = Array.isArray(parsed);
  const sources = delivered ? parsed : parsed?.sources;
  if (!Array.isArray(sources) || sources.length < 1 || sources.length > 64 ||
      sources.some(s => !s || typeof s.kind !== "string" || typeof s.subject !== "string" || typeof s.request !== "string" ||
        (s.error !== undefined ? typeof s.error !== "string" || !s.error || s.reply !== undefined : !s.reply || typeof s.reply !== "object" || Array.isArray(s.reply)))) fail("Invalid or ambiguous evidence sources");
  const actual = delivered ? sha(raw) : sha(JSON.stringify(sources));
  if (!delivered && (!isSha(parsed.sources_sha256) || parsed.sources_sha256.toUpperCase() !== actual)) fail("Builder's embedded evidence fingerprint did not match");
  if (actual !== expected.toUpperCase()) fail("Evidence fingerprint did not match independently supplied reference");
  return {
    verdict:"EVIDENCE_DIGEST_MATCH", fingerprint:actual, fingerprint_scope:delivered ? "exact-delivered-file-bytes" : "JSON.stringify(sources)-only",
    source_count:sources.length, failed_source_count:sources.filter(s=>s.error).length,
    limitations:["Matching fingerprint does not certify source authenticity, ledger consensus, ownership, PDF integrity, report issuance, compliance or audit readiness.",
      "Builder fingerprint does not bind outer organization, scope or generation timestamp.", "CSV is a reproducible derivative of the fingerprinted evidence, not an independently signed report."],
    csv:evidenceCsv({sources, sources_sha256:actual}),
  };
}

async function boundedRead(path) {
  const metadata = await stat(path);
  if (!metadata.isFile() || metadata.size > MAX_BYTES) fail("Input must be a regular file of at most 8 MiB");
  const body = await readFile(path);
  if (body.length > MAX_BYTES) fail("Input exceeds size limit");
  return body;
}
export async function main(args) {
  const [command,input,third,fourth,...rest] = args;
  if (!input || rest.length || !["archive","report"].includes(command) || (command === "archive" && fourth) || (command === "report" && !third)) fail("Use archive INPUT [OUTPUT] or report INPUT REFERENCE_SHA256 [CSV_OUTPUT]");
  const raw = await boundedRead(input);
  if (command === "archive") {
    const report = replayArchive(JSON.parse(raw));
    const result = JSON.stringify(report,null,2)+"\n";
    if (third) await writeFile(third,result,{flag:"wx",mode:0o600}); else process.stdout.write(result);
  } else {
    const {csv,...result} = verifyReport(raw,third);
    if (fourth) await writeFile(fourth,csv,{flag:"wx",mode:0o600});
    process.stdout.write(JSON.stringify(result,null,2)+"\n");
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch(error=>{ console.error(error.message); process.exitCode=1; });
