import { describe, expect, it } from 'vitest';
import { buildDepositTriage } from '../scripts/build-deposit-triage.mjs';
import { replay } from '../site/assets/deposit-triage.mjs';

async function sample() {
  let pack;
  await buildDepositTriage((path, content) => {
    if (path.endsWith('sample.json')) pack = JSON.parse(content);
  });
  return pack;
}

describe('deposit exception triage', () => {
  it('routes actual report shapes and detects recurring findings', async () => {
    const result = replay(await sample());
    expect(result.cases.map(row => row.recommendation.route)).toEqual([
      'funding_operations', 'funding_operations', 'reconciliation', 'reconciliation', 'ledger_review',
    ]);
    expect(result.cases[2].recommendation.credit).toBe('unknown');
    expect(result.cases[3].recommendation.credit).toBe('multiple_reported');
    expect(result.repeated_findings).toEqual([{ reason: 'DESTINATION_TAG_MISMATCH', count: 2 }]);
  });

  it('scores only known outcomes and times only correctly routed pairs', async () => {
    const pack = await sample();
    pack.cases[0].baseline_seconds = 999;
    pack.cases[0].assisted_seconds = 1;
    pack.cases[1].baseline_seconds = 60;
    pack.cases[1].assisted_seconds = 25;
    pack.cases[2].baseline_seconds = 40;
    pack.cases[2].assisted_seconds = 15;
    delete pack.cases[4].resolved_route;
    expect(replay(pack).metrics).toMatchObject({
      cases: 5, scored: 4, correct: 4, compared: 4, baseline_correct: 3,
      assisted_correct: 4, paired_success_timed: 2, median_seconds_saved: 30,
    });
  });

  it('does not treat imported single-credit counts as proof of credit accuracy', async () => {
    const [,, entry] = (await sample()).cases;
    entry.credit_count = 1;
    expect(replay({ cases: [entry] }).cases[0].recommendation.reason).toBe('CREDIT_CONTENT_UNVERIFIED');
    expect(replay(entry.evidence).cases[0].recommendation.credit).toBe('unknown');
  });

  it('rejects duplicate evidence and mismatched hashes', async () => {
    const [entry] = (await sample()).cases;
    expect(() => replay({ cases: [entry, entry] })).toThrow('only once');
    entry.evidence.input.transaction_hash = 'A'.repeat(64);
    expect(() => replay(entry.evidence)).toThrow('matching transaction hashes');
  });
});
