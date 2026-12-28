// Stellar payment intent check: the Stellar counterpart of
// settlement-exceptions.js. Same report shape, so the exposure summary and
// historical review treat both networks alike. Facts come from Horizon's
// transaction and operation records; Horizon serves closed ledgers only.
import { isStellarAccountId } from './stellar.js';

export const RULE_VERSION = 'stellar-settlement.v2';
export const HASH = /^[A-Fa-f0-9]{64}$/;
const PAYMENT_TYPES = new Set(['payment', 'path_payment_strict_receive', 'path_payment_strict_send']);
const CODE = /^[A-Za-z0-9]{1,12}$/;
const MAX_STROOPS = 9223372036854775807n;

// Stellar amounts have exactly seven decimal places (stroops).
function stroops(value) {
  if (typeof value !== 'string' || !/^\d{1,12}(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const n = BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, '0'));
  return n > MAX_STROOPS ? null : n;
}
const isUint64 = v => typeof v === 'string' && /^(0|[1-9]\d{0,19})$/.test(v) && BigInt(v) <= 18446744073709551615n;

export function validateStellarAsset(asset) {
  if (asset?.kind === 'native') return { kind: 'native' };
  if (asset?.kind !== 'issued' || typeof asset.code !== 'string' || !CODE.test(asset.code) || !isStellarAccountId(asset.issuer)) {
    throw new Error('Choose native XLM or an issued asset with a 1–12 character code and a G-address issuer');
  }
  return { kind: 'issued', code: asset.code, issuer: asset.issuer };
}

function validateMemo(memo) {
  if (memo === undefined || memo === null) return null;
  const { type, value } = memo;
  if (type === 'id' && isUint64(value)) return { type, value };
  if (type === 'text' && typeof value === 'string' && Buffer.byteLength(value) >= 1 && Buffer.byteLength(value) <= 28) return { type, value };
  if ((type === 'hash' || type === 'return') && typeof value === 'string' && /^[A-Fa-f0-9]{64}$/.test(value)) return { type, value: value.toLowerCase() };
  throw new Error('Memo must be {type:"id"|"text"|"hash"|"return", value}');
}

export function validateStellarExpectation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expectation required');
  const { invoice_id, destination, memo, expected_amount, asset, source } = input;
  if (typeof invoice_id !== 'string' || !invoice_id.trim() || invoice_id.length > 80 || /[\x00-\x1f]/.test(invoice_id)) throw new Error('Invoice reference must be 1–80 characters');
  if (!isStellarAccountId(destination)) throw new Error('Valid G-address destination required');
  if (source !== undefined && !isStellarAccountId(source)) throw new Error('Expected sender must be a valid G-address');
  const amount = stroops(expected_amount);
  if (amount === null || amount <= 0n) throw new Error('Expected amount must be a positive decimal with at most seven places');
  const m = validateMemo(memo);
  return { invoice_id: invoice_id.trim(), destination, ...(m ? { memo: m } : {}), ...(source === undefined ? {} : { source }), expected_amount, asset: validateStellarAsset(asset) };
}

// Operations that can move value to an account in a form this module does not
// read. When one could explain the payment, the answer is "cannot tell", not
// "not paid".
const UNREAD_TRANSFERS = new Set(['invoke_host_function', 'create_claimable_balance', 'claim_claimable_balance', 'create_account', 'account_merge']);

const assetOf = op => op.asset_type === 'native' ? { kind: 'native' } : { kind: 'issued', code: op.asset_code, issuer: op.asset_issuer };
const sameAsset = (a, b) => a.kind === b.kind && (a.kind === 'native' || (a.code === b.code && a.issuer === b.issuer));
// Horizon returns hash and return memos base64-encoded; compare as hex.
function memoOf(tx) {
  if (tx.memo_type === 'none') return null;
  if (tx.memo_type === 'hash' || tx.memo_type === 'return') return { type: tx.memo_type, value: Buffer.from(String(tx.memo), 'base64').toString('hex') };
  return { type: tx.memo_type, value: String(tx.memo) };
}
const sameMemo = (a, b) => (a === null && b === null) || (a !== null && b !== null && a.type === b.type && a.value === b.value);

function checksFor(invoice, observed, stage) {
  const o = observed || {};
  const unavailable = stage === 'unresolved';
  const row = (field, asserted, seen, result) => ({ field, asserted, observed: unavailable ? null : seen, result: unavailable ? (asserted === undefined ? 'NOT_ASSERTED' : 'UNAVAILABLE') : result });
  const delivered = o.delivered;
  const late = stage === 'stopped' ? 'NOT_EVALUATED' : 'UNAVAILABLE';
  const assetOk = delivered ? sameAsset(delivered.asset, invoice.asset) : null;
  return [
    row('destination', invoice.destination, o.destination ?? null, o.destination == null ? late : o.destination === invoice.destination ? 'MATCH' : 'MISMATCH'),
    row('memo', invoice.memo ?? null, o.memo ?? null, sameMemo(invoice.memo ?? null, o.memo ?? null) ? 'MATCH' : 'MISMATCH'),
    invoice.source === undefined ? { field: 'source', asserted: null, observed: unavailable ? null : o.source ?? null, result: 'NOT_ASSERTED' }
      : row('source', invoice.source, o.source ?? null, o.source == null ? late : o.source === invoice.source ? 'MATCH' : 'MISMATCH'),
    row('asset', invoice.asset, delivered ? delivered.asset : null, delivered ? (assetOk ? 'MATCH' : 'MISMATCH') : late),
    row('amount', invoice.expected_amount, delivered ? delivered.value : null, delivered ? (assetOk ? (stroops(delivered.value) === stroops(invoice.expected_amount) ? 'MATCH' : 'MISMATCH') : 'NOT_EVALUATED') : late),
  ];
}

// `record` is { transaction, operations } as Horizon serves them for one
// hash. `operationId` optionally names the operation when a transaction
// holds several payments to the same destination.
export function evaluateStellarSettlement(expectation, record, hash, operationId) {
  const invoice = validateStellarExpectation(expectation);
  const tx = record?.transaction ?? {};
  const base = { rule_version: RULE_VERSION, network: 'Stellar Pubnet', transaction_hash: hash.toLowerCase(), expectation: invoice, ledger_index: Number.isSafeInteger(tx.ledger) ? tx.ledger : null, validated: false, findings: [], delivered: null };
  let observed = null;
  const finish = (status, findings, stage) => ({ ...base, status, findings, provenance: { asserted: 'caller', observed: observed ? 'horizon_closed_ledger' : 'unavailable' }, observed, checks: checksFor(invoice, observed, stage) });
  const outcome = (status, code, stage) => finish(status, [...base.findings, code], stage);

  if (String(tx.hash ?? '').toLowerCase() !== base.transaction_hash) return outcome('UNRESOLVED', 'TRANSACTION_ID_UNCONFIRMED', 'unresolved');
  if (!base.ledger_index || base.ledger_index <= 0 || typeof tx.successful !== 'boolean') return outcome('UNRESOLVED', 'CLOSED_LEDGER_UNCONFIRMED', 'unresolved');
  base.validated = true;
  const ops = Array.isArray(record.operations) ? record.operations : null;
  if (!ops || ops.length !== tx.operation_count || ops.some(op => op.transaction_hash !== tx.hash)) return outcome('UNRESOLVED', 'OPERATIONS_INCOMPLETE', 'unresolved');

  const payments = ops.filter(op => PAYMENT_TYPES.has(op.type));
  let op;
  if (operationId !== undefined) {
    op = ops.find(o => o.id === operationId);
    if (!op) return outcome('UNRESOLVED', 'OPERATION_NOT_IN_TRANSACTION', 'unresolved');
  } else {
    const toPayee = payments.filter(o => o.to === invoice.destination);
    if (toPayee.length > 1) return outcome('UNRESOLVED', 'MULTIPLE_PAYMENTS_TO_DESTINATION', 'unresolved');
    op = toPayee[0] ?? (payments.length === 1 ? payments[0] : null);
  }
  observed = {
    transaction_type: op?.type ?? null,
    operation_id: op?.id ?? null,
    transaction_result: tx.successful ? 'successful' : 'failed',
    source: op ? (op.from ?? op.source_account ?? null) : null,
    destination: op?.to ?? null,
    destination_muxed_id: op?.to_muxed_id ?? null,
    memo: memoOf(tx),
    delivered: null,
    ledger_index: base.ledger_index,
    ledger_close_time: typeof tx.created_at === 'string' ? new Date(tx.created_at).toISOString() : null,
  };
  if (!tx.successful) return outcome('EXCEPTION', 'PAYMENT_FAILED', 'stopped');
  const reachedPayee = PAYMENT_TYPES.has(op?.type) && op.to === invoice.destination;
  const candidates = operationId === undefined ? ops : [op];
  if (!reachedPayee && candidates.some(o => UNREAD_TRANSFERS.has(o.type))) return outcome('UNRESOLVED', 'TRANSFER_TYPE_NOT_READ', 'unresolved');
  if (!op) return outcome('EXCEPTION', payments.length ? 'DESTINATION_MISMATCH' : 'NOT_A_PAYMENT', 'stopped');
  if (!PAYMENT_TYPES.has(op.type)) return outcome('EXCEPTION', 'NOT_A_PAYMENT', 'stopped');
  if (op.to !== invoice.destination) base.findings.push('DESTINATION_MISMATCH');
  if (!sameMemo(invoice.memo ?? null, observed.memo)) base.findings.push('MEMO_MISMATCH');
  if (invoice.source !== undefined && observed.source !== invoice.source) base.findings.push('SOURCE_MISMATCH');
  // For path payments Horizon's `amount` is what the destination received.
  const value = stroops(op.amount);
  if (value === null) return outcome('UNRESOLVED', 'DELIVERED_AMOUNT_UNAVAILABLE', 'missing');
  base.delivered = { asset: assetOf(op), value: op.amount };
  observed.delivered = base.delivered;
  if (!sameAsset(base.delivered.asset, invoice.asset)) base.findings.push('ASSET_MISMATCH');
  else {
    const d = value - stroops(invoice.expected_amount);
    if (d < 0n) base.findings.push('UNDERPAYMENT');
    if (d > 0n) base.findings.push('OVERPAYMENT');
  }
  return finish(base.findings.length ? 'EXCEPTION' : 'MATCHED', base.findings.length ? base.findings : ['EXACT_LEDGER_MATCH'], 'complete');
}

export function unresolvedStellarSettlement(expectation, hash, code) {
  const invoice = validateStellarExpectation(expectation);
  return { rule_version: RULE_VERSION, network: 'Stellar Pubnet', transaction_hash: hash.toLowerCase(), expectation: invoice, ledger_index: null, validated: false, findings: [code], delivered: null, status: 'UNRESOLVED', provenance: { asserted: 'caller', observed: 'unavailable' }, observed: null, checks: checksFor(invoice, null, 'unresolved') };
}
