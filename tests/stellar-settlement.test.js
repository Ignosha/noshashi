import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { evaluateStellarSettlement, validateStellarExpectation } from '../api/_lib/stellar-settlement.js';
import { exposureSummary } from '../api/_lib/exposure-summary.js';
import { evaluateSettlement } from '../api/_lib/settlement-exceptions.js';
import { review } from '../scripts/historical-review.mjs';
import { receiptFor } from '../api/_lib/asset-risk-receipt.js';

// Live Horizon records captured 2026-12-27 (see the fixture's `source`).
const archive = JSON.parse(readFileSync(new URL('./fixtures/stellar-payments-2026-12-27.json', import.meta.url), 'utf8'));
const TWO_PAYMENTS = 'dcc3481d8328342677c1fd3f0770370b95f7cc1cd0c2631242c57e9811efc5e9'; // 100 then 1.44 USDC, two payees
const PATH = 'a46bbaf6afb20afd80f9149e2c849146aaf053bd946348b254f75e4fddc9f47b';         // path_payment_strict_receive
const NATIVE = '1bd807dc39188d46c5d761ed2cd87cf5be7a70ba8aff64cf73794562add8e50d';       // 0.0001 XLM
const rec = h => archive.transactions[h];
const opOf = (h, i = 0) => rec(h).operations.filter(o => /payment/.test(o.type))[i];
const assetOf = op => op.asset_type === 'native' ? { kind: 'native' } : { kind: 'issued', code: op.asset_code, issuer: op.asset_issuer };
const stated = (h, i = 0, extra = {}) => { const op = opOf(h, i); return { invoice_id: 'STATED-' + h.slice(0, 8), destination: op.to, expected_amount: op.amount, asset: assetOf(op), ...extra }; };

it('matches each real payment against its own recorded amount and payee', () => {
  for (const [h, i] of [[TWO_PAYMENTS, 0], [TWO_PAYMENTS, 1], [PATH, 0], [NATIVE, 0]]) {
    const r = evaluateStellarSettlement(stated(h, i), rec(h), h);
    expect(r.status, h).toBe('MATCHED');
    expect(r.validated).toBe(true);
    expect(r.ledger_index).toBe(rec(h).transaction.ledger);
    expect(r.observed.operation_id).toBe(opOf(h, i).id);
  }
  expect(evaluateStellarSettlement(stated(PATH), rec(PATH), PATH).observed.transaction_type).toBe('path_payment_strict_receive');
});

it('reports a shortfall, a memo the payment lacks, and the wrong asset', () => {
  const short = evaluateStellarSettlement(stated(TWO_PAYMENTS, 1, { expected_amount: '1.5' }), rec(TWO_PAYMENTS), TWO_PAYMENTS);
  expect(short.findings).toEqual(['UNDERPAYMENT']);
  const memo = evaluateStellarSettlement(stated(TWO_PAYMENTS, 1, { memo: { type: 'id', value: '42' } }), rec(TWO_PAYMENTS), TWO_PAYMENTS);
  expect(memo.findings).toEqual(['MEMO_MISMATCH']);
  const wrong = evaluateStellarSettlement(stated(NATIVE, 0, { asset: stated(TWO_PAYMENTS).asset }), rec(NATIVE), NATIVE);
  expect(wrong.findings).toEqual(['ASSET_MISMATCH']);
});

it('finds no payment to an unrelated payee and does not guess between several', () => {
  const other = stated(TWO_PAYMENTS, 0).destination;
  const r = evaluateStellarSettlement(stated(NATIVE, 0, { destination: other }), rec(NATIVE), NATIVE);
  expect(r.findings).toEqual(['DESTINATION_MISMATCH']);
  const tx = rec(TWO_PAYMENTS);
  const twice = { ...tx, operations: tx.operations.map(o => ({ ...o, to: opOf(TWO_PAYMENTS, 1).to })) };
  expect(evaluateStellarSettlement(stated(TWO_PAYMENTS, 1), twice, TWO_PAYMENTS).findings).toEqual(['MULTIPLE_PAYMENTS_TO_DESTINATION']);
  expect(evaluateStellarSettlement(stated(TWO_PAYMENTS, 1), twice, TWO_PAYMENTS, opOf(TWO_PAYMENTS, 1).id).status).toBe('MATCHED');
});

it('stays unresolved when the operation list is incomplete or the hash differs', () => {
  const tx = rec(TWO_PAYMENTS);
  expect(evaluateStellarSettlement(stated(TWO_PAYMENTS), { ...tx, operations: tx.operations.slice(0, 1) }, TWO_PAYMENTS).findings).toEqual(['OPERATIONS_INCOMPLETE']);
  expect(evaluateStellarSettlement(stated(NATIVE), rec(NATIVE), TWO_PAYMENTS).findings).toEqual(['TRANSACTION_ID_UNCONFIRMED']);
});

it('validates Stellar expectations', () => {
  const ok = stated(NATIVE);
  expect(() => validateStellarExpectation({ ...ok, destination: 'GABC' })).toThrow(/G-address/);
  expect(() => validateStellarExpectation({ ...ok, expected_amount: '1.00000001' })).toThrow(/seven/);
  expect(() => validateStellarExpectation({ ...ok, memo: { type: 'text', value: 'x'.repeat(29) } })).toThrow(/Memo/);
});

it('summarises XRPL and Stellar in one review without mixing assets', async () => {
  const xrpl = JSON.parse(readFileSync(new URL('./fixtures/account-tx-solo-107587061.json', import.meta.url), 'utf8'));
  const p = xrpl.transactions.find(e => e.tx.Flags & 0x20000);
  const xrplEntry = { transaction_hash: p.tx.hash, expectation: { invoice_id: 'XRPL', destination: p.tx.Destination, expected_amount: p.tx.Amount.value, asset: { kind: 'issued', currency: p.tx.Amount.currency, issuer: p.tx.Amount.issuer } } };
  const read = {
    xrpl: async () => ({ result: { ...p.tx, validated: p.validated, meta: p.meta }, endpoint: 'archive' }),
    stellar: async h => { if (!archive.transactions[h]) throw Object.assign(new Error(), { code: 'notFound' }); return { result: archive.transactions[h], endpoint: 'archive' }; },
  };
  const out = await review([
    xrplEntry,
    { network: 'stellar', transaction_hash: TWO_PAYMENTS, expectation: stated(TWO_PAYMENTS, 1, { expected_amount: '1.5' }) },
    { network: 'stellar', transaction_hash: NATIVE, expectation: stated(NATIVE) },
    { network: 'stellar', transaction_hash: 'b'.repeat(64), expectation: stated(NATIVE) },
  ], read, () => new Date('2026-12-27T00:00:00Z'));
  expect(out.networks).toEqual(['Stellar Pubnet', 'XRPL Mainnet']);
  const usdc = out.summary.assets.find(a => a.network === 'Stellar Pubnet' && a.asset.code === 'USDC');
  expect(usdc).toMatchObject({ exceptions: 1, shortfall_total: '0.06', delivered_total: '1.44' });
  const xlm = out.summary.assets.find(a => a.asset.kind === 'native');
  expect(xlm).toMatchObject({ matched: 1, unresolved: 1 });
  expect(out.payments[3].findings).toEqual(['TRANSACTION_NOT_FOUND_ON_HORIZON']);
  expect(out.summary.assets.find(a => a.network === 'XRPL Mainnet').shortfall_total).toBe('1.538957443523');
  const { receipt, ...body } = out;
  expect(receipt.digest).toBe(await receiptFor(body));
  // An XRPL report still summarises on its own.
  expect(exposureSummary([evaluateSettlement(xrplEntry.expectation, { ...p.tx, validated: true, meta: p.meta }, p.tx.hash)]).assets[0].network).toBe('XRPL Mainnet');
});
