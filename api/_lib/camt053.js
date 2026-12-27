// ISO 20022 camt.053 (BankToCustomerStatement) reader, versions 001.02 and
// later. Reads elements by local name inside a camt.053 namespace.
// saxes is non-validating and never resolves external entities or DTDs,
// so a statement cannot make this code fetch anything. Input is bounded.
import { SaxesParser } from 'saxes';
import { createHash } from 'node:crypto';

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_ENTRIES = 10000;
const NS = /^urn:iso:std:iso:20022:tech:xsd:camt\.053\.001\.\d{2}$/;
const AMOUNT = /^\d{1,18}(?:\.\d{1,5})?$/;
const CCY = /^[A-Z]{3}$/;

function tree(xml) {
  const parser = new SaxesParser({ xmlns: true, position: false });
  const root = { name: '#root', children: [], text: '' };
  const stack = [root];
  let namespace = null;
  let depth = 0;
  parser.on('doctype', () => { throw new Error('A statement must not contain a DOCTYPE'); });
  parser.on('opentag', tag => {
    if (++depth > 40) throw new Error('Statement nesting is too deep');
    if (stack.length === 1) {
      if (tag.local !== 'Document' || !NS.test(tag.uri)) throw new Error('Not a camt.053 document');
      namespace = tag.uri;
    }
    const node = { name: tag.local, attrs: Object.fromEntries(Object.values(tag.attributes).map(a => [a.local, a.value])), children: [], text: '' };
    stack.at(-1).children.push(node);
    stack.push(node);
  });
  parser.on('text', t => { stack.at(-1).text += t; });
  parser.on('closetag', () => { depth--; stack.pop(); });
  parser.write(xml).close();
  return { document: root.children[0], namespace };
}

const kids = (node, name) => node ? node.children.filter(c => c.name === name) : [];
const kid = (node, ...path) => path.reduce((n, name) => n && kids(n, name)[0], node);
const text = (node, ...path) => { const n = kid(node, ...path); const t = n?.text.trim(); return t ? t : null; };
const date = (node, name) => text(node, name, 'Dt') ?? text(node, name, 'DtTm');

function amount(node) {
  if (!node) return null;
  const value = node.text.trim();
  const currency = node.attrs.Ccy;
  if (!AMOUNT.test(value) || !CCY.test(currency ?? '')) throw new Error(`Invalid amount "${value}" ${currency ?? ''}`.trim());
  return { value, currency };
}
// Booked/pending: plain text in 001.02–001.06, <Cd> from 001.07 on.
const status = ntry => text(ntry, 'Sts', 'Cd') ?? text(ntry, 'Sts');

function references(tx) {
  const refs = kid(tx, 'Refs');
  const fields = {};
  for (const f of ['EndToEndId', 'TxId', 'InstrId', 'MsgId', 'AcctSvcrRef', 'PmtInfId', 'UETR']) {
    const v = text(refs, f);
    if (v && v !== 'NOTPROVIDED') fields[f] = v;
  }
  const rmt = kid(tx, 'RmtInf');
  const unstructured = kids(rmt, 'Ustrd').map(n => n.text.trim()).filter(Boolean);
  const structured = kids(rmt, 'Strd').map(s => text(s, 'CdtrRefInf', 'Ref')).filter(Boolean);
  return { ...fields, ...(unstructured.length ? { remittance: unstructured } : {}), ...(structured.length ? { creditor_reference: structured } : {}) };
}

// One line per transaction detail, or per entry when it has none. A batch
// entry whose details carry no individual amounts gets amount null on each
// line rather than a share of the total.
export function parseCamt053(xml) {
  if (typeof xml !== 'string' || !xml.trim()) throw new Error('Statement is empty');
  const bytes = Buffer.byteLength(xml);
  if (bytes > MAX_BYTES) throw new Error(`Statement exceeds ${MAX_BYTES} bytes`);
  const { document, namespace } = tree(xml);
  const report = kid(document, 'BkToCstmrStmt');
  if (!report) throw new Error('No BkToCstmrStmt in the document');
  const lines = [];
  const statements = kids(report, 'Stmt').map(stmt => {
    const account = text(stmt, 'Acct', 'Id', 'IBAN') ?? text(stmt, 'Acct', 'Id', 'Othr', 'Id');
    const entries = kids(stmt, 'Ntry');
    entries.forEach((ntry, i) => {
      if (lines.length >= MAX_ENTRIES) throw new Error(`Statement exceeds ${MAX_ENTRIES} lines`);
      const entryAmount = amount(kid(ntry, 'Amt'));
      if (!entryAmount) throw new Error(`Entry ${i + 1} has no amount`);
      const direction = text(ntry, 'CdtDbtInd');
      if (direction !== 'CRDT' && direction !== 'DBIT') throw new Error(`Entry ${i + 1} has no credit/debit indicator`);
      const details = kids(ntry, 'NtryDtls').flatMap(d => kids(d, 'TxDtls'));
      const common = {
        statement_id: text(stmt, 'Id'),
        account,
        entry_index: i + 1,
        entry_reference: text(ntry, 'NtryRef') ?? text(ntry, 'AcctSvcrRef'),
        entry_amount: entryAmount,
        direction,
        status: status(ntry),
        reversal: text(ntry, 'RvslInd') === 'true',
        booking_date: date(ntry, 'BookgDt'),
        value_date: date(ntry, 'ValDt'),
      };
      if (!details.length) {
        lines.push({ ...common, amount: entryAmount, references: { ...(text(ntry, 'AcctSvcrRef') ? { AcctSvcrRef: text(ntry, 'AcctSvcrRef') } : {}) } });
        return;
      }
      for (const tx of details) {
        const own = amount(kid(tx, 'Amt')) ?? amount(kid(tx, 'AmtDtls', 'TxAmt', 'Amt'));
        const txDirection = text(tx, 'CdtDbtInd');
        lines.push({ ...common, ...(txDirection ? { direction: txDirection } : {}), amount: own ?? (details.length === 1 ? entryAmount : null), references: references(tx) });
      }
    });
    return { id: text(stmt, 'Id'), account, electronic_sequence: text(stmt, 'ElctrncSeqNb'), from: text(stmt, 'FrToDt', 'FrDtTm'), to: text(stmt, 'FrToDt', 'ToDtTm'), entries: entries.length };
  });
  return {
    message_id: text(report, 'GrpHdr', 'MsgId'),
    created: text(report, 'GrpHdr', 'CreDtTm'),
    namespace,
    sha256: createHash('sha256').update(xml).digest('hex'),
    statements,
    lines,
  };
}
