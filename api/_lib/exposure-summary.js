// Dollar-exposure summary over a batch of settlement-check reports
// (evaluateSettlement output). Deterministic: every figure is a sum of
// ledger-observed delivered amounts and caller-asserted expected amounts,
// grouped by asset. Amounts in different assets are never added together,
// and nothing is converted to USD: a price would be an estimate.
import { RULE_VERSION as XRPL_RULES } from './settlement-exceptions.js';
import { RULE_VERSION as STELLAR_RULES } from './stellar-settlement.js';

const NETWORKS = { [XRPL_RULES]: 'XRPL Mainnet', [STELLAR_RULES]: 'Stellar Pubnet' };

export const SCHEMA = 'noshashi.exposure-summary.v1';
export const LIMITATION = 'Sums of caller-asserted expected amounts and ledger-observed delivered amounts, per asset. No currency conversion. Unresolved payments are counted separately and contribute nothing to shortfall or excess: missing evidence is not a loss. A shortfall is a difference between an assertion and the ledger, not a determination of fault, fraud or recoverability.';

const SCALE = 96n;
function toUnits(value) {
  const m = /^(\d{1,96})(?:\.(\d{1,96}))?(?:[eE]([+-]?\d{1,3}))?$/.exec(String(value));
  if (!m) throw new Error('Invalid decimal');
  const exponent = Number(m[3] || 0);
  const shift = SCALE - BigInt((m[2] || '').length) + BigInt(exponent);
  if (shift < 0n || shift > 192n) throw new Error('Decimal out of range');
  return BigInt(m[1] + (m[2] || '')) * 10n ** shift;
}
function fromUnits(units) {
  const sign = units < 0n ? '-' : '';
  const digits = (units < 0n ? -units : units).toString().padStart(Number(SCALE) + 1, '0');
  const whole = digits.slice(0, -Number(SCALE));
  const fraction = digits.slice(-Number(SCALE)).replace(/0+$/, '');
  return sign + whole + (fraction ? '.' + fraction : '');
}

const assetName = a => a.kind === 'xrp' ? 'XRP' : a.kind === 'native' ? 'XLM' : `${a.currency ?? a.code}.${a.issuer}`;
const assetKey = (network, a) => `${network}:${assetName(a)}`;
const AMOUNT_FINDINGS = new Set(['UNDERPAYMENT', 'OVERPAYMENT']);
// Findings where the delivered funds did not reach the asserted payee or
// asset: the whole expected amount is unaccounted for, not a difference.
const MISDIRECTED = new Set(['DESTINATION_MISMATCH', 'ASSET_MISMATCH', 'NOT_A_PAYMENT', 'PAYMENT_FAILED']);

export function exposureSummary(reports) {
  if (!Array.isArray(reports) || !reports.length) throw new Error('At least one settlement report is required');
  const groups = new Map();
  const seen = new Map();
  const group = (network, asset) => {
    const key = assetKey(network, asset);
    if (!groups.has(key)) groups.set(key, {
      network, asset, payments: 0, matched: 0, exceptions: 0, unresolved: 0,
      expected: 0n, expected_evaluated: 0n, delivered: 0n, shortfall: 0n, excess: 0n, unaccounted: 0n,
      by_finding: new Map(), lines: [],
    });
    return groups.get(key);
  };

  for (const r of reports) {
    const network = NETWORKS[r?.rule_version];
    if (!network || !r.expectation?.asset) throw new Error(`Each report must come from ${Object.keys(NETWORKS).join(' or ')}`);
    const g = group(network, r.expectation.asset);
    const expected = toUnits(r.expectation.expected_amount);
    g.payments += 1;
    g.expected += expected;
    const hash = network === 'XRPL Mainnet' ? String(r.transaction_hash).toUpperCase() : String(r.transaction_hash).toLowerCase();
    const seenKey = `${network}:${hash}`;
    seen.set(seenKey, (seen.get(seenKey) ?? 0) + 1);

    if (r.status === 'UNRESOLVED') { g.unresolved += 1; continue; }
    g.expected_evaluated += expected;
    const sameAsset = r.delivered && !r.findings.includes('ASSET_MISMATCH');
    const deliveredUnits = sameAsset ? toUnits(r.delivered.value) : 0n;
    if (sameAsset && !r.findings.includes('DESTINATION_MISMATCH')) g.delivered += deliveredUnits;
    if (r.status === 'MATCHED') { g.matched += 1; continue; }

    g.exceptions += 1;
    const misdirected = r.findings.some(f => MISDIRECTED.has(f));
    let difference = null;
    if (misdirected) {
      g.unaccounted += expected;
    } else if (sameAsset) {
      const d = deliveredUnits - expected;
      if (d < 0n) g.shortfall += -d;
      if (d > 0n) g.excess += d;
      difference = d;
    }
    for (const f of r.findings) {
      const row = g.by_finding.get(f) ?? { count: 0, amount: 0n };
      row.count += 1;
      if (AMOUNT_FINDINGS.has(f) && difference !== null) row.amount += difference < 0n ? -difference : difference;
      if (MISDIRECTED.has(f)) row.amount += expected;
      g.by_finding.set(f, row);
    }
    g.lines.push({
      transaction_hash: hash,
      invoice_id: r.expectation.invoice_id,
      ledger_index: r.ledger_index,
      findings: r.findings,
      expected_amount: r.expectation.expected_amount,
      delivered_amount: r.delivered ? r.delivered.value : null,
      difference: difference === null ? null : fromUnits(difference),
      exposure_basis: misdirected ? 'whole_expected_amount' : difference === null ? 'none' : 'difference',
    });
  }

  const assets = [...groups.values()].map(g => ({
    network: g.network,
    asset: g.asset,
    payments: g.payments,
    matched: g.matched,
    exceptions: g.exceptions,
    unresolved: g.unresolved,
    expected_total: fromUnits(g.expected),
    expected_total_evaluated: fromUnits(g.expected_evaluated),
    delivered_total: fromUnits(g.delivered),
    shortfall_total: fromUnits(g.shortfall),
    excess_total: fromUnits(g.excess),
    unaccounted_total: fromUnits(g.unaccounted),
    by_finding: Object.fromEntries([...g.by_finding].sort(([a], [b]) => a.localeCompare(b))
      .map(([f, row]) => [f, { count: row.count, amount: AMOUNT_FINDINGS.has(f) || MISDIRECTED.has(f) ? fromUnits(row.amount) : null }])),
    exception_lines: g.lines,
  })).sort((a, b) => assetKey(a.network, a.asset).localeCompare(assetKey(b.network, b.asset)));

  const reused = [...seen].filter(([, n]) => n > 1).map(([key, n]) => { const i = key.lastIndexOf(':'); return { network: key.slice(0, i), transaction_hash: key.slice(i + 1), invoices: n }; });
  return {
    schema: SCHEMA,
    rule_versions: [...new Set(reports.map(r => r.rule_version))].sort(),
    payments: reports.length,
    assets,
    reused_transactions: reused,
    limitation: LIMITATION,
  };
}
