#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HASH, comparePaymentAmounts, evaluateSettlement, sameAsset, validateExpectation, validatePaymentAsset } from '../api/_lib/settlement-exceptions.js';
import { parseAmount } from '../api/_lib/delivered.js';
import { isValidClassicAddress } from '../api/_lib/classic-address.js';

const INPUT = 'noshashi.xrpl-payout-input.v1';
const REVIEW = 'noshashi.xrpl-payout-review.v1';
const LIMIT = 1_048_576;
const sha = data => 'sha256:' + createHash('sha256').update(canonical(data)).digest('hex');
const fingerprint = (kind, value) => sha([kind,value]);
function canonical(x) {
  if (Array.isArray(x)) return '['+x.map(canonical).join(',')+']';
  if (x !== null && typeof x === 'object') return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
function object(x) {
  if (!x || typeof x!=='object' || Array.isArray(x)) throw new Error('Expected an object.');
  return x;
}
function fields(x, allowed) {
  if (Object.keys(object(x)).some(k=>!allowed.includes(k))) throw new Error('Unexpected input field; use only the redacted schema.');
  return x;
}
function hash(x) {
  if (typeof x!=='string' || !HASH.test(x)) throw new Error('Expected a 64-character transaction hash.');
  return x.toUpperCase();
}
function opaque(x) {
  if (typeof x!=='string' || !/^[A-Za-z0-9_.:-]{1,80}$/.test(x)) throw new Error('Use an opaque redacted reference of 1–80 characters.');
  return x;
}
function asset(x) {
  return validatePaymentAsset(fields(x,['kind','currency','issuer']));
}
function amount(x,a) {
  if (typeof x!=='string' || !/^[0-9]{1,96}(?:\.[0-9]{1,96})?$/.test(x) ||
      comparePaymentAmounts(x,'0')<=0 || (a.kind==='xrp' && /\.[0-9]{7}/.test(x))) {
    throw new Error('Use a positive amount string in asset units (XRP: up to six fractional digits).');
  }
  return x;
}
const uint32 = x => Number.isInteger(x) && x>=0 && x<=0xffffffff;
const date = x => typeof x==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString()===x;

// Copy only the required tx response fields. No memo, signature, metadata nodes, or request headers survive.
function receipt(input) {
  if (input===null) return null;
  const envelope=object(input);
  const result=Object.hasOwn(envelope,'result') ? object(envelope.result) : envelope;
  const tx=object(result.tx_json ?? result);
  const meta=object(result.meta ?? {});
  const parsed=parseAmount(meta.delivered_amount);
  let delivered_amount='unavailable';
  if (parsed && typeof meta.delivered_amount==='string') delivered_amount=meta.delivered_amount;
  else if (parsed && parsed.issuer) {
    const known=validatePaymentAsset({kind:'issued',currency:parsed.currency,issuer:parsed.issuer});
    delivered_amount={currency:known.currency,issuer:known.issuer,value:parsed.value};
  }
  const types=['Payment'];
  const resultCode=typeof meta.TransactionResult==='string' && /^(?:tesSUCCESS|tec[A-Z0-9_]{1,40})$/.test(meta.TransactionResult) ? meta.TransactionResult : null;
  const txTag=Object.hasOwn(tx,'DestinationTag')? tx.DestinationTag:undefined;
  const index=result.ledger_index ?? tx.ledger_index;
  const rawHash=result.hash ?? tx.hash;
  const rawDate=tx.date ?? result.date;
  const conflicting = (key, normalize = x => x) => Object.hasOwn(result,key) && Object.hasOwn(tx,key) && normalize(result[key]) !== normalize(tx[key]);
  const conflictingIdentity = conflicting('hash', x => typeof x==='string' ? x.toUpperCase() : x) || conflicting('ledger_index') || conflicting('date') || conflicting('validated') || ['TransactionType','Destination','DestinationTag','Flags'].some(k=>conflicting(k)) || Object.hasOwn(result,'error');
  const epochClose = Number.isSafeInteger(rawDate) && rawDate>=0 && rawDate<=0xffffffff ? new Date((946684800+rawDate)*1000).toISOString() : null;
  const explicitIso = typeof result.close_time_iso==='string' ? result.close_time_iso.replace(/(\d\d:\d\d:\d\d)Z$/, '$1.000Z') : null;
  const explicitClose = date(explicitIso) ? explicitIso : null;
  const conflictingTime = (Object.hasOwn(result,'close_time_iso') && !explicitClose) || (rawDate!==undefined && !epochClose) || (explicitClose && epochClose && explicitClose!==epochClose);
  const utcClose=conflictingTime ? null : (explicitClose || epochClose);
  return {
    hash:!conflictingIdentity && typeof rawHash==='string' && HASH.test(rawHash)?hash(rawHash):null,
    ledger_index:Number.isSafeInteger(index) && index>0?index:null,
    validated:result.validated===true,
    close_time_iso:utcClose,
    tx_json:{TransactionType:types.includes(tx.TransactionType)? 'Payment' : (typeof tx.TransactionType==='string' ? 'Other' : null),
      Destination:isValidClassicAddress(tx.Destination)?tx.Destination:null,
      ...(uint32(txTag)?{DestinationTag:txTag}:{}),
      Flags:uint32(tx.Flags)?tx.Flags:null,
    },
    invalid_tag:txTag!==undefined && !uint32(txTag),
    meta:{TransactionResult:resultCode,delivered_amount},
  };
}
export function reviewPayout(input) {
  fields(input,['schema','network','transaction_hash','approval','receipt','accounting']);
  if (input.schema!==INPUT || !['xrpl-mainnet','xrpl-testnet'].includes(input.network)) throw new Error('Use the v1 input schema and XRPL mainnet or testnet.');
  const txHash=hash(input.transaction_hash);
  const a=fields(input.approval,['payout_ref','account_ref','destination','destination_tag','asset','amount']);
  if (a.destination_tag!==null && !uint32(a.destination_tag)) throw new Error('Explicit destination tag required: integer or null for no tag.');
  const requestedAsset=asset(a.asset);
  const expected=validateExpectation({invoice_id:'redacted',destination:a.destination,...(a.destination_tag===null?{}:{destination_tag:a.destination_tag}),asset:requestedAsset,expected_amount:amount(a.amount,requestedAsset)});
  const payout_ref=fingerprint('payout',opaque(a.payout_ref));
  const account_ref=fingerprint('account',opaque(a.account_ref));
  let accounting=null;
  if (input.accounting!==null) {
    const acc=fields(input.accounting,['as_of','complete','entries']);
    if (!date(acc.as_of) || typeof acc.complete!=='boolean' || !Array.isArray(acc.entries) || acc.entries.length>100) throw new Error('Invalid accounting export window, completeness, or entry count.');
    accounting={as_of:acc.as_of,complete:acc.complete,entries:acc.entries.map(item=>{
      const x=fields(item,['entry_ref','payout_ref','account_ref','transaction_hash','asset','amount']);
      const entryAsset=asset(x.asset);
      return {entry_ref:fingerprint('entry',opaque(x.entry_ref)),payout_ref:fingerprint('payout',opaque(x.payout_ref)),
        account_ref:fingerprint('account',opaque(x.account_ref)),transaction_hash:hash(x.transaction_hash),asset:entryAsset,amount:amount(x.amount,entryAsset)};
    }).sort((x,y)=>canonical(x)<canonical(y)?-1:canonical(x)>canonical(y)?1:0)};
  }
  return evaluate({schema:INPUT,network:input.network,transaction_hash:txHash,
    approval:{payout_ref,account_ref,destination:expected.destination,destination_tag:a.destination_tag,asset:expected.asset,amount:expected.expected_amount},
    receipt:receipt(input.receipt),accounting});
}
function evaluate(evidence) {
  const {approval:a,receipt:r,accounting:c,transaction_hash:txHash}=evidence;
  const findings=[];
  let ledger={state:'HOLD',findings:['RECEIPT_UNAVAILABLE'],delivered:null,checks:[]};
  let books={state:'NOT_EVALUATED',matching_rows:null,findings:[]};
  if (r) {
    if (!r.hash || !r.validated || !r.ledger_index || r.hash!==txHash || !r.tx_json.TransactionType) {
      ledger.findings=['RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'];
    } else if (r.tx_json.TransactionType==='Payment' && (!r.tx_json.Destination || r.invalid_tag || r.tx_json.Flags===null)) {
      ledger.findings=['RECEIPT_PAYMENT_FIELDS_UNCONFIRMED'];
    } else {
      const expected={invoice_id:a.payout_ref.slice(0,80),destination:a.destination,...(a.destination_tag===null?{}:{destination_tag:a.destination_tag}),asset:a.asset,expected_amount:a.amount};
      const s=evaluateSettlement(expected,r,txHash);
      const knownMismatch=s.findings.some(x=>!['PARTIAL_PAYMENT_FLAG','EXACT_LEDGER_MATCH','DELIVERED_AMOUNT_UNAVAILABLE','RESULT_UNAVAILABLE'].includes(x));
      ledger={state:s.status==='MATCHED'?'MATCHED_SUPPLIED':knownMismatch?'NO-GO':'HOLD',findings:s.findings,delivered:s.delivered,checks:s.checks};
    }
  }
  if (ledger.state==='MATCHED_SUPPLIED') {
    const rows=c?.entries.filter(x=>x.payout_ref===a.payout_ref || x.transaction_hash===txHash)??[];
    const result=(state,...codes)=>({state,matching_rows:c ? rows.length : null,findings:codes});
    if (!c) books=result('HOLD','ACCOUNTING_EXPORT_NOT_SUPPLIED');
    else if (!r.close_time_iso || Date.parse(c.as_of)<Date.parse(r.close_time_iso)) books=result('HOLD','ACCOUNTING_WINDOW_UNCONFIRMED');
    else if (rows.some(x=>x.payout_ref!==a.payout_ref || x.transaction_hash!==txHash)) books=result('NO-GO','ACCOUNTING_LINK_MISMATCH');
    else if (new Set(rows.map(x=>x.entry_ref)).size!==rows.length) books=result('HOLD','REPEATED_EXPORT_ROW');
    else if (rows.length>1) books=result('NO-GO','MULTIPLE_ACCOUNTING_RECORDS');
    else if (rows.length===0) books=result('HOLD',c.complete?'NO_ACCOUNTING_RECORD':'ACCOUNTING_EXPORT_INCOMPLETE');
    else if (rows[0].account_ref!==a.account_ref) books=result('NO-GO','ACCOUNTING_ACCOUNT_MISMATCH');
    else if (!sameAsset(rows[0].asset,a.asset)) books=result('NO-GO','ACCOUNTING_ASSET_MISMATCH');
    else if (comparePaymentAmounts(rows[0].amount,a.amount)!==0) books=result('NO-GO','ACCOUNTING_AMOUNT_MISMATCH');
    else if (!c.complete) books=result('HOLD','ACCOUNTING_EXPORT_INCOMPLETE');
    else books=result('MATCHED_SUPPLIED','ONE_ACCOUNTING_RECORD_MATCHES');
  }
  findings.push(...ledger.findings,...books.findings);
  // A consistent result is not permission to clear or sign a real payment.
  const gate=ledger.state==='MATCHED_SUPPLIED'?books.state:ledger.state;
  const action=ledger.state==='NO-GO'?'Compare the approved payment with the validated transaction before clearing.':
    ledger.state==='HOLD'?'Obtain unambiguous validated transaction evidence; do not use the requested Amount as evidence of delivery.':
    books.state==='NO-GO'?'Resolve the accounting mismatch with the posting owner before clearing.':
    books.state==='HOLD'?'Obtain a complete, correctly scoped accounting export and check the posting window.':
    'The supplied evidence agrees. Apply your own approval policy before clearing.';
  const result={schema:REVIEW,gate,findings,action,ledger,accounting:books,evidence,
    limitation:'Source files and network label are caller-supplied. MATCHED_SUPPLIED checks consistency only; it is not GO or permission to clear a payment. No network identity, source authenticity, authorization, or accounting completeness is independently verified. Review before sharing: recipient addresses, transaction hashes, and amounts are retained.'};
  return {...result,evidence_digest:sha(result)};
}
export function replayPayout(bundle) {
  if (bundle?.schema!==REVIEW || typeof bundle.evidence_digest!=='string') throw new Error('Not a payout review bundle.');
  const expected=evaluate(bundle.evidence);
  if (canonical(expected)!==canonical(bundle)) throw new Error('Payout review replay mismatch.');
  return {valid:true,gate:expected.gate,evidence_digest:expected.evidence_digest,limitation:expected.limitation};
}
async function jsonFile(path) {
  const file=await open(path,constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat=await file.stat();
    if (!stat.isFile() || stat.size>LIMIT) throw new Error('Provide a regular local JSON file no larger than 1 MiB.');
    const bytes=Buffer.alloc(LIMIT+1);
    let n=0;
    while (n<bytes.length) {
      const {bytesRead}=await file.read(bytes,n,bytes.length-n,null);
      if (!bytesRead) break;
      n+=bytesRead;
    }
    if (n>LIMIT) throw new Error('JSON file exceeds 1 MiB.');
    try { return JSON.parse(bytes.subarray(0,n).toString('utf8')); }
    catch { throw new Error('Input file is not valid JSON.'); }
  } finally { await file.close(); }
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const [command,path,extra]=process.argv.slice(2);
  try {
    if (!['review','verify'].includes(command) || !path || extra!==undefined) throw new Error('Usage: node scripts/review-xrpl-payout.mjs review|verify path/to/input.json');
    const raw=await jsonFile(path);
    process.stdout.write(JSON.stringify(command==='review'?reviewPayout(raw):replayPayout(raw),null,2)+'\n');
  } catch (e) {
    // Node system errors can echo a private local filesystem path.
    console.error(e?.code?'Cannot read the requested local file.':e.message);
    process.exitCode=1;
  }
}
