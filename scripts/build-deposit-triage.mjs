import { renderPage, breadcrumb } from '../api/_lib/shell.js';
import { evaluateSettlement, unresolvedSettlement } from '../api/_lib/settlement-exceptions.js';

const page = '/settlement-desk/triage/';
function sample() {
  const cases = [
    { tag: 4812, credit_count: 0, resolved_route: 'funding_operations', baseline_route: 'reconciliation' },
    { tag: 4813, credit_count: 0, resolved_route: 'funding_operations', baseline_route: 'funding_operations' },
    { tag: 4821, resolved_route: 'reconciliation', baseline_route: 'reconciliation' },
    { tag: 4821, credit_count: 2, resolved_route: 'reconciliation', baseline_route: 'reconciliation' },
    { unavailable: true, resolved_route: 'ledger_review', baseline_route: 'funding_operations' },
  ];
  return { label: 'Simulated training data. No real payment or measured time.', cases: cases.map((entry, index) => {
    const hash = String(index + 1).padStart(64, '0');
    const expectation = { invoice_id: `SAMPLE-${index + 1}`, destination: 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',
      destination_tag: 4821, asset: { kind: 'xrp' }, expected_amount: '25' };
    const report = entry.unavailable ? unresolvedSettlement(expectation, hash, 'TRANSACTION_NOT_FOUND')
      : evaluateSettlement(expectation, { hash, ledger_index: 1, validated: true,
        tx_json: { TransactionType: 'Payment', Destination: expectation.destination, DestinationTag: entry.tag },
        meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '25000000' } }, hash);
    const { credit_count, resolved_route, baseline_route } = entry;
    return { evidence: { schema: 'noshashi.settlement-review.v1', input: { transaction_hash: hash, expectation },
      ledger_report: { ...report, source: 'Simulated training data' } }, credit_count, resolved_route, baseline_route };
  }) };
}
export async function buildDepositTriage(write) {
  await write('settlement-desk/triage/sample.json', JSON.stringify(sample(), null, 2));
  await write('settlement-desk/triage/index.html', renderPage({
    title: 'Deposit Exception Triage · NOSHASHI',
    description: 'Route XRP Ledger deposit exceptions using ledger reports and replay historical cases with a local benchmark.',
    path: page,
    head: '<link rel="stylesheet" href="/assets/settlement-desk.css"><link rel="stylesheet" href="/assets/settlement-evaluation.css">',
    scripts: '<script type="module" src="/assets/deposit-triage-ui.js"></script>',
    structured: [breadcrumb('Deposit Exception Triage', page)],
    body: `<div class="settlement-desk sd-evaluation">
      <div class="sd-masthead"><a href="/settlement-desk/">NOSHASHI LABS / LEDGER DESK</a><span>DEPOSIT OPERATIONS</span></div>
      <header class="se-hero"><h1>Route a deposit exception.</h1>
      <p>Review what the ledger shows, what the credit record still needs to confirm, and which team should investigate next.</p>
      <a class="sd-button" href="sample.json" download>Download simulated replay pack</a></header>
      <section class="se-feedback">
        <h2>Review one case or replay a batch</h2>
        <p>Import an evidence JSON export from the <a href="/settlement-desk/">Settlement Exception Desk</a>. For up to 100 cases, use the sample pack format. This page processes supplied records in your browser and keeps them in page memory.</p>
        <details><summary>Replay fields and scoring</summary>
          <p>Each entry in <code>cases</code> contains an <code>evidence</code> export. Optional <code>credit_count</code> is the reported count for that transaction, including zero. Omit it when unknown. For comparison, add <code>resolved_route</code>, <code>baseline_route</code>, <code>baseline_seconds</code> and <code>assisted_seconds</code> from independently reviewed workflow runs.</p>
          <p>Route codes are <code>ledger_review</code>, <code>funding_operations</code>, <code>reconciliation</code> and <code>no_follow_up</code>. To display your own queue names, add a <code>queue_labels</code> object alongside <code>cases</code>. A human may resolve a case as no follow-up after confirming internal records. The tool recommends review even if one credit has been reported, because a count alone does not verify the credit.</p>
          <p>The output is advisory. Imported evidence and credit counts are operator-supplied. Confirm sensitive or disputed cases against authoritative records before acting.</p>
        </details>
        <form id="dt-form">
          <label>Choose evidence or replay JSON<input id="dt-file" type="file" accept=".json,application/json"></label>
          <label>Or paste JSON<textarea id="dt-input" rows="8" spellcheck="false" autocomplete="off" required></textarea></label>
          <label>Reported credit count (single case only)<input id="dt-credit" type="number" min="0" step="1" placeholder="Leave blank if unknown"></label>
          <button class="sd-button" type="submit">Run triage</button>
          <button class="sd-button" id="dt-download" type="button" disabled>Download handoff and metrics</button>
          <p id="dt-message" role="status"></p>
        </form>
      </section><section id="dt-results" class="se-feedback" aria-label="Triage results"></section></div>`,
  }));
}
