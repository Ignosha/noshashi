#!/usr/bin/env node
// Historical payment review: the deliverable behind the $1,250 pilot.
//
//   node scripts/historical-review.mjs review-input.json [--statement camt053.xml …] > review.json
//
// Input: a JSON array of { "transaction_hash": "…", "expectation": { … } },
// the same expectation the settlement-check API accepts. An entry with
// "network": "stellar" is read from Horizon instead and uses the Stellar
// expectation (see docs/HISTORICAL_REVIEW.md), with an optional
// "operation_id". At most 20
// entries, the number the pilot terms cover. Each hash is read from public
// XRPL mainnet nodes (only the hash is sent, never invoice fields), checked
// with the same rules as POST /api/settlement-check, then summarised by
// asset with api/_lib/exposure-summary.js. The output carries a canonical
// SHA-256 receipt that the Console's Receipt check can recompute.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { rippleRpcWithSource } from '../api/_lib/authority.js';
import { evaluateSettlement, unresolvedSettlement, validateExpectation, HASH } from '../api/_lib/settlement-exceptions.js';
import { exposureSummary } from '../api/_lib/exposure-summary.js';
import { horizonGet } from '../api/_lib/stellar.js';
import { evaluateStellarSettlement, unresolvedStellarSettlement, validateStellarExpectation } from '../api/_lib/stellar-settlement.js';
import { receiptFor, canonical } from '../api/_lib/asset-risk-receipt.js';
import { parseCamt053 } from '../api/_lib/camt053.js';
import { matchStatements, validateStatementLeg } from '../api/_lib/statement-match.js';

export const SCHEMA = 'noshashi.historical-review.v1';
export const MAX_PAYMENTS = 20;
const RECEIPT_METHOD = 'SHA-256 of canonical JSON (keys sorted, undefined dropped) of this document without the receipt field';

export function parseInput(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('Input must be a non-empty JSON array');
  if (entries.length > MAX_PAYMENTS) throw new Error(`A review covers at most ${MAX_PAYMENTS} payments`);
  return entries.map((e, i) => {
    const network = e?.network ?? 'xrpl';
    if (network !== 'xrpl' && network !== 'stellar') throw new Error(`Entry ${i + 1}: network must be xrpl or stellar`);
    if (typeof e?.transaction_hash !== 'string' || !HASH.test(e.transaction_hash)) throw new Error(`Entry ${i + 1}: a 64-character transaction hash is required`);
    if (e.operation_id !== undefined && (network !== 'stellar' || typeof e.operation_id !== 'string' || !/^\d{1,20}$/.test(e.operation_id))) throw new Error(`Entry ${i + 1}: operation_id is a Stellar operation ID string`);
    try {
      const leg = e.statement === undefined ? {} : { statement: validateStatementLeg(e.statement) };
      return network === 'stellar'
        ? { network, transaction_hash: e.transaction_hash.toLowerCase(), expectation: validateStellarExpectation(e.expectation), operation_id: e.operation_id, ...leg }
        : { network, transaction_hash: e.transaction_hash.toUpperCase(), expectation: validateExpectation(e.expectation), ...leg };
    } catch (error) { throw new Error(`Entry ${i + 1}: ${error.message}`); }
  });
}

// Each reader resolves to { result, endpoint } or throws. A txnNotFound
// (XRPL) or notFound (Horizon) code is recorded as missing evidence.
export const readers = {
  xrpl: hash => rippleRpcWithSource('tx', { transaction: hash, binary: false }, 6000),
  stellar: async hash => {
    const [transaction, ops] = await Promise.all([horizonGet(`/transactions/${hash}`), horizonGet(`/transactions/${hash}/operations?limit=200`)]);
    return { result: { transaction, operations: ops?._embedded?.records ?? null }, endpoint: 'https://horizon.stellar.org' };
  },
};

// `statements` are parsed camt.053 files (parseCamt053). An entry with a
// `statement` leg is matched against them; the leg is the buyer's
// assertion of what their bank statement should show for that payment.
export async function review(entries, read = readers, now = () => new Date(), statements = []) {
  const inputs = parseInput(entries);
  const withLegs = inputs.filter(i => i.statement);
  if (withLegs.length && !statements.length) throw new Error('Entries carry statement legs but no statement file was given');
  if (statements.length && !withLegs.length) throw new Error('A statement file was given but no entry carries a statement leg');
  const payments = [];
  for (const input of inputs) {
    const stellar = input.network === 'stellar';
    let report, source = null, evidence_sha256 = null;
    try {
      const r = await read[input.network](input.transaction_hash);
      source = r.endpoint;
      evidence_sha256 = createHash('sha256').update(canonical(r.result)).digest('hex');
      report = stellar
        ? evaluateStellarSettlement(input.expectation, r.result, input.transaction_hash, input.operation_id)
        : evaluateSettlement(input.expectation, r.result, input.transaction_hash);
    } catch (error) {
      const missing = error?.code === 'txnNotFound' || error?.code === 'notFound';
      const code = missing ? (stellar ? 'TRANSACTION_NOT_FOUND_ON_HORIZON' : 'TRANSACTION_NOT_FOUND_ON_QUERIED_NODE') : 'LEDGER_EVIDENCE_UNAVAILABLE';
      report = stellar ? unresolvedStellarSettlement(input.expectation, input.transaction_hash, code) : unresolvedSettlement(input.expectation, input.transaction_hash, code);
    }
    payments.push({ ...report, source, evidence_sha256 });
  }
  const body = {
    schema: SCHEMA,
    networks: [...new Set(inputs.map(i => i.network === 'stellar' ? 'Stellar Pubnet' : 'XRPL Mainnet'))].sort(),
    observed_at: now().toISOString(),
    summary: exposureSummary(payments),
    payments,
    ...(statements.length ? { statement_match: matchStatements(withLegs.map(i => ({ invoice_id: i.expectation.invoice_id, transaction_hash: i.transaction_hash, leg: i.statement })), statements) } : {}),
    limitation: 'Expectations are the buyer\'s own assertions; observed fields come from one public XRPL node or Horizon per payment. A match does not establish business authorization, legal settlement or compliance. Receipt is a hash, not a digital signature.',
  };
  return { ...body, receipt: { algorithm: 'SHA-256', method: RECEIPT_METHOD, digest: await receiptFor(body) } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [path, ...rest] = process.argv.slice(2);
  const files = [];
  for (let i = 0; i < rest.length; i += 2) {
    if (rest[i] !== '--statement' || !rest[i + 1]) { console.error('Usage: node scripts/historical-review.mjs <input.json> [--statement <camt053.xml> …]'); process.exit(2); }
    files.push(rest[i + 1]);
  }
  if (!path) { console.error('Usage: node scripts/historical-review.mjs <input.json> [--statement <camt053.xml> …]'); process.exit(2); }
  try {
    const statements = [];
    for (const f of files) statements.push(parseCamt053(await readFile(f, 'utf8')));
    const out = await review(JSON.parse(await readFile(path, 'utf8')), readers, () => new Date(), statements);
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  } catch (error) { console.error(error.message); process.exit(1); }
}
