import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { reviewPayout, replayPayout } from '../scripts/review-xrpl-payout.mjs';

const fixture = new URL('./fixtures/xrpl-payout-review.synthetic.json', import.meta.url);
const runner = fileURLToPath(new URL('../scripts/review-xrpl-payout.mjs', import.meta.url));
const fresh = () => JSON.parse(readFileSync(fixture,'utf8'));
function change(edit) {
  const input=fresh();
  edit(input,input.receipt.result,input.accounting.entries);
  return reviewPayout(input);
}

test('the actual CLI creates and verifies a matched supplied-record bundle, not approval',()=>{
  const output=execFileSync(process.execPath,[runner,'review',fileURLToPath(fixture)],{encoding:'utf8'});
  const bundle=JSON.parse(output);
  assert.equal(bundle.gate,'MATCHED_SUPPLIED');
  assert.equal(bundle.ledger.state,'MATCHED_SUPPLIED');
  assert.equal(bundle.ledger.delivered.value,'1.000001');
  assert.equal(bundle.accounting.state,'MATCHED_SUPPLIED');
  assert.equal(bundle.accounting.matching_rows,1);
  assert.equal(replayPayout(bundle).valid,true);
  assert.match(bundle.limitation,/not GO or permission/);
  const folder=mkdtempSync(join(tmpdir(),'noshashi-payout-'));
  try {
    const path=join(folder,'bundle.json');
    writeFileSync(path,output);
    const verified=JSON.parse(execFileSync(process.execPath,[runner,'verify',path],{encoding:'utf8'}));
    assert.equal(verified.valid,true);
    assert.equal(verified.evidence_digest,bundle.evidence_digest);
    bundle.gate='NO-GO';
    assert.throws(()=>replayPayout(bundle),/replay mismatch/);
    writeFileSync(path,JSON.stringify(bundle));
    const failing=spawnSync(process.execPath,[runner,'verify',path],{encoding:'utf8'});
    assert.equal(failing.status,1);assert.equal(failing.stdout,'');
  } finally {rmSync(folder,{recursive:true,force:true});}
});

for (const [name,edit,gate,finding] of [
  ['absent export', (i)=>{i.accounting=null;},'HOLD','ACCOUNTING_EXPORT_NOT_SUPPLIED'],
  ['no entry', (i)=>{i.accounting.entries=[];},'HOLD','NO_ACCOUNTING_RECORD'],
  ['incomplete export',(i)=>{i.accounting.complete=false;},'HOLD','ACCOUNTING_EXPORT_INCOMPLETE'],
  ['old export',(i)=>{i.accounting.as_of='2026-12-08T11:00:00.000Z';},'HOLD','ACCOUNTING_WINDOW_UNCONFIRMED'],
  ['conflicting receipt timestamps',(_,r)=>{r.tx_json.date=0;},'HOLD','ACCOUNTING_WINDOW_UNCONFIRMED'],
  ['invalid calendar timestamp',(_,r)=>{r.close_time_iso='2026-02-30T12:00:00Z';},'HOLD','ACCOUNTING_WINDOW_UNCONFIRMED'],
  ['duplicate distinct credit',(_,__,e)=>{e.push({...e[0],entry_ref:'sample-entry-2'});},'NO-GO','MULTIPLE_ACCOUNTING_RECORDS'],
  ['repeated indistinct export row',(_,__,e)=>{e.push({...e[0]});},'HOLD','REPEATED_EXPORT_ROW'],
  ['wrong internal account',(_,__,e)=>{e[0].account_ref='other';},'NO-GO','ACCOUNTING_ACCOUNT_MISMATCH'],
  ['wrong credited amount',(_,__,e)=>{e[0].amount='1.000002';},'NO-GO','ACCOUNTING_AMOUNT_MISMATCH'],
  ['different linked hash',(_,__,e)=>{e[0].transaction_hash='B'.repeat(64);},'NO-GO','ACCOUNTING_LINK_MISMATCH'],
  ['different linked payout',(_,__,e)=>{e[0].payout_ref='other';},'NO-GO','ACCOUNTING_LINK_MISMATCH'],
]) test(name+' => '+gate,()=>{const b=change(edit);assert.equal(b.gate,gate);assert.deepEqual(b.accounting.findings,[finding]);});

for (const [name,edit,gate,finding] of [
  ['absent receipt',i=>{i.receipt=null;},'HOLD','RECEIPT_UNAVAILABLE'],
  ['unvalidated receipt',(_,r)=>{r.validated=false;},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
  ['wrong receipt hash',(_,r)=>{r.hash='B'.repeat(64);},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
  ['contradictory hash aliases',(_,r)=>{r.tx_json.hash='B'.repeat(64);},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
  ['contradictory ledger aliases',(_,r)=>{r.tx_json.ledger_index=r.ledger_index+1;},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
  ['contradictory destination tag aliases',(_,r)=>{r.DestinationTag=2;},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
  ['contradictory validation alias',(_,r)=>{r.tx_json.validated=false;},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
  ['receipt contains upstream error',(_,r)=>{r.error='txnNotFound';},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
  ['missing delivered metadata',(_,r)=>{delete r.meta.delivered_amount;r.tx_json.Amount='1000001';},'HOLD','DELIVERED_AMOUNT_UNAVAILABLE'],
  ['underpayment',(_,r)=>{r.meta.delivered_amount='1000000';},'NO-GO','UNDERPAYMENT'],
  ['wrong tag',(_,r)=>{delete r.tx_json.DestinationTag;},'NO-GO','DESTINATION_TAG_MISMATCH'],
  ['malformed tag',(_,r)=>{r.tx_json.DestinationTag='0';},'HOLD','RECEIPT_PAYMENT_FIELDS_UNCONFIRMED'],
  ['wrong destination',(_,r)=>{r.tx_json.Destination='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv';},'NO-GO','DESTINATION_MISMATCH'],
  ['failed execution',(_,r)=>{r.meta.TransactionResult='tecPATH_DRY';},'NO-GO','PAYMENT_FAILED'],
  ['partial flagged exact amount',(_,r)=>{r.tx_json.Flags=0x20000;},'HOLD','PARTIAL_PAYMENT_FLAG'],
]) test(name+' => '+gate+' and skips accounting',()=>{const b=change(edit);assert.equal(b.gate,gate);assert.equal(b.accounting.state,'NOT_EVALUATED');assert.ok(b.ledger.findings.includes(finding));});

test('redacted references, memos, and signature material are not copied',()=>{
  const b=change((i,r)=>{
    r.tx_json.Memos=[{Memo:{MemoData:'this-memo-must-not-export'}}];
    r.tx_json.TxnSignature='this-signature-must-not-export';
    i.receipt.secret='this-secret-must-not-export';
  });
  assert.doesNotMatch(JSON.stringify(b),/must-not-export|sample-payout-42|sample-account-3|sample-entry-1/);
  assert.throws(()=>change(i=>{i.approval.private_key='x';}),/Unexpected input field/);
});
test('archived issued-asset evidence can be compared with explicitly synthetic books',()=>{
  const archive=JSON.parse(readFileSync(new URL('./fixtures/account-tx-solo-107587061.json',import.meta.url),'utf8'));
  const e=archive.transactions.find(e=>e.tx.TransactionType==='Payment' && e.meta.delivered_amount?.value && !(e.tx.Flags & 0x20000));
  const token=e.meta.delivered_amount;
  const a={kind:'issued',currency:token.currency,issuer:token.issuer};
  const input=fresh();input.network='xrpl-mainnet';input.transaction_hash=e.tx.hash;
  input.receipt={...e.tx,validated:e.validated,meta:e.meta};
  input.approval={...input.approval,destination:e.tx.Destination,destination_tag:e.tx.DestinationTag??null,asset:a,amount:token.value};
  input.accounting.entries[0]={...input.accounting.entries[0],transaction_hash:e.tx.hash,asset:a,amount:token.value};
  assert.equal(reviewPayout(input).gate,'MATCHED_SUPPLIED');
  input.accounting.entries[0].asset={...a,issuer:'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh'};
  const b=reviewPayout(input);assert.equal(b.gate,'NO-GO');assert.deepEqual(b.accounting.findings,['ACCOUNTING_ASSET_MISMATCH']);
});
