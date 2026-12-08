import { isValidClassicAddress } from './classic-address.js';
// v2 adds the optional expected-sender assertion (SOURCE_MISMATCH), the
// per-field checks table, observed ledger context and the not-found state.
// The v1 rules are unchanged: a v1 request without `source` gets the same
// status and findings.
export const RULE_VERSION = 'settlement-exceptions.v2';
const RIPPLE_EPOCH = 946684800;
const PARTIAL = 0x00020000;
export const HASH = /^[A-Fa-f0-9]{64}$/;
const currency = value => /^[a-fA-F0-9]{40}$/.test(value) ? value.toUpperCase() : value;
// Bounded, exact coefficients; no floating-point amounts.
function decimal(value, scientific = false) {
  if (typeof value !== 'string' || value.length > 180) throw new Error('Invalid decimal');
  const m = value.match(scientific ? /^(\d{1,96})(?:\.(\d{1,96}))?(?:[eE]([+-]?\d{1,3}))?$/ : /^(\d{1,96})(?:\.(\d{1,96}))?$/);
  if (!m) throw new Error('Use a positive decimal string, without separators');
  const exponent = Number(m[3] || 0), scale = (m[2] || '').length - exponent;
  if (Math.abs(exponent) > 96 || scale > 96 || scale < -96) throw new Error('Decimal out of range');
  return BigInt(m[1] + (m[2] || '')) * 10n ** BigInt(96 - scale);
}
export function validateExpectation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expectation required');
  const { invoice_id, destination, destination_tag, expected_amount, asset, source } = input;
  if (typeof invoice_id !== 'string' || !invoice_id.trim() || invoice_id.length > 80 || /[\x00-\x1f]/.test(invoice_id)) throw new Error('Invoice reference must be 1–80 characters');
  if (typeof destination !== 'string' || !isValidClassicAddress(destination)) throw new Error('Valid classic destination required');
  if (source !== undefined && (typeof source !== 'string' || !isValidClassicAddress(source))) throw new Error('Expected sender must be a valid classic address');
  if (destination_tag !== undefined && (!Number.isInteger(destination_tag) || destination_tag < 0 || destination_tag > 4294967295)) throw new Error('Destination tag must be an unsigned 32-bit integer');
  if (decimal(expected_amount) <= 0n) throw new Error('Expected amount must be positive');
  const normalizedAsset = validatePaymentAsset(asset);
  if (asset.kind === 'xrp' && (expected_amount.split('.')[1] || '').length > 6) throw new Error('XRP supports at most six decimal places');
  return { invoice_id: invoice_id.trim(), destination, ...(destination_tag === undefined ? {} : { destination_tag }), ...(source === undefined ? {} : { source }), expected_amount, asset: normalizedAsset };
}
export function validatePaymentAsset(asset) {
  if (!asset || !['xrp', 'issued'].includes(asset.kind)) throw new Error('Choose XRP or an issued asset');
  let normalizedAsset = { kind: 'xrp' };
  if (asset.kind === 'issued') {
    if (typeof asset.currency !== 'string' || !/^(?:[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}|[A-Fa-f0-9]{40})$/.test(asset.currency) || asset.currency === 'XRP' || /^0{40}$/.test(asset.currency)) throw new Error('Use the raw issued currency code (not XRP)');
    if (typeof asset.issuer !== 'string' || !isValidClassicAddress(asset.issuer)) throw new Error('Valid issuer required');
    normalizedAsset = { kind: 'issued', currency: currency(asset.currency), issuer: asset.issuer };
  }
  return normalizedAsset;
}

function delivered(raw) {
  if (typeof raw === 'string' && /^\d{1,30}$/.test(raw)) {
    const padded = raw.padStart(7, '0');
    return { asset: { kind: 'xrp' }, value: `${padded.slice(0, -6)}.${padded.slice(-6)}` };
  }
  if (raw && typeof raw === 'object' && typeof raw.currency === 'string' && typeof raw.issuer === 'string') {
    decimal(raw.value, true);
    return { asset: { kind: 'issued', currency: currency(raw.currency), issuer: raw.issuer }, value: raw.value };
  }
  throw new Error('Delivered amount unavailable or unsupported');
}
// Ledger close time as the node reported it: API v2 gives close_time_iso,
// v1 gives `date` in seconds since the XRPL epoch (2000-01-01T00:00:00Z).
function closeTime(result, tx) {
  if (typeof result.close_time_iso === 'string' && !Number.isNaN(Date.parse(result.close_time_iso))) return new Date(result.close_time_iso).toISOString();
  const date = tx.date ?? result.date;
  return Number.isSafeInteger(date) && date >= 0 ? new Date((date + RIPPLE_EPOCH) * 1000).toISOString() : null;
}
export const sameAsset = (a, b) => a.kind === b.kind && (a.kind === 'xrp' || (a.currency === b.currency && a.issuer === b.issuer));
export function comparePaymentAmounts(left, right) {
  const a = decimal(left, true);
  const b = decimal(right, true);
  return a === b ? 0 : a < b ? -1 : 1;
}
// One row per caller assertion. `asserted` is what the caller supplied (never
// read from the ledger); `observed` is what the validated transaction shows.
function checksFor(invoice, observed, stage) {
  const unavailable = stage === 'unresolved';
  const row = (field, asserted, seen, result) => ({ field, asserted, observed: unavailable ? null : seen, result: unavailable ? (asserted === undefined ? 'NOT_ASSERTED' : 'UNAVAILABLE') : result });
  const o = observed || {};
  const rows = [
    row('destination', invoice.destination, o.destination ?? null, o.destination == null ? 'UNAVAILABLE' : o.destination === invoice.destination ? 'MATCH' : 'MISMATCH'),
    // An absent tag is itself an assertion: the payment should carry none.
    row('destination_tag', invoice.destination_tag ?? null, o.destination_tag ?? null, (o.destination_tag ?? null) === (invoice.destination_tag ?? null) ? 'MATCH' : 'MISMATCH'),
    invoice.source === undefined ? { field: 'source', asserted: null, observed: unavailable ? null : o.source ?? null, result: 'NOT_ASSERTED' }
      : row('source', invoice.source, o.source ?? null, o.source == null ? 'UNAVAILABLE' : o.source === invoice.source ? 'MATCH' : 'MISMATCH'),
  ];
  const delivered = o.delivered;
  const late = stage === 'stopped' ? 'NOT_EVALUATED' : 'UNAVAILABLE';
  const assetOk = delivered ? sameAsset(delivered.asset, invoice.asset) : null;
  rows.push(row('asset', invoice.asset, delivered ? delivered.asset : null, delivered ? (assetOk ? 'MATCH' : 'MISMATCH') : late));
  let amount = late;
  if (delivered) amount = assetOk ? (decimal(delivered.value, true) === decimal(invoice.expected_amount) ? 'MATCH' : 'MISMATCH') : 'NOT_EVALUATED';
  rows.push(row('amount', invoice.expected_amount, delivered ? delivered.value : null, amount));
  return rows;
}
export function evaluateSettlement(expectation, result, hash) {
  const invoice = validateExpectation(expectation), tx = result.tx_json || result;
  const base = { rule_version: RULE_VERSION, transaction_hash: hash, expectation: invoice, ledger_index: result.ledger_index ?? tx.ledger_index ?? null, validated: result.validated === true, findings: [], delivered: null };
  let observed = null;
  const finish = (status, findings, stage) => ({ ...base, status, findings, provenance: { asserted: 'caller', observed: observed ? 'validated_xrpl_transaction' : 'unavailable' }, observed, checks: checksFor(invoice, observed, stage) });
  const outcome = (status, code, stage) => finish(status, [...base.findings, code], stage);
  const returnedHash = result.hash ?? tx.hash;
  if (!returnedHash || returnedHash.toUpperCase() !== hash.toUpperCase()) return outcome('UNRESOLVED', 'TRANSACTION_ID_UNCONFIRMED', 'unresolved');
  if (result.validated !== true || !Number.isSafeInteger(base.ledger_index) || base.ledger_index <= 0) return outcome('UNRESOLVED', 'VALIDATED_LEDGER_UNCONFIRMED', 'unresolved');
  const meta = result.meta && typeof result.meta === 'object' ? result.meta : null;
  // Facts only from here: a validated transaction with a confirmed identity.
  observed = {
    transaction_type: typeof tx.TransactionType === 'string' ? tx.TransactionType : null,
    transaction_result: typeof meta?.TransactionResult === 'string' ? meta.TransactionResult : null,
    source: typeof tx.Account === 'string' ? tx.Account : null,
    destination: typeof tx.Destination === 'string' ? tx.Destination : null,
    destination_tag: Number.isInteger(tx.DestinationTag) ? tx.DestinationTag : null,
    partial_payment_flag: (Number(tx.Flags || 0) & PARTIAL) !== 0,
    delivered: null,
    ledger_index: base.ledger_index,
    ledger_close_time: closeTime(result, tx),
  };
  if (tx.TransactionType !== 'Payment') return outcome('EXCEPTION', 'NOT_A_PAYMENT', 'stopped');
  if (!meta || typeof meta.TransactionResult !== 'string') return outcome('UNRESOLVED', 'RESULT_UNAVAILABLE', 'missing');
  if (meta.TransactionResult !== 'tesSUCCESS') return outcome('EXCEPTION', 'PAYMENT_FAILED', 'stopped');
  if (tx.Destination !== invoice.destination) base.findings.push('DESTINATION_MISMATCH');
  if (tx.DestinationTag !== invoice.destination_tag) base.findings.push('DESTINATION_TAG_MISMATCH');
  if (invoice.source !== undefined && tx.Account !== invoice.source) base.findings.push('SOURCE_MISMATCH');
  try { base.delivered = delivered(meta.delivered_amount); }
  catch { return outcome('UNRESOLVED', 'DELIVERED_AMOUNT_UNAVAILABLE', 'missing'); }
  observed.delivered = base.delivered;
  const actual = base.delivered.asset;
  if (!sameAsset(actual, invoice.asset)) base.findings.push('ASSET_MISMATCH');
  else {
    const difference = decimal(base.delivered.value, true) - decimal(invoice.expected_amount);
    if (difference < 0n) base.findings.push('UNDERPAYMENT');
    if (difference > 0n) base.findings.push('OVERPAYMENT');
  }
  if (observed.partial_payment_flag) base.findings.push('PARTIAL_PAYMENT_FLAG');
  return finish(base.findings.length ? 'EXCEPTION' : 'MATCHED', base.findings.length ? base.findings : ['EXACT_LEDGER_MATCH'], 'complete');
}
// The queried node had no record of the hash. Public nodes keep limited
// history, so this is missing evidence, not proof the payment never happened.
export function unresolvedSettlement(expectation, hash, code) {
  const invoice = validateExpectation(expectation);
  return { rule_version: RULE_VERSION, transaction_hash: hash, expectation: invoice, ledger_index: null, validated: false, findings: [code], delivered: null, status: 'UNRESOLVED', provenance: { asserted: 'caller', observed: 'unavailable' }, observed: null, checks: checksFor(invoice, null, 'unresolved') };
}
