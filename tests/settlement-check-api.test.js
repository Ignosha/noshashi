import { beforeEach, it, expect, vi } from 'vitest';
import { receiptFor } from '../api/_lib/asset-risk-receipt.js';
vi.mock('../api/_lib/authority.js', () => ({ rippleRpcWithSource: vi.fn() }));
vi.mock('../api/_lib/rate-limit.js', () => ({ clientKey: () => 'test', take: vi.fn(() => ({ ok: true })) }));
import { rippleRpcWithSource } from '../api/_lib/authority.js';
import { take } from '../api/_lib/rate-limit.js';
import handler, { depositTriage } from '../api/_lib/routes/settlement-check.js';
const hash = 'A'.repeat(64), destination = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh', sender = 'rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B';
const input = () => ({ transaction_hash: hash, expectation: { invoice_id: 'PRIVATE-TEST-REFERENCE', destination, expected_amount: '1', asset: { kind: 'xrp' } } });
const req = patch => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: input(), ...patch });
function res() { return { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; }
beforeEach(() => { vi.clearAllMocks(); take.mockReturnValue({ ok: true }); rippleRpcWithSource.mockResolvedValue({ endpoint: 'https://xrplcluster.com', result: { hash, ledger_index: 100, validated: true, TransactionType: 'Payment', Account: sender, Destination: destination, date: 849471042, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '1000000' } } }); });
it('passes only a hash to the node and issues a canonical receipt over the whole response', async () => {
  const response = res(); await handler(req(), response);
  expect(response.code).toBe(200); expect(response.body.status).toBe('MATCHED'); expect(response.body.schema).toBe('noshashi.settlement-check.v2');
  expect(rippleRpcWithSource).toHaveBeenCalledWith('tx', { transaction: hash, binary: false }, 4000);
  const { receipt, ...rest } = response.body;
  // The same canonical form the Console's Receipt check recomputes; the limitation is covered too.
  expect(receipt.digest).toBe(await receiptFor(rest));
  expect(receipt.method).toMatch(/canonical JSON/);
  expect(rest.limitation).toContain('not a digital signature'); expect(response.headers['Cache-Control']).toBe('no-store');
});
it('detects any change to the response, including the limitation and the caller assertion', async () => {
  const response = res(); await handler(req(), response);
  const { receipt, ...rest } = response.body;
  expect(await receiptFor({ ...rest, limitation: 'edited' })).not.toBe(receipt.digest);
  expect(await receiptFor({ ...rest, expectation: { ...rest.expectation, expected_amount: '2' } })).not.toBe(receipt.digest);
});
it('separates the caller assertion from ledger observations', async () => {
  const response = res(); await handler(req({ body: { ...input(), expectation: { ...input().expectation, source: destination } } }), response);
  const b = response.body;
  expect(b.provenance).toEqual({ asserted: 'caller', observed: 'validated_xrpl_transaction' });
  expect(b.expectation.source).toBe(destination);
  expect(b.observed.source).toBe(sender);
  expect(b.observed.ledger_close_time).toBe('2026-12-01T20:10:42.000Z');
  expect(b.checks.find(r => r.field === 'source')).toEqual({ field: 'source', asserted: destination, observed: sender, result: 'MISMATCH' });
  expect(b.checks.find(r => r.field === 'amount')).toEqual({ field: 'amount', asserted: '1', observed: '1.000000', result: 'MATCH' });
  expect(b.status).toBe('EXCEPTION'); expect(b.findings).toContain('SOURCE_MISMATCH');
});
it('records a hash the node does not hold as insufficient data, not a failed payment', async () => {
  rippleRpcWithSource.mockRejectedValue(Object.assign(new Error('Transaction not found.'), { code: 'txnNotFound' }));
  const response = res(); await handler(req(), response);
  expect(response.code).toBe(200);
  expect(response.body.status).toBe('UNRESOLVED');
  expect(response.body.findings).toEqual(['TRANSACTION_NOT_FOUND_ON_QUERIED_NODE']);
  expect(response.body.observed).toBe(null);
  expect(response.body.checks.every(r => ['UNAVAILABLE', 'NOT_ASSERTED'].includes(r.result))).toBe(true);
  expect(JSON.stringify(response.body)).not.toMatch(/Transaction not found\./);
  const { receipt, ...rest } = response.body; expect(receipt.digest).toBe(await receiptFor(rest));
});
it.each([[{ method: 'GET' }, 405], [{ headers: { 'content-type': 'text/plain' } }, 415], [{ body: { transaction_hash: 'bad' } }, 400], [{ body: { ...input(), junk: 'x'.repeat(5000) } }, 413]])('rejects invalid input before node access', async (patch, code) => {
  const response = res(); await handler(req(patch), response); expect(response.code).toBe(code); expect(rippleRpcWithSource).not.toHaveBeenCalled();
});
it('honors rate limiting without a ledger request', async () => { take.mockReturnValue({ ok: false, retryAfter: 30 }); const response = res(); await handler(req(), response); expect(response.code).toBe(429); expect(response.headers['Retry-After']).toBe('30'); expect(rippleRpcWithSource).not.toHaveBeenCalled(); });
it('fails closed without returning upstream errors or private inputs', async () => { rippleRpcWithSource.mockRejectedValue(new Error('sensitive provider error')); const response = res(); await handler(req(), response); expect(response.code).toBe(503); expect(response.body.status).toBe('UNRESOLVED'); expect(JSON.stringify(response.body)).not.toMatch(/sensitive|PRIVATE-TEST/); });

it('returns live deposit routing and includes it in the canonical receipt', async () => {
  const response = res();
  await depositTriage(req({ body: { ...input(), credit_count: 0 } }), response);
  expect(response.code).toBe(200);
  expect(response.body.schema).toBe('noshashi.deposit-triage-api.v1');
  expect(response.body.recommendation).toMatchObject({ route: 'reconciliation', reason: 'CREDIT_NOT_REPORTED', credit_count: 0 });
  expect(rippleRpcWithSource).toHaveBeenCalledWith('tx', { transaction: hash, binary: false }, 4000);
  const { receipt, ...payload } = response.body;
  expect(receipt.digest).toBe(await receiptFor(payload));
});

it('reports a validated tag mismatch without assuming a credit status', async () => {
  const response = res();
  const body = input();
  body.expectation.destination_tag = 0;
  await depositTriage(req({ body }), response);
  expect(response.body.recommendation).toMatchObject({ route: 'funding_operations', reason: 'DESTINATION_TAG_MISMATCH', credit: 'unknown' });
});

it('routes a missing node record to ledger review', async () => {
  rippleRpcWithSource.mockRejectedValue(Object.assign(new Error('Not found'), { code: 'txnNotFound' }));
  const response = res();
  await depositTriage(req(), response);
  expect(response.code).toBe(200);
  expect(response.body.recommendation.route).toBe('ledger_review');
});

it.each([-1, null, '1', 1.5])('rejects invalid credit counts before requesting ledger data', async credit_count => {
  const response = res();
  await depositTriage(req({ body: { ...input(), credit_count } }), response);
  expect(response.code).toBe(400);
  expect(rippleRpcWithSource).not.toHaveBeenCalled();
});
