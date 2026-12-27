import { comparePaymentAmounts, HASH, sameAsset, validatePaymentAsset } from './settlement-exceptions.js';

const reference = /^[A-Za-z0-9_.:-]{1,80}$/;
const utcTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const maxAgeMs = 5 * 60 * 1000;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const opaqueReference = value => typeof value === 'string' && reference.test(value);

export function validateCreditSnapshot(input, transactionHash) {
  if (!record(input) || typeof input.transaction_hash !== 'string' || !HASH.test(input.transaction_hash) ||
      input.transaction_hash.toUpperCase() !== transactionHash.toUpperCase()) {
    throw new Error('credit_snapshot.transaction_hash must match the requested transaction.');
  }
  const { as_of, complete, expected_account_ref, credits } = input;
  if (typeof as_of !== 'string' || !utcTimestamp.test(as_of) || !Number.isFinite(Date.parse(as_of)) ||
      new Date(as_of).toISOString() !== as_of) throw new Error('credit_snapshot.as_of must use UTC ISO format with milliseconds.');
  if (typeof complete !== 'boolean' || !opaqueReference(expected_account_ref) ||
      !Array.isArray(credits) || credits.length > 10) {
    throw new Error('Provide snapshot completeness, an opaque expected account reference, and up to ten posted credits.');
  }
  return { as_of, complete, expected_account_ref, credits: credits.map(credit => {
    if (!record(credit) || !opaqueReference(credit.account_ref) || comparePaymentAmounts(credit.amount, '0') <= 0) {
      throw new Error('Each credit requires an opaque account reference and a positive decimal-string amount.');
    }
    return { account_ref: credit.account_ref, amount: credit.amount, asset: validatePaymentAsset(credit.asset) };
  }) };
}

export function reconcileCreditSnapshot(report, snapshot, ledgerRecommendation) {
  const { as_of, complete, credits, expected_account_ref } = snapshot;
  const evidence = { source: 'caller_snapshot', as_of, complete, count: credits.length, checks: [] };
  function result(state, reason, action, route = 'reconciliation') {
    return { evidence: { ...evidence, state }, recommendation: action
      ? { ...ledgerRecommendation, route, reason, action, credit: state, credit_count: credits.length }
      : ledgerRecommendation };
  }

  // Always keep ledger-side exceptions ahead of a credit-side conclusion.
  if (report.status !== 'MATCHED' || ledgerRecommendation.reason !== 'CREDIT_STATUS_UNKNOWN') {
    return result('not_evaluated');
  }
  const captured = Date.parse(as_of);
  const observed = Date.parse(report.observed_at);
  const close = Date.parse(report.observed?.ledger_close_time);
  if (!Number.isFinite(observed) || !Number.isFinite(close) || captured > observed ||
      captured < close || observed - captured > maxAgeMs) {
    return result('unknown', 'CREDIT_SNAPSHOT_TIME_UNCONFIRMED',
      'Refresh the credit snapshot and confirm it covers the validated payment. Compare timestamps before continuing.');
  }
  if (!complete) return result('unknown', 'CREDIT_SNAPSHOT_INCOMPLETE',
    'Check all posted credits for this transaction in the internal ledger before drawing a conclusion.');
  if (credits.length === 0) return result('missing', 'NO_CREDIT_IN_COMPLETE_SNAPSHOT',
    'Check the posting pipeline and applicable crediting window. The supplied snapshot shows no credit.');
  if (credits.length > 1) return result('multiple', 'MULTIPLE_POSTED_CREDITS',
    'Check how the payment was allocated and investigate possible duplicate credits.');

  const [credit] = credits;
  const assetMatches = sameAsset(credit.asset, report.delivered.asset);
  evidence.checks = [
    { field: 'account', matches: credit.account_ref === expected_account_ref },
    { field: 'asset', matches: assetMatches },
    { field: 'amount', matches: assetMatches ? comparePaymentAmounts(credit.amount, report.delivered.value) === 0 : null },
  ];
  const mismatch = evidence.checks.find(check => check.matches === false);
  if (mismatch) return result('mismatch', 'CREDIT_' + mismatch.field.toUpperCase() + '_MISMATCH',
    'Review the mismatched credit fields in the internal ledger and reconcile the case before closing.');
  return result('matched', 'LEDGER_AND_REPORTED_CREDIT_MATCH',
    'The supplied records agree. Review or close the case under your own policy.', 'no_follow_up');
}
