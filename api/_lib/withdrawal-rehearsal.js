import { createHash } from 'node:crypto';

const ID = /^[A-Za-z0-9][A-Za-z0-9:._/@-]{0,159}$/;
const AMOUNT = /^(0|[1-9][0-9]{0,77})$/;
const PROHIBITED = new Set(['__proto__', 'prototype', 'constructor']);
export class InputError extends Error {}

function fail(path, message) { throw new InputError(path + ': ' + message); }
function object(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected object');
  for (const key of Object.keys(value)) {
    if (PROHIBITED.has(key) || !fields.includes(key)) fail(path, 'unexpected field');
  }
  return value;
}
function str(value, path, pattern = ID) {
  if (typeof value !== 'string' || !pattern.test(value) || /\s/.test(value)) fail(path, 'invalid or missing string');
  return value;
}
function oneOf(value, path, values) {
  if (!values.includes(value)) fail(path, 'unsupported value');
  return value;
}
function read(value, path, required, optional = {}) {
  const obj = object(value, path, [...Object.keys(required), ...Object.keys(optional)]);
  const normalized = {};
  for (const [key, rule] of Object.entries(required)) {
    normalized[key] = rule(obj[key], path + '.' + key);
  }
  for (const [key, rule] of Object.entries(optional)) {
    if (Object.hasOwn(obj, key)) normalized[key] = rule(obj[key], path + '.' + key);
  }
  return normalized;
}
const amount = (v,p) => str(v,p,AMOUNT);
const tag = (v,p) => v === null ? null : str(v,p);
const approvalStatus = (v,p) => oneOf(v,p,['approved','denied','pending']);
const finality = (v,p) => oneOf(v,p,['final','nonfinal','unknown']);
const execution = (v,p) => oneOf(v,p,['success','failed','unknown']);
const custodyStatus = (v,p) => oneOf(v,p,['broadcast','failed','pending']);
const booking = (v,p) => oneOf(v,p,['posted','pending','reversed']);
const evidenceComplete = (v,p) => {
  if (typeof v !== 'boolean') fail(p, 'expected boolean');
  return v;
};

const payment = { chain:str, network:str, asset:str, amountAtomic:amount, destination:str, destinationTag:tag };
const identity = { runId:str, orderId:str };
const definitions = {
  approval: [{ ...identity, ...payment, status:approvalStatus }, {}],
  custody: [{ ...identity, ...payment, status:custodyStatus }, { txId:str }],
  receipt: [{ chain:str, network:str, txId:str, finality, execution }, {
    asset:str, amountAtomic:amount, destination:str, destinationTag:tag, blockRef:str, signingScheme:str
  }],
  posting: [{ ...identity, chain:str, network:str, asset:str, txId:str, entryId:str, amountAtomic:amount, status:booking }, {}],
};

function snapshot(value,path) {
  const o = object(value,path,['runId','orderId','approval','custody','receipt','postings','postingsComplete']);
  const out = {
    runId:str(o.runId,path+'.runId'), orderId:str(o.orderId,path+'.orderId'),
    postingsComplete: Object.hasOwn(o,'postingsComplete') ? evidenceComplete(o.postingsComplete,path+'.postingsComplete') : false
  };
  for (const key of ['approval','custody','receipt']) {
    if (Object.hasOwn(o,key) && o[key] !== null) out[key] = read(o[key],path+'.'+key,...definitions[key]);
  }
  if (Object.hasOwn(o,'postings')) {
    if (!Array.isArray(o.postings) || o.postings.length > 32) fail(path+'.postings', 'expected up to 32 entries');
    out.postings = o.postings.map((entry,i)=>read(entry,path+'.postings['+i+']',...definitions.posting));
  }
  if (out.postingsComplete && !Object.hasOwn(out,'postings')) fail(path+'.postings','required when postingsComplete is true');
  return out;
}

const check = (id,status,reason,evidence) => ({ id,status,reason,evidence });
function compareFields(a,b,fields) {
  return fields.filter(field => Object.hasOwn(a,field) && Object.hasOwn(b,field) && a[field] !== b[field]);
}
function checks(s) {
  const ok = (i,r,e)=>check(i,'PASS',r,e);
  const no = (i,r,e)=>check(i,'MISMATCH',r,e);
  const unk = (i,r,e)=>check(i,'UNKNOWN',r,e);
  const fields = Object.keys(payment);
  const approval = s.approval;
  const custody = s.custody;
  const receipt = s.receipt;
  const postings = s.postings;
  const belongs = (v)=>v.orderId===s.orderId && v.runId===s.runId;
  const authorized = approval && belongs(approval) && approval.status==='approved';
  const custodyLinked = custody && belongs(custody);
  const broadcast = custodyLinked && custody.status==='broadcast' && !!custody.txId;
  const receiptLinked = broadcast && receipt && custody.txId===receipt.txId && custody.chain===receipt.chain && custody.network===receipt.network;
  const res = [];

  if (!approval) res.push(unk('approval','approval_missing',['approval']));
  else if (!belongs(approval)) res.push(no('approval','approval_run_or_order_differs',['runId','orderId','approval']));
  else if (approval.status==='denied') res.push(no('approval','approval_denied',['approval']));
  else if (approval.amountAtomic==='0') res.push(no('approval','zero_approved_amount',['approval.amountAtomic']));
  else if (approval.status==='pending') res.push(unk('approval','approval_pending',['approval']));
  else res.push(ok('approval','record_supplied_as_approved',['approval']));

  if (!custody || !approval) res.push(unk('custody','approval_or_custody_missing',['approval','custody']));
  else if (!custodyLinked || !belongs(approval)) res.push(no('custody','record_run_or_order_differs',['orderId','runId','approval','custody']));
  else if (compareFields(approval,custody,fields).length) res.push(no('custody','custody_differs_from_approval',compareFields(approval,custody,fields)));
  else if (custody.status==='failed') res.push(no('custody','custody_failed',['custody.status']));
  else if (!authorized || !broadcast) res.push(unk('custody','approval_or_broadcast_not_confirmed',['approval.status','custody.status','custody.txId']));
  else res.push(ok('custody','broadcast_record_matches_approval',['approval','custody']));

  if (!receipt || !custody || !custody.txId) res.push(unk('chain','receipt_or_linked_custody_transaction_missing',['custody.txId','receipt']));
  else if (!custodyLinked || compareFields(custody,receipt,['chain','network','txId']).length) res.push(no('chain','receipt_not_linked_to_custody_transaction',['custody','receipt']));
  else if (receipt.finality !== 'final' || !receipt.blockRef || !broadcast) res.push(unk('chain','finalized_broadcast_evidence_missing',['custody.status','receipt.finality','receipt.blockRef']));
  else if (receipt.execution==='failed') res.push(no('chain','finalized_execution_failed',['receipt.execution']));
  else if (approval && compareFields(approval,receipt,fields).length) res.push(no('chain','actual_delivery_differs_from_approval',compareFields(approval,receipt,fields)));
  else if (!authorized || receipt.execution!=='success' || !fields.every(f=>Object.hasOwn(receipt,f))) res.push(unk('chain','approved_final_delivery_details_incomplete',['approval','receipt']));
  else res.push(ok('chain','supplied_final_delivery_matches_approval',['approval','receipt']));

  if (!postings || postings.length===0) res.push(unk('accounting','no_posted_record_supplied',['postings']));
  else if (postings.some(p=>!belongs(p))) res.push(no('accounting','posting_run_or_order_differs',['postings','runId','orderId']));
  else if (custody?.txId && postings.some(p=>compareFields(custody,p,['chain','network','asset','txId']).length)) res.push(no('accounting','posting_not_linked_to_custody_transaction',['custody','postings']));
  else if (new Set(postings.map(p=>p.entryId)).size!==postings.length) res.push(unk('accounting','duplicate_entries_in_input_cannot_establish_posted_count',['postings.entryId']));
  else if (postings.filter(p=>p.status==='posted').length>1) res.push(no('accounting','multiple_posted_entries',['postings']));
  else if (approval && postings.some(p=>p.status==='posted' && compareFields(approval,p,['chain','network','asset','amountAtomic']).length)) res.push(no('accounting','posted_amount_or_asset_differs',['approval','postings']));
  else if (!authorized || !receiptLinked || res[2].status !== 'PASS' || !s.postingsComplete || postings.some(p=>p.status!=='posted') || !postings.some(p=>p.status==='posted')) res.push(unk('accounting','posting_completeness_or_linked_delivery_not_established',['postings','postingsComplete','receipt']));
  else res.push(ok('accounting','one_matching_posting_in_declared_complete_input',['postings','postingsComplete']));

  return res;
}

function rollup(results) {
  if (results.some(x=>x.status==='MISMATCH')) return 'MISMATCH';
  return results.every(x=>x.status==='PASS') ? 'PASS' : 'UNKNOWN';
}
function canonical(o) {
  if (Array.isArray(o)) return '['+o.map(canonical).join(',')+']';
  if (!o || typeof o !== 'object') return JSON.stringify(o);
  return '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';
}
export function compareRehearsal(value) {
  const o = object(value,'request',['before','after','expectedAfterSigningScheme']);
  const before = snapshot(o.before,'before');
  const after = snapshot(o.after,'after');
  const scheme = Object.hasOwn(o,'expectedAfterSigningScheme') ? str(o.expectedAfterSigningScheme,'expectedAfterSigningScheme') : undefined;
  const beforeChecks = checks(before);
  const afterChecks = checks(after);
  const comparison = [];
  if (before.runId===after.runId || (before.receipt && after.receipt &&
      ['chain','network','txId'].every(k=>before.receipt[k]===after.receipt[k]))) {
    comparison.push(check('distinct_runs','MISMATCH','same_run_or_chain_transaction_reused',['before','after']));
  } else comparison.push(check('distinct_runs','PASS','distinct_supplied_run_ids',['before.runId','after.runId']));
  if (!before.approval || !after.approval) comparison.push(check('comparable_scope','UNKNOWN','missing_expected_workflow_record',['before.approval','after.approval']));
  else if (compareFields(before.approval,after.approval,Object.keys(payment)).length) comparison.push(check('comparable_scope','UNKNOWN','expected_test_payments_differ',['before.approval','after.approval']));
  else comparison.push(check('comparable_scope','PASS','expected_test_payment_attributes_match',['before.approval','after.approval']));
  if (!scheme || !after.receipt?.signingScheme || afterChecks[2].status !== 'PASS') comparison.push(check('signing_change','UNKNOWN','expected_or_observed_after_signer_not_established',['expectedAfterSigningScheme','after.receipt']));
  else if (after.receipt.signingScheme!==scheme) comparison.push(check('signing_change','MISMATCH','supplied_after_scheme_differs_from_expectation',['after.receipt.signingScheme','expectedAfterSigningScheme']));
  else if (!before.receipt?.signingScheme || beforeChecks[2].status!=='PASS' || before.receipt.signingScheme===after.receipt.signingScheme) comparison.push(check('signing_change','UNKNOWN','supplied_evidence_does_not_show_a_signing_scheme_change',['before.receipt.signingScheme','after.receipt.signingScheme']));
  else comparison.push(check('signing_change','PASS','supplied_receipts_show_expected_scheme_change',['before.receipt.signingScheme','after.receipt.signingScheme']));
  const result = {
    schema:'noshashi.withdrawal-rehearsal.v1',
    verdict: rollup([...beforeChecks,...afterChecks,...comparison]),
    before:{runId:before.runId,orderId:before.orderId,verdict:rollup(beforeChecks),checks:beforeChecks},
    after:{runId:after.runId,orderId:after.orderId,verdict:rollup(afterChecks),checks:afterChecks},
    comparison,
    provenance:'caller_supplied_not_independently_verified',
    limitation:'A pass establishes consistency of supplied records only. It does not certify network finality, signing authenticity, accounting completeness, or quantum security.'
  };
  const digestInput = { version:result.schema, before, after, expectedAfterSigningScheme:scheme||null, result };
  return {...result, evidenceDigest:'sha256:'+createHash('sha256').update(canonical(digestInput)).digest('hex')};
}

