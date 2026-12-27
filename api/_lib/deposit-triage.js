export const routes = {
  ledger_review: 'Ledger evidence',
  funding_operations: 'Funding operations',
  reconciliation: 'Reconciliation',
  no_follow_up: 'No follow-up',
};

const fundingFindings = new Set(['PAYMENT_FAILED', 'NOT_A_PAYMENT', 'DESTINATION_MISMATCH',
  'DESTINATION_TAG_MISMATCH', 'SOURCE_MISMATCH', 'ASSET_MISMATCH', 'UNDERPAYMENT', 'OVERPAYMENT', 'PARTIAL_PAYMENT_FLAG']);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isRoute = value => Object.hasOwn(routes, value);
const validSeconds = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 86400;
const hashPattern = /^[a-f0-9]{64}$/i;

export function triage(report, creditCount) {
  if (!isRecord(report) || report.rule_version !== 'settlement-exceptions.v2' ||
      typeof report.transaction_hash !== 'string' || !hashPattern.test(report.transaction_hash) ||
      !isRecord(report.expectation) || !Array.isArray(report.findings) || !report.findings.length ||
      report.findings.some(finding => typeof finding !== 'string' || !/^[A-Z_]{1,80}$/.test(finding)) ||
      !['MATCHED', 'EXCEPTION', 'UNRESOLVED'].includes(report.status)) {
    throw new Error('Supply an evidence report exported from the Settlement Exception Desk.');
  }
  if (creditCount !== undefined && (!Number.isSafeInteger(creditCount) || creditCount < 0)) {
    throw new Error('credit_count must be a non-negative integer, or omitted if unknown.');
  }
  const credit = creditCount === undefined ? 'unknown' : creditCount === 0 ? 'none_reported' :
    creditCount > 1 ? 'multiple_reported' : 'one_reported';
  const result = (route, reason, action) => ({ route, reason, action, credit, credit_count: creditCount ?? null });
  if (report.status === 'UNRESOLVED' || report.validated !== true ||
      !Number.isSafeInteger(report.ledger_index) || report.ledger_index <= 0 ||
      report.provenance?.observed !== 'validated_xrpl_transaction') {
    return result('ledger_review', 'LEDGER_EVIDENCE_INCOMPLETE', 'Confirm the transaction and obtain a complete validated ledger observation.');
  }
  if (report.status === 'EXCEPTION' && report.findings.every(finding => fundingFindings.has(finding))) {
    return result('funding_operations', report.findings[0], 'Review the payment against the original deposit instructions and the applicable exception procedure.');
  }
  if (report.status !== 'MATCHED' || report.findings.length !== 1 || report.findings[0] !== 'EXACT_LEDGER_MATCH') {
    return result('ledger_review', 'REPORT_FINDINGS_UNRECOGNIZED', 'Review the evidence before assigning the case.');
  }
  if (credit !== 'one_reported') {
    const reason = credit === 'unknown' ? 'CREDIT_STATUS_UNKNOWN' : credit === 'none_reported' ? 'CREDIT_NOT_REPORTED' : 'MULTIPLE_CREDITS_REPORTED';
    return result('reconciliation', reason, 'Check the authoritative credit record for this transaction and confirm the customer account, asset and amount.');
  }
  return result('reconciliation', 'CREDIT_CONTENT_UNVERIFIED', 'One credit was reported. Confirm its customer account, asset and amount before closing the case.');
}

function median(values) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

export function replay(input) {
  const single = input?.schema === 'noshashi.settlement-review.v1';
  const cases = single ? [{ evidence: input }] : input?.cases;
  if (!Array.isArray(cases) || cases.length < 1 || cases.length > 100) {
    throw new Error('Supply one evidence export or a replay pack with 1–100 cases.');
  }
  const queueLabels = single ? {} : input.queue_labels ?? {};
  if (!isRecord(queueLabels) || Object.entries(queueLabels).some(([key, label]) =>
    !isRoute(key) || typeof label !== 'string' || !label.trim() || label.length > 80)) {
    throw new Error('Queue labels must use known route codes and contain 1–80 characters.');
  }
  const transactionHashes = new Set();
  const counts = new Map();
  const rows = cases.map((entry, index) => {
    try {
      if (!isRecord(entry)) throw new Error('Expected a case object.');
      const { evidence, credit_count, resolved_route, baseline_route, baseline_seconds, assisted_seconds } = entry;
      if (evidence?.schema !== 'noshashi.settlement-review.v1' || !isRecord(evidence.input) ||
          !isRecord(evidence.ledger_report) || typeof evidence.input.transaction_hash !== 'string' ||
          evidence.input.transaction_hash.toUpperCase() !== String(evidence.ledger_report.transaction_hash).toUpperCase()) {
        throw new Error('Evidence must be a Settlement Exception Desk export with matching transaction hashes.');
      }
      if ([resolved_route, baseline_route].some(value => value !== undefined && !isRoute(value))) {
        throw new Error('Unrecognized resolved or baseline route.');
      }
      if ([baseline_seconds, assisted_seconds].some(value => value !== undefined && !validSeconds(value))) {
        throw new Error('Timings must be seconds between 0 and 86400.');
      }
      const report = evidence.ledger_report;
      const recommendation = triage(report, credit_count);
      const hash = report.transaction_hash.toUpperCase();
      if (transactionHashes.has(hash)) throw new Error('Use each transaction only once in a replay.');
      transactionHashes.add(hash);
      counts.set(recommendation.reason, (counts.get(recommendation.reason) ?? 0) + 1);
      // Export only diagnostic fields, omitting invoice references and free-text review notes.
      return { transaction_hash: hash, ledger_index: report.ledger_index ?? null,
        ledger_source: report.source ?? null, findings: report.findings, checks: Array.isArray(report.checks) ? report.checks : [],
        recommendation, resolved_route, baseline_route, baseline_seconds, assisted_seconds };
    } catch (error) {
      throw new Error('Case ' + (index + 1) + '. ' + error.message);
    }
  });
  const scored = rows.filter(row => row.resolved_route !== undefined);
  const compared = scored.filter(row => row.baseline_route !== undefined);
  const timed = compared.filter(row => row.baseline_route === row.resolved_route &&
    row.recommendation.route === row.resolved_route && row.baseline_seconds !== undefined && row.assisted_seconds !== undefined);
  return {
    schema: 'noshashi.deposit-triage.v1',
    queue_labels: { ...routes, ...queueLabels },
    evidence_origin: 'Operator-supplied reports. Ledger provenance, internal credit records, and workflow timing are not independently verified.',
    metrics: { cases: rows.length, scored: scored.length,
      correct: scored.filter(row => row.recommendation.route === row.resolved_route).length,
      compared: compared.length,
      baseline_correct: compared.filter(row => row.baseline_route === row.resolved_route).length,
      assisted_correct: compared.filter(row => row.recommendation.route === row.resolved_route).length,
      paired_success_timed: timed.length,
      median_seconds_saved: median(timed.map(row => row.baseline_seconds - row.assisted_seconds)),
    },
    repeated_findings: [...counts].filter(([, count]) => count > 1)
      .sort(([reasonA, countA], [reasonB, countB]) => countB - countA || reasonA.localeCompare(reasonB))
      .map(([reason, count]) => ({ reason, count })),
    cases: rows,
  };
}
