// Match the buyer's asserted bank leg of each payment with lines in their
// own camt.053 statements. Deterministic. The bank amount is compared only
// with the bank amount the buyer asserted: fiat and on-chain amounts are
// never compared with each other, because that needs a rate.
export const SCHEMA = 'noshashi.statement-match.v1';
export const LIMITATION = 'Statements are buyer-supplied files and are not retrieved from or confirmed with the bank. A line found in a statement shows what that file says; a line not found may sit outside the statement period. Fiat and on-chain amounts are not compared with each other.';

const AMOUNT = /^\d{1,18}(?:\.\d{1,5})?$/;
const SCALE = 5;
const units = v => { const [w, f = ''] = v.split('.'); return BigInt(w) * 10n ** BigInt(SCALE) + BigInt(f.padEnd(SCALE, '0')); };
const show = n => { const s = (n < 0n ? -n : n).toString().padStart(SCALE + 1, '0'); const f = s.slice(-SCALE).replace(/0+$/, ''); return (n < 0n ? '-' : '') + s.slice(0, -SCALE) + (f ? '.' + f : ''); };

export function validateStatementLeg(leg) {
  if (!leg || typeof leg !== 'object' || Array.isArray(leg)) throw new Error('statement must be an object');
  const { reference, currency, amount, direction } = leg;
  if (typeof reference !== 'string' || !reference.trim() || reference.length > 140) throw new Error('statement.reference must be 1–140 characters');
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) throw new Error('statement.currency must be an ISO 4217 code');
  if (typeof amount !== 'string' || !AMOUNT.test(amount) || units(amount) <= 0n) throw new Error('statement.amount must be a positive decimal with at most five places');
  if (direction !== 'CRDT' && direction !== 'DBIT') throw new Error('statement.direction must be CRDT or DBIT');
  return { reference: reference.trim(), currency, amount, direction };
}

// A reference matches a structured field exactly, or a whole
// whitespace-separated token of unstructured remittance text.
function carries(line, reference) {
  const r = line.references;
  const fields = ['EndToEndId', 'TxId', 'InstrId', 'MsgId', 'AcctSvcrRef', 'PmtInfId', 'UETR'].filter(f => r[f] === reference);
  if (r.creditor_reference?.includes(reference)) fields.push('creditor_reference');
  if (r.remittance?.some(t => t.split(/\s+/).includes(reference))) fields.push('remittance');
  return fields;
}

export function matchStatements(legs, files) {
  const lines = files.flatMap((f, fi) => f.lines.map((l, li) => ({ ...l, file: fi, line_index: li })));
  const used = new Set();
  const byRef = new Map();
  const results = legs.map(({ invoice_id, transaction_hash, leg }) => {
    const hits = lines.map(l => ({ l, fields: carries(l, leg.reference) })).filter(h => h.fields.length);
    const base = { invoice_id, transaction_hash, asserted: leg, findings: [], line: null };
    byRef.set(leg.reference, (byRef.get(leg.reference) ?? 0) + 1);
    if (!hits.length) return { ...base, status: 'NOT_FOUND', findings: ['STATEMENT_ENTRY_NOT_FOUND'] };
    if (hits.length > 1) return { ...base, status: 'UNRESOLVED', findings: ['STATEMENT_REFERENCE_AMBIGUOUS'], candidates: hits.map(h => ({ file: h.l.file, line_index: h.l.line_index, matched_on: h.fields })) };
    const { l, fields } = hits[0];
    used.add(`${l.file}:${l.line_index}`);
    const line = { file: l.file, line_index: l.line_index, statement_id: l.statement_id, account: l.account, matched_on: fields, amount: l.amount, direction: l.direction, status: l.status, reversal: l.reversal, booking_date: l.booking_date, value_date: l.value_date, entry_reference: l.entry_reference };
    const findings = [];
    let difference = null;
    if (l.direction !== leg.direction) findings.push('STATEMENT_DIRECTION_MISMATCH');
    if (l.reversal) findings.push('STATEMENT_REVERSAL');
    if (l.status !== 'BOOK') findings.push('STATEMENT_NOT_BOOKED');
    if (!l.amount) findings.push('STATEMENT_AMOUNT_UNAVAILABLE');
    else if (l.amount.currency !== leg.currency) findings.push('STATEMENT_CURRENCY_MISMATCH');
    else {
      const d = units(l.amount.value) - units(leg.amount);
      difference = show(d);
      if (d < 0n) findings.push('STATEMENT_UNDERPAYMENT');
      if (d > 0n) findings.push('STATEMENT_OVERPAYMENT');
    }
    return { ...base, line, difference, status: findings.length ? 'EXCEPTION' : 'MATCHED', findings: findings.length ? findings : ['STATEMENT_EXACT_MATCH'] };
  });

  const totals = new Map();
  const t = c => totals.get(c) ?? totals.set(c, { currency: c, asserted: 0n, booked: 0n, shortfall: 0n, excess: 0n, matched: 0, exceptions: 0, not_found: 0, unresolved: 0 }).get(c);
  for (const r of results) {
    const g = t(r.asserted.currency);
    g.asserted += units(r.asserted.amount);
    if (r.status === 'NOT_FOUND') { g.not_found += 1; continue; }
    if (r.status === 'UNRESOLVED') { g.unresolved += 1; continue; }
    r.status === 'MATCHED' ? g.matched += 1 : g.exceptions += 1;
    const ok = r.line.amount?.currency === r.asserted.currency && r.line.status === 'BOOK' && !r.line.reversal && r.line.direction === r.asserted.direction;
    if (!ok) continue;
    g.booked += units(r.line.amount.value);
    const d = units(r.line.amount.value) - units(r.asserted.amount);
    if (d < 0n) g.shortfall += -d;
    if (d > 0n) g.excess += d;
  }
  // Lines in the files that no payment in the review accounts for.
  const unmatched = new Map();
  for (const l of lines) {
    if (used.has(`${l.file}:${l.line_index}`) || !l.amount) continue;
    const key = `${l.amount.currency}:${l.direction}`;
    const u = unmatched.get(key) ?? { currency: l.amount.currency, direction: l.direction, lines: 0, total: 0n };
    u.lines += 1; u.total += units(l.amount.value);
    unmatched.set(key, u);
  }
  return {
    schema: SCHEMA,
    files: files.map(f => ({ message_id: f.message_id, created: f.created, namespace: f.namespace, sha256: f.sha256, statements: f.statements, lines: f.lines.length })),
    summary: {
      by_currency: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)).map(g => ({ ...g, asserted: show(g.asserted), booked: show(g.booked), shortfall: show(g.shortfall), excess: show(g.excess) })),
      references_used_twice: [...byRef].filter(([, n]) => n > 1).map(([reference, n]) => ({ reference, payments: n })),
      lines_not_in_review: [...unmatched.values()].sort((a, b) => (a.currency + a.direction).localeCompare(b.currency + b.direction)).map(u => ({ ...u, total: show(u.total) })),
    },
    legs: results,
    limitation: LIMITATION,
  };
}
