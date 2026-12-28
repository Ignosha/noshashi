import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { evaluateStellarSettlement } from '../api/_lib/stellar-settlement.js';

// Both samples are run by people following the docs, so they must match the real payment.
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const { transactions } = JSON.parse(read('tests/fixtures/stellar-payments-2026-12-27.json'));
const documented = [...read('docs/HISTORICAL_REVIEW.md').matchAll(/```json\n([\s\S]*?)```/g)]
  .filter(m => m[1].includes('"network": "stellar"') && m[1].includes('"expectation"')).map(m => JSON.parse(m[1])).flat();
const shipped = JSON.parse(read('docs/examples/stellar-payment.json'));

it('every documented Stellar sample matches the captured payment', () => {
  expect(documented.length).toBeGreaterThan(0);
  for (const e of [...documented, ...shipped]) {
    const r = evaluateStellarSettlement(e.expectation, transactions[e.transaction_hash], e.transaction_hash, e.operation_id);
    expect(r.status).toBe('MATCHED');
  }
});

it('says it cannot tell when the money moved in a form it does not read', () => {
  const { cases } = JSON.parse(read('tests/fixtures/stellar-unread-transfers-2026-12-28.json'));
  for (const { expectation, record } of cases) {
    const r = evaluateStellarSettlement(expectation, record, record.transaction.hash);
    expect([r.status, r.findings]).toEqual(['UNRESOLVED', ['TRANSFER_TYPE_NOT_READ']]);
    expect(r.delivered).toBeNull();
  }
});
