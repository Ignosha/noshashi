import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { evaluateSettlement, unresolvedSettlement } from '../api/_lib/settlement-exceptions.js';
import { exposureSummary } from '../api/_lib/exposure-summary.js';
import { review, MAX_PAYMENTS } from '../scripts/historical-review.mjs';
import { receiptFor } from '../api/_lib/asset-risk-receipt.js';

// Archived mainnet account_tx page, copied unmodified (see its `source`).
const archive = JSON.parse(readFileSync(new URL('./fixtures/account-tx-solo-107587061.json', import.meta.url), 'utf8'));
const evidence = e => ({ ...e.tx, validated: e.validated, meta: e.meta });
const payments = archive.transactions.filter(e => e.tx.TransactionType === 'Payment' && e.meta.TransactionResult === 'tesSUCCESS');
// The real partial payment in the archive: it states 162.6994990013102 CSC
// in Amount and delivered 161.1605415577872.
const partial = payments.find(e => e.tx.Flags & 0x20000);
const full = payments.find(e => !(e.tx.Flags & 0x20000) && e.meta.delivered_amount?.value);

const stated = e => ({
  invoice_id: 'STATED-' + e.tx.hash.slice(0, 8),
  destination: e.tx.Destination,
  ...(e.tx.DestinationTag === undefined ? {} : { destination_tag: e.tx.DestinationTag }),
  expected_amount: e.tx.Amount.value,
  asset: { kind: 'issued', currency: e.tx.Amount.currency, issuer: e.tx.Amount.issuer },
});
const deliveredAs = e => ({ ...stated(e), expected_amount: e.meta.delivered_amount.value });

it('measures the real partial payment against its own stated Amount', () => {
  const r = evaluateSettlement(stated(partial), evidence(partial), partial.tx.hash);
  expect(r.findings).toEqual(['UNDERPAYMENT', 'PARTIAL_PAYMENT_FLAG']);
  const s = exposureSummary([r]);
  const [csc] = s.assets;
  expect(csc.asset.currency).toBe('CSC');
  expect(csc.expected_total).toBe('162.6994990013102');
  expect(csc.delivered_total).toBe('161.1605415577872');
  expect(csc.shortfall_total).toBe('1.538957443523');
  expect(csc.by_finding.UNDERPAYMENT).toEqual({ count: 1, amount: '1.538957443523' });
  expect(csc.by_finding.PARTIAL_PAYMENT_FLAG).toEqual({ count: 1, amount: null });
  expect(csc.exception_lines[0]).toMatchObject({ transaction_hash: partial.tx.hash, ledger_index: partial.tx.ledger_index, difference: '-1.538957443523', exposure_basis: 'difference' });
});

it('keeps assets apart, counts unresolved payments without calling them losses, and flags reuse', () => {
  const matched = evaluateSettlement(deliveredAs(full), evidence(full), full.tx.hash);
  const short = evaluateSettlement(stated(partial), evidence(partial), partial.tx.hash);
  const missing = unresolvedSettlement(stated(partial), partial.tx.hash, 'TRANSACTION_NOT_FOUND_ON_QUERIED_NODE');
  const again = evaluateSettlement({ ...deliveredAs(full), invoice_id: 'SECOND' }, evidence(full), full.tx.hash);
  const s = exposureSummary([matched, short, missing, again]);
  expect(s.payments).toBe(4);
  const csc = s.assets.find(a => a.asset.currency === 'CSC');
  expect(csc).toMatchObject({ payments: 2, exceptions: 1, unresolved: 1, shortfall_total: '1.538957443523', unaccounted_total: '0' });
  expect(csc.expected_total).toBe('325.3989980026204');
  expect(csc.expected_total_evaluated).toBe('162.6994990013102');
  expect(s.reused_transactions).toEqual(expect.arrayContaining([{ network: 'XRPL Mainnet', transaction_hash: full.tx.hash, invoices: 2 }]));
  if (full.meta.delivered_amount.currency !== 'CSC') expect(s.assets.length).toBe(2);
});

it('counts the whole expected amount when funds went to another destination', () => {
  const wrong = { ...deliveredAs(full), destination: partial.tx.Destination === full.tx.Destination ? 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh' : partial.tx.Destination };
  const r = evaluateSettlement(wrong, evidence(full), full.tx.hash);
  expect(r.findings).toContain('DESTINATION_MISMATCH');
  const [g] = exposureSummary([r]).assets;
  expect(g.unaccounted_total).toBe(full.meta.delivered_amount.value);
  expect(g.delivered_total).toBe('0');
  expect(g.exception_lines[0].exposure_basis).toBe('whole_expected_amount');
});

it('rejects input that did not come from the settlement rules', () => {
  expect(() => exposureSummary([])).toThrow();
  expect(() => exposureSummary([{ status: 'MATCHED' }])).toThrow(/settlement-exceptions/);
});

it('runs a review end to end and issues a receipt that recomputes', async () => {
  const byHash = new Map(payments.map(e => [e.tx.hash, evidence(e)]));
  const read = async hash => {
    if (!byHash.has(hash)) throw Object.assign(new Error('not found'), { code: 'txnNotFound' });
    return { result: byHash.get(hash), endpoint: 'archive:account-tx-solo-107587061' };
  };
  const absent = 'A'.repeat(64);
  const out = await review([
    { transaction_hash: partial.tx.hash.toLowerCase(), expectation: stated(partial) },
    { transaction_hash: absent, expectation: stated(partial) },
  ], { xrpl: read }, () => new Date('2026-12-27T00:00:00Z'));
  expect(out.schema).toBe('noshashi.historical-review.v1');
  expect(out.payments.map(p => p.status)).toEqual(['EXCEPTION', 'UNRESOLVED']);
  expect(out.payments[1].findings).toEqual(['TRANSACTION_NOT_FOUND_ON_QUERIED_NODE']);
  expect(out.payments[0].evidence_sha256).toMatch(/^[a-f0-9]{64}$/);
  const { receipt, ...body } = out;
  expect(receipt.digest).toBe(await receiptFor(body));
  expect(await receiptFor({ ...body, observed_at: 'x' })).not.toBe(receipt.digest);
});

it('limits a review to the pilot scope', async () => {
  const entry = { transaction_hash: partial.tx.hash, expectation: stated(partial) };
  await expect(review(Array(MAX_PAYMENTS + 1).fill(entry), async () => ({}))).rejects.toThrow(/at most 20/);
  await expect(review([{ transaction_hash: 'bad', expectation: stated(partial) }])).rejects.toThrow(/Entry 1/);
});
