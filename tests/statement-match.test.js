import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCamt053 } from '../api/_lib/camt053.js';
import { matchStatements, validateStatementLeg } from '../api/_lib/statement-match.js';
import { review } from '../scripts/historical-review.mjs';
import { receiptFor } from '../api/_lib/asset-risk-receipt.js';

// TEST INPUT, NOT A BANK FILE. No real bank statement is in this repository.
// These documents follow the ISO 20022 camt.053 element structure so the
// reader can be tested; every account, reference and amount is labeled
// TEST. Verify against a statement exported by a real bank before relying
// on the reader for a customer.
const entry = ({ amt, ccy = 'USD', dir = 'CRDT', sts = 'BOOK', v8 = true, rvsl = false, details = '' }) => `
    <Ntry>
      <Amt Ccy="${ccy}">${amt}</Amt><CdtDbtInd>${dir}</CdtDbtInd>${rvsl ? '<RvslInd>true</RvslInd>' : ''}
      <Sts>${v8 ? `<Cd>${sts}</Cd>` : sts}</Sts>
      <BookgDt><Dt>2026-12-24</Dt></BookgDt><ValDt><Dt>2026-12-24</Dt></ValDt>
      <AcctSvcrRef>TEST-SVCR-${amt}</AcctSvcrRef>
      ${details ? `<NtryDtls>${details}</NtryDtls>` : ''}
    </Ntry>`;
const tx = ({ e2e, ustrd, amt, ccy = 'USD' }) => `<TxDtls><Refs><EndToEndId>${e2e ?? 'NOTPROVIDED'}</EndToEndId></Refs>${amt ? `<Amt Ccy="${ccy}">${amt}</Amt>` : ''}${ustrd ? `<RmtInf><Ustrd>${ustrd}</Ustrd></RmtInf>` : ''}</TxDtls>`;
const doc = (entries, version = '08') => `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.${version}">
  <BkToCstmrStmt>
    <GrpHdr><MsgId>TEST-MSG-1</MsgId><CreDtTm>2026-12-25T00:00:00Z</CreDtTm></GrpHdr>
    <Stmt>
      <Id>TEST-STMT-1</Id><ElctrncSeqNb>1</ElctrncSeqNb>
      <FrToDt><FrDtTm>2026-12-24T00:00:00Z</FrDtTm><ToDtTm>2026-12-24T23:59:59Z</ToDtTm></FrToDt>
      <Acct><Id><Othr><Id>TEST-ACCOUNT</Id></Othr></Id><Ccy>USD</Ccy></Acct>
      ${entries.join('')}
    </Stmt>
  </BkToCstmrStmt>
</Document>`;

const statement = doc([
  entry({ amt: '1.44', details: tx({ e2e: 'TEST-E2E-USDC' }) }),
  entry({ amt: '90.00', details: tx({ ustrd: 'Invoice TEST-INV-XRP thank you' }) }),
  entry({ amt: '50.00', sts: 'PDNG', details: tx({ e2e: 'TEST-E2E-PENDING' }) }),
  entry({ amt: '25.00', rvsl: true, details: tx({ e2e: 'TEST-E2E-REVERSED' }) }),
  entry({ amt: '300.00', details: tx({ e2e: 'TEST-BATCH-A' }) + tx({ e2e: 'TEST-BATCH-B' }) }),
  entry({ amt: '12.34', details: tx({ e2e: 'TEST-E2E-DUP' }) }),
  entry({ amt: '12.34', details: tx({ e2e: 'TEST-E2E-DUP' }) }),
  entry({ amt: '7.00', dir: 'DBIT' }),
]);
const leg = (reference, amount, extra = {}) => ({ reference, currency: 'USD', amount, direction: 'CRDT', ...extra });

it('reads entries, details, references and status across camt.053 versions', () => {
  const f = parseCamt053(statement);
  expect(f).toMatchObject({ message_id: 'TEST-MSG-1', namespace: 'urn:iso:std:iso:20022:tech:xsd:camt.053.001.08' });
  expect(f.statements).toEqual([expect.objectContaining({ id: 'TEST-STMT-1', account: 'TEST-ACCOUNT', entries: 8 })]);
  expect(f.lines).toHaveLength(9);
  expect(f.lines[0]).toMatchObject({ amount: { value: '1.44', currency: 'USD' }, status: 'BOOK', references: { EndToEndId: 'TEST-E2E-USDC' } });
  expect(f.lines[1].references).toEqual({ remittance: ['Invoice TEST-INV-XRP thank you'] });
  expect(f.lines[4].amount).toBeNull(); // batch detail without its own amount
  expect(f.lines[8]).toMatchObject({ direction: 'DBIT', references: { AcctSvcrRef: 'TEST-SVCR-7.00' } });
  expect(f.sha256).toMatch(/^[a-f0-9]{64}$/);
  const v2 = parseCamt053(doc([entry({ amt: '1.00', v8: false, details: tx({ e2e: 'TEST-OLD' }) })], '02'));
  expect(v2.lines[0].status).toBe('BOOK');
});

it('refuses DOCTYPEs, other messages and malformed amounts', () => {
  expect(() => parseCamt053('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>' + doc([]).replace(/^<\?xml[^>]*>/, ''))).toThrow(/DOCTYPE/);
  expect(() => parseCamt053(doc([]).replace('camt.053.001.08', 'camt.054.001.08'))).toThrow(/camt\.053/);
  expect(() => parseCamt053(doc([entry({ amt: '1,00' })]))).toThrow(/Invalid amount/);
  expect(() => parseCamt053('')).toThrow();
});

it('classifies each asserted bank leg', () => {
  const f = parseCamt053(statement);
  const legs = [
    ['A', leg('TEST-E2E-USDC', '1.44')],
    ['B', leg('TEST-INV-XRP', '90.64648')],
    ['C', leg('TEST-E2E-PENDING', '50.00')],
    ['D', leg('TEST-E2E-REVERSED', '25.00')],
    ['E', leg('TEST-BATCH-A', '150.00')],
    ['F', leg('TEST-E2E-DUP', '12.34')],
    ['G', leg('TEST-E2E-ABSENT', '5.00')],
    ['H', leg('TEST-E2E-USDC', '1.44', { direction: 'DBIT' })],
  ].map(([invoice_id, l]) => ({ invoice_id, transaction_hash: 'TEST', leg: validateStatementLeg(l) }));
  const m = matchStatements(legs, [f]);
  const by = Object.fromEntries(m.legs.map(l => [l.invoice_id, l]));
  expect(by.A).toMatchObject({ status: 'MATCHED', findings: ['STATEMENT_EXACT_MATCH'], difference: '0' });
  expect(by.A.line.matched_on).toEqual(['EndToEndId']);
  expect(by.B).toMatchObject({ status: 'EXCEPTION', findings: ['STATEMENT_UNDERPAYMENT'], difference: '-0.64648' });
  expect(by.B.line.matched_on).toEqual(['remittance']);
  expect(by.C.findings).toEqual(['STATEMENT_NOT_BOOKED']);
  expect(by.D.findings).toEqual(['STATEMENT_REVERSAL']);
  expect(by.E.findings).toEqual(['STATEMENT_AMOUNT_UNAVAILABLE']);
  expect(by.F).toMatchObject({ status: 'UNRESOLVED', findings: ['STATEMENT_REFERENCE_AMBIGUOUS'] });
  expect(by.G).toMatchObject({ status: 'NOT_FOUND', findings: ['STATEMENT_ENTRY_NOT_FOUND'] });
  expect(by.H.findings).toEqual(['STATEMENT_DIRECTION_MISMATCH']);
  const [usd] = m.summary.by_currency;
  // Only booked, unreversed, same-direction lines count toward booked totals.
  expect(usd).toMatchObject({ matched: 1, not_found: 1, unresolved: 1, booked: '91.44', shortfall: '0.64648', excess: '0' });
  expect(m.summary.references_used_twice).toEqual([{ reference: 'TEST-E2E-USDC', payments: 2 }]);
  expect(m.summary.lines_not_in_review).toEqual([
    { currency: 'USD', direction: 'CRDT', lines: 2, total: '24.68' },
    { currency: 'USD', direction: 'DBIT', lines: 1, total: '7' },
  ]);
});

it('validates asserted legs', () => {
  expect(() => validateStatementLeg(leg('X', '1.000001'))).toThrow(/five places/);
  expect(() => validateStatementLeg(leg('X', '1', { currency: 'usd' }))).toThrow(/ISO 4217/);
  expect(() => validateStatementLeg(leg('X', '1', { direction: 'IN' }))).toThrow(/CRDT/);
});

it('adds the bank leg to a review of real ledger payments', async () => {
  const stellar = JSON.parse(readFileSync(new URL('./fixtures/stellar-payments-2026-12-27.json', import.meta.url), 'utf8')).transactions;
  const h = 'dcc3481d8328342677c1fd3f0770370b95f7cc1cd0c2631242c57e9811efc5e9';
  const op = stellar[h].operations[1];
  const read = { stellar: async () => ({ result: stellar[h], endpoint: 'archive' }) };
  const entries = [{ network: 'stellar', transaction_hash: h, statement: leg('TEST-E2E-USDC', '1.44'), expectation: { invoice_id: 'STELLAR-USDC', destination: op.to, expected_amount: op.amount, asset: { kind: 'issued', code: op.asset_code, issuer: op.asset_issuer } } }];
  const out = await review(entries, read, () => new Date('2026-12-27T00:00:00Z'), [parseCamt053(statement)]);
  expect(out.payments[0].status).toBe('MATCHED');
  expect(out.statement_match.legs[0]).toMatchObject({ invoice_id: 'STELLAR-USDC', transaction_hash: h, status: 'MATCHED' });
  const { receipt, ...body } = out;
  expect(receipt.digest).toBe(await receiptFor(body));
  await expect(review(entries, read)).rejects.toThrow(/no statement file/);
});
