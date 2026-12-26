#!/usr/bin/env node
// Offline, caller-supplied evidence only. Nothing is fetched, stored or executed.
import { openSync, closeSync, readSync, fstatSync, writeFileSync, constants } from "node:fs";
import { createHash, timingSafeEqual } from "node:crypto";
// Same AccountID checksum validation as api/_lib/classic-address.js.
const ALPHABET='rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';
function isValidClassicAddress(value) {
  if(typeof value!=='string'||value.length<25||value.length>35||value[0]!=='r')return false;
  let n=0n;
  for(const c of value){const i=ALPHABET.indexOf(c);if(i<0)return false;n=n*58n+BigInt(i);}
  const bytes=[];while(n>0n){bytes.unshift(Number(n&255n));n>>=8n;}
  let zeros=0;while(value[zeros]===ALPHABET[0])zeros++;
  const decoded=Buffer.from([...Array(zeros).fill(0),...bytes]);
  if(decoded.length!==25||decoded[0]!==0)return false;
  const hash=createHash('sha256').update(createHash('sha256').update(decoded.subarray(0,21)).digest()).digest();
  return timingSafeEqual(decoded.subarray(21),hash.subarray(0,4));
}


const SCALE = 100000000n;
const LIMIT = 2 * 1024 * 1024;
const id = (v) => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(v);
function requireValue(ok, message) { if (!ok) throw Error(message); }
const decimal = (s) => {
  requireValue(typeof s === "string" && /^(0|[1-9]\d{0,15})(\.\d{1,8})?$/.test(s), "Use bounded nonnegative decimal strings (up to eight fractional digits).");
  const [whole, fraction = ""] = s.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(8, "0"));
};
const display = (x) => {
  const text = x.toString().padStart(9, "0");
  return text.slice(0, -8) + (text.slice(-8).replace(/0+$/, "") ? "." + text.slice(-8).replace(/0+$/, "") : "");
};
const bps = (a, b) => b > 0n ? String(a * 10000n / b) : null;
function array(v, max) { requireValue(Array.isArray(v) && v.length <= max, "Invalid or oversized list."); return v; }
function object(v) { requireValue(v && typeof v === "object" && !Array.isArray(v), "Expected an object."); return v; }
function at(v) {
  requireValue(typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/.test(v) &&
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v, "Use an exact UTC timestamp (YYYY-MM-DDTHH:mm:ss.000Z).");
  return v;
}
function bound(v, cutoff) {
  object(v);
  requireValue(at(v.as_of) === cutoff && id(v.evidence_id), "Evidence cutoff or identifier missing/mismatched.");
  return v;
}
function assetKey(a) {
  object(a);
  requireValue(typeof a.currency === "string" && /^(?:[A-Z0-9]{3}|[A-F0-9]{40})$/.test(a.currency) &&
    a.currency !== "XRP" && typeof a.issuer === "string" && isValidClassicAddress(a.issuer), "Issued asset must have exact currency and classic issuer.");
  return a.currency + ":" + a.issuer;
}
function evaluate(row, cutoff) {
  const key = assetKey(row.asset);
  const position = bound(row.position, cutoff);
  const units = decimal(position.units);
  const price = row.reference ? decimal(bound(row.reference, cutoff).xrp_per_unit) : null;
  requireValue(price === null || price > 0n, "Reference price must be positive.");
  let book = null;
  if (row.book !== undefined) {
    const b = bound(row.book, cutoff);
    const floor = decimal(b.min_xrp_per_unit);
    requireValue(floor > 0n, "Minimum execution price must be stated and positive.");
    const seen = new Set();
    const bids = array(b.bids, 500).map((bid) => {
      object(bid);
      requireValue(id(bid.offer_id) && !seen.has(bid.offer_id), "Missing or repeated offer identifier.");
      seen.add(bid.offer_id);
      const p = decimal(bid.xrp_per_unit), funded = decimal(bid.funded_units), listed = decimal(bid.listed_units);
      requireValue(p > 0n && funded <= listed, "Invalid bid price or funded quantity.");
      return { p, funded };
    }).filter((b) => b.p >= floor).sort((a,b) => a.p === b.p ? 0 : a.p > b.p ? -1 : 1);
    // No pool/other venue summed, nor guaranteed funding/settlement. Caller attests
    // that the supplied funded quantities were deduplicated across shared balances.
    if (b.shared_funding_deduplicated !== true || b.frozen !== false) {
      book = { state: "INSUFFICIENT_EVIDENCE", reason: "Shared funding or freeze status not established as usable." };
    } else {
      let left = units, total = 0n;
      for (const bid of bids) { const take = left < bid.funded ? left : bid.funded; total += take * bid.p; left -= take; if (left === 0n) break; }
      book = { state: "CALLER_ASSERTED_BOOK_SCENARIO", filled_units: display(units-left), unfilled_units: display(left), gross_xrp_floor_8dp: display(total/SCALE), min_xrp_per_unit: display(floor) };
    }
  }
  let liability = null, concentration = null, reserve = null;
  if (row.liability !== undefined) {
    liability = decimal(bound(row.liability, cutoff).units);
  }
  if (row.holders !== undefined) {
    const h = bound(row.holders, cutoff);
    const seen = new Set();
    const values = array(h.rows, 10000).map((holder) => {
      object(holder); requireValue(id(holder.holder_ref) && !seen.has(holder.holder_ref), "Missing or duplicate holder reference.");
      seen.add(holder.holder_ref); return decimal(holder.units);
    }).sort((a,b) => a === b ? 0 : a > b ? -1 : 1);
    const total = values.reduce((a,b)=>a+b,0n);
    concentration = { state: "INSUFFICIENT_EVIDENCE", observed_units: display(total) };
    if (h.complete === true && liability !== null && liability > 0n && total === liability) {
      concentration = { state: "CALLER_ASSERTED_RECONCILED_DISTRIBUTION", observed_units: display(total),
        top_1_bps_floor: bps(values[0] ?? 0n,total), top_5_bps_floor: bps(values.slice(0,5).reduce((a,b)=>a+b,0n),total),
        top_10_bps_floor: bps(values.slice(0,10).reduce((a,b)=>a+b,0n),total),
        hhi_0_10000_floor: String(values.reduce((a,b)=>a+b*b,0n)*10000n/(total*total)) };
    }
  }
  if (row.reserve !== undefined) {
    const r = bound(row.reserve, cutoff);
    const amount = decimal(r.declared_reserve_units);
    const nominalLiability = decimal(r.declared_nominal_liability_units);
    reserve = { state: "INSUFFICIENT_EVIDENCE" };
    // The operator must link the liability quantity and the same declared
    // denomination; no conversion, custody authentication, or backing verdict.
    if (liability !== null && liability > 0n && nominalLiability === liability &&
        r.liability_evidence_id === row.liability.evidence_id &&
        id(r.denomination) && r.denomination === r.liability_denomination && r.denomination === row.liability.denomination &&
        r.same_unit_basis_attested === true) {
      reserve = { state: "CALLER_ASSERTED_NOMINAL_COMPARISON", denomination: r.denomination,
        declared_reserve_units: display(amount), declared_liability_units: display(liability), nominal_ratio_bps_floor: bps(amount, liability) };
    }
  }
  return { asset: key, position_units: display(units), reference_mark_xrp_floor_8dp: price === null ? null : display(units*price/SCALE), book, liability_units: liability === null ? null : display(liability), concentration, reserve };
}

function run() {
  const args = process.argv.slice(2);
  requireValue(args.length === 2 || args.length === 4, "Usage: noshashi-treasury-evaluation.mjs --input file [--output file]");
  requireValue(args[0] === "--input" && (args.length === 2 || args[2] === "--output"), "Invalid arguments.");
  const fd = openSync(args[1], constants.O_RDONLY | constants.O_NONBLOCK);
  let raw;
  try {
    const stat = fstatSync(fd);
    requireValue(stat.isFile() && stat.size <= LIMIT, "Input must be a regular file no larger than 2 MiB.");
    const bytes = Buffer.alloc(LIMIT + 1);
    let length = 0, n;
    while (length < bytes.length && (n = readSync(fd, bytes, length, bytes.length-length, null)) > 0) length += n;
    requireValue(length <= LIMIT && length === stat.size, "Input exceeds limit or changed during read.");
    raw = bytes.subarray(0,length);
  } finally { closeSync(fd); }
  const input = object(JSON.parse(raw.toString("utf8")));
  requireValue(input.schema === "noshashi.treasury-evaluation.v1" && input.mode === "caller-supplied", "Unsupported schema/mode.");
  const cutoff = at(input.as_of), seen = new Set();
  const rows = array(input.assets, 25).map((row) => {
    const result = evaluate(object(row), cutoff);
    requireValue(!seen.has(result.asset), "Repeated asset snapshot.");
    seen.add(result.asset); return result;
  });
  requireValue(rows.length > 0, "Supply at least one asset.");
  const out = JSON.stringify({ schema: "noshashi.treasury-evaluation-result.v1", as_of: cutoff, input_sha256: createHash("sha256").update(raw).digest("hex"), assets: rows,
    limitations: ["Unverified caller-supplied evidence only; the digest identifies exact input bytes, not source authenticity or consensus.",
      "No portfolio allocation recommendation, backing/collateral assurance, trade execution, redemption or prediction.",
      "Book scenario uses supplied, asserted deduplicated funded bids at the stated floor; excludes fees, AMMs, replenishment and live market changes.",
      "Nominal reserve comparison is not proof of actual reserves, custody, valuation, ownership or legal redemption rights."] }, null, 2) + "\n";
  if (args.length === 4) writeFileSync(args[3], out, { flag: "wx", mode: 0o600 }); else process.stdout.write(out);
}
try { run(); } catch (e) { console.error(e instanceof SyntaxError ? "Invalid JSON input." : e.message); process.exitCode = 1; }
