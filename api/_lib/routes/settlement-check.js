import { commercialHistoryUnavailable } from "../ledger-provider.js";
import { rippleRpcWithSource } from '../authority.js';
import { clientKey, take } from '../rate-limit.js';
import { receiptFor } from '../asset-risk-receipt.js';
import { evaluateSettlement, unresolvedSettlement, validateExpectation, HASH } from '../settlement-exceptions.js';
import { triage } from '../deposit-triage.js';
import { reconcileCreditSnapshot, validateCreditSnapshot } from '../deposit-credit-evidence.js';

export const SCHEMA = 'noshashi.settlement-check.v2';
export const LIMITATION = 'A ledger match does not establish business authorization, legal settlement, compliance or independent consensus verification. The expectation is the caller\'s own assertion; only the observed fields come from the ledger, read from one configured ledger source, not independently corroborated. Receipt is a hash, not a digital signature.';
// The same canonical form as every other NOSHASHI receipt (and the Console's
// Receipt check): sorted-key JSON of the whole response, receipt removed.
const RECEIPT_METHOD = 'SHA-256 of canonical JSON (keys sorted, undefined dropped) of this response without the receipt field';

async function respond(res, report, routing, creditCount, snapshot) {
  const body = routing
    ? { schema: 'noshashi.deposit-triage-api.v1', ...report, recommendation: triage(report, creditCount),
      limitation: LIMITATION + ' Credit counts are caller-reported. Routing is advisory and does not confirm an account credit.' }
    : { schema: SCHEMA, ...report, limitation: LIMITATION };
  if (snapshot) {
    const { evidence, recommendation } = reconcileCreditSnapshot(report, snapshot, body.recommendation);
    body.recommendation = recommendation;
    body.credit_evidence = evidence;
    body.case_key = await receiptFor({
      network: report.network,
      transaction_hash: report.transaction_hash,
      invoice_id: report.expectation.invoice_id,
    });
    body.limitation += ' Credit evidence is buyer-supplied and is not independently retrieved. A case key is a correlation identifier.';
  }
  return res.status(200).json({ ...body, receipt: { algorithm: 'SHA-256', method: RECEIPT_METHOD, digest: await receiptFor(body) } });
}

async function check(req, res, routing) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST required' }); }
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return res.status(415).json({ error: 'JSON required' });
  const limit = take(`settlement:${clientKey(req)}`, { limit: 10 });
  if (!limit.ok) { res.setHeader('Retry-After', String(limit.retryAfter)); return res.status(429).json({ error: 'Please wait before checking again' }); }
  let input, creditCount, snapshot;
  try {
    if (Number(req.headers['content-length'] || 0) > 4096 || Buffer.byteLength(JSON.stringify(req.body) || '') > 4096) return res.status(413).json({ error: 'Request too large' });
    input = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!input || typeof input.transaction_hash !== 'string' || !HASH.test(input.transaction_hash)) throw new Error('A 64-character transaction hash is required');
    if (routing) {
      creditCount = input.credit_count;
      if (input.credit_snapshot !== undefined) {
        if (creditCount !== undefined) throw new Error('Supply credit_snapshot or credit_count, not both.');
        snapshot = validateCreditSnapshot(input.credit_snapshot, input.transaction_hash);
      }
      if (creditCount !== undefined && (!Number.isSafeInteger(creditCount) || creditCount < 0)) {
        throw new Error('credit_count must be a non-negative integer, or omitted if unknown.');
      }
    }
    input = { transaction_hash: input.transaction_hash.toUpperCase(), expectation: validateExpectation(input.expectation) };
  } catch (error) { return res.status(400).json({ error: error.message || 'Invalid request' }); }
  const context = () => ({ network: 'XRPL Mainnet', observed_at: new Date().toISOString() });
  let read;
  try {
    // Only the public hash goes to the node, never invoice fields.
    read = await rippleRpcWithSource('tx', { transaction: input.transaction_hash, binary: false }, 4000);
  } catch (error) {
    // A node without the hash is missing evidence, not a failed payment:
    // public nodes keep limited history. Record it as UNRESOLVED.
    if (commercialHistoryUnavailable(error)) return respond(res, { ...unresolvedSettlement(input.expectation, input.transaction_hash, 'HISTORY_UNAVAILABLE'), ...context(), source: null, evidence: null }, routing, creditCount, snapshot);
    if (error?.code === 'txnNotFound') return respond(res, { ...unresolvedSettlement(input.expectation, input.transaction_hash, 'TRANSACTION_NOT_FOUND_ON_QUERIED_NODE'), ...context(), source: null, evidence: null }, routing, creditCount, snapshot);
    return res.status(503).json({ status: 'UNRESOLVED', error: 'Ledger evidence unavailable. No payment match established; retry later.' });
  }
  let report;
  try { report = evaluateSettlement(input.expectation, read.result, input.transaction_hash); }
  catch { return res.status(503).json({ status: 'UNRESOLVED', error: 'Ledger evidence could not be evaluated. No payment match established.' }); }
  return respond(res, { ...report, ...context(), source: read.endpoint, evidence: read.result }, routing, creditCount, snapshot);
}

export default function handler(req, res) {
  return check(req, res, false);
}

export function depositTriage(req, res) {
  return check(req, res, true);
}
