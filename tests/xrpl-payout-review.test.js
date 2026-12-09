import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { reviewPayout, replayPayout } from '../scripts/review-xrpl-payout.mjs';

const fixture = new URL('./fixtures/xrpl-payout-review.synthetic.json', import.meta.url);
const fresh = () => JSON.parse(readFileSync(fixture,'utf8'));
function change(edit) {
  const input=fresh();
  edit(input,input.receipt.result,input.accounting.entries);
  return reviewPayout(input);
}

describe('read-only XRPL payout evidence',()=>{
  it('runs through the local CLI and replays a matching bundle',()=>{
    const output=execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/review-xrpl-payout.mjs',import.meta.url)),'review',fileURLToPath(fixture)],{encoding:'utf8'});
    const bundle=JSON.parse(output);
    expect(bundle).toMatchObject({gate:'GO',ledger:{state:'GO',delivered:{value:'1.000001'}},accounting:{state:'GO',matching_rows:1}});
    expect(replayPayout(bundle)).toMatchObject({valid:true,gate:'GO'});
    bundle.gate='NO-GO';
    expect(()=>replayPayout(bundle)).toThrow(/replay mismatch/);
  });
  it.each([
    ['absent export', (i)=>{i.accounting=null;},'HOLD','ACCOUNTING_EXPORT_NOT_SUPPLIED'],
    ['no entry', (i)=>{i.accounting.entries=[];},'HOLD','NO_ACCOUNTING_RECORD'],
    ['incomplete export',(i)=>{i.accounting.complete=false;},'HOLD','ACCOUNTING_EXPORT_INCOMPLETE'],
    ['old export',(i)=>{i.accounting.as_of='2026-12-08T11:00:00.000Z';},'HOLD','ACCOUNTING_WINDOW_UNCONFIRMED'],
    ['duplicate distinct credit',(_,__,e)=>{e.push({...e[0],entry_ref:'sample-entry-2'});},'NO-GO','MULTIPLE_ACCOUNTING_RECORDS'],
    ['repeated indistinct export row',(_,__,e)=>{e.push({...e[0]});},'HOLD','REPEATED_EXPORT_ROW'],
    ['wrong internal account',(_,__,e)=>{e[0].account_ref='other';},'NO-GO','ACCOUNTING_ACCOUNT_MISMATCH'],
    ['wrong credited amount',(_,__,e)=>{e[0].amount='1.000002';},'NO-GO','ACCOUNTING_AMOUNT_MISMATCH'],
    ['different linked hash',(_,__,e)=>{e[0].transaction_hash='B'.repeat(64);},'NO-GO','ACCOUNTING_LINK_MISMATCH'],
    ['different linked payout',(_,__,e)=>{e[0].payout_ref='other';},'NO-GO','ACCOUNTING_LINK_MISMATCH'],
  ])('%s => %s',(_name,edit,gate,finding)=>{
    expect(change(edit)).toMatchObject({gate,accounting:{findings:[finding]}});
  });
  it.each([
    ['absent receipt',i=>{i.receipt=null;},'HOLD','RECEIPT_UNAVAILABLE'],
    ['unvalidated receipt',(_,r)=>{r.validated=false;},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
    ['wrong receipt hash',(_,r)=>{r.hash='B'.repeat(64);},'HOLD','RECEIPT_IDENTITY_OR_VALIDATION_UNCONFIRMED'],
    ['missing delivered metadata',(_,r)=>{delete r.meta.delivered_amount;r.tx_json.Amount='1000001';},'HOLD','DELIVERED_AMOUNT_UNAVAILABLE'],
    ['underpayment',(_,r)=>{r.meta.delivered_amount='1000000';},'NO-GO','UNDERPAYMENT'],
    ['wrong tag',(_,r)=>{delete r.tx_json.DestinationTag;},'NO-GO','DESTINATION_TAG_MISMATCH'],
    ['malformed tag',(_,r)=>{r.tx_json.DestinationTag='0';},'HOLD','RECEIPT_PAYMENT_FIELDS_UNCONFIRMED'],
    ['wrong destination',(_,r)=>{r.tx_json.Destination='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv';},'NO-GO','DESTINATION_MISMATCH'],
    ['failed execution',(_,r)=>{r.meta.TransactionResult='tecPATH_DRY';},'NO-GO','PAYMENT_FAILED'],
    ['partial flagged exact amount',(_,r)=>{r.tx_json.Flags=0x20000;},'HOLD','PARTIAL_PAYMENT_FLAG'],
  ])('%s => %s and skips accounting',(_name,edit,gate,finding)=>{
    const b=change(edit);
    expect(b).toMatchObject({gate,accounting:{state:'NOT_EVALUATED'}});
    expect(b.ledger.findings).toContain(finding);
  });
  it('does not copy raw references, memos, credentials, or signature material',()=>{
    const b=change((i,r)=>{
      r.tx_json.Memos=[{Memo:{MemoData:'this-memo-must-not-export'}}];
      r.tx_json.TxnSignature='this-signature-must-not-export';
      i.receipt.secret='this-secret-must-not-export';
    });
    expect(JSON.stringify(b)).not.toMatch(/must-not-export|sample-payout-42|sample-account-3|sample-entry-1/);
    expect(()=>change(i=>{i.approval.private_key='x';})).toThrow(/Unexpected input field/);
  });
  it('matches archived issued-asset evidence to explicitly synthetic books',()=>{
    const archive=JSON.parse(readFileSync(new URL('./fixtures/account-tx-solo-107587061.json',import.meta.url),'utf8'));
    const e=archive.transactions.find(e=>e.tx.TransactionType==='Payment' && e.meta.delivered_amount?.value && !(e.tx.Flags & 0x20000));
    const token=e.meta.delivered_amount;
    const a={kind:'issued',currency:token.currency,issuer:token.issuer};
    const input=fresh();
    input.network='xrpl-mainnet';
    input.transaction_hash=e.tx.hash;
    input.receipt={...e.tx,validated:e.validated,meta:e.meta};
    input.approval={...input.approval,destination:e.tx.Destination,destination_tag:e.tx.DestinationTag??null,asset:a,amount:token.value};
    input.accounting.entries[0]={...input.accounting.entries[0],transaction_hash:e.tx.hash,asset:a,amount:token.value};
    expect(reviewPayout(input)).toMatchObject({gate:'GO',ledger:{state:'GO'},accounting:{matching_rows:1}});
    input.accounting.entries[0].asset={...a,issuer:'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh'};
    expect(reviewPayout(input)).toMatchObject({gate:'NO-GO',accounting:{findings:['ACCOUNTING_ASSET_MISMATCH']}});
  });
});
