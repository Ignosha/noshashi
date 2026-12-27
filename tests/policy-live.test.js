import {it,expect,vi} from 'vitest';
import {reviewPublicAccount} from '../scripts/policy-live.mjs';
const account='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const issuer='rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B';
const ledger_hash='A'.repeat(64), ledger_index=100;
const fee='4BC50C9B0D8515D3EAAE1E74B29A95804346C491EE1A95BF25E4AAB854A6A651';
const pinned={ledger_hash,ledger_index,validated:true};
const credential={LedgerEntryType:'Credential',Subject:account,Issuer:issuer,CredentialType:Buffer.from('KYC_LEVEL_1').toString('hex'),Flags:0x10000};
const page=(objects,marker=null,more=undefined)=>({request_marker:marker,result:{...pinned,account,account_objects:objects,...(more===undefined?{}:{marker:more})}});
const fixture=()=>({
 schema:'noshashi.offline-policy-snapshot.v1',declared_network:'XRPL Mainnet',
 request:{account,amount_xrp:1,profile:'d-retail',ledger_index},
 ledger:{...pinned,ledger:{ledger_hash,ledger_index,close_time:1000}},
 account:{...pinned,account_data:{Account:account,LedgerEntryType:'AccountRoot',Balance:'100000000',OwnerCount:1,Sequence:100,Domain:Buffer.from('fixture.invalid').toString('hex')}},
 reserve:{...pinned,index:fee,node:{LedgerEntryType:'FeeSettings',index:fee,ReserveBaseDrops:'1000000',ReserveIncrementDrops:'200000'}},
 credential_pages:[page([credential])],
});
function provider(change=()=>{}) {
  const data=fixture();
  return vi.fn(async (method,args)=>{
    const result={ledger:data.ledger,account_info:data.account,ledger_entry:data.reserve,
      account_objects:args.marker?page([credential]).result:page([],null,'next').result}[method];
    const reply={endpoint:'source',result};
    change(reply,method,args);
    return reply;
  });
}
it('pins all reads, follows a marker and never grants authorization',async()=>{
  const rpc=provider();
  const report=await reviewPublicAccount(fixture().request,rpc);
  expect(report.verdict).toBe('HOLD');
  expect(report.authorization).toBe(false);
  expect(rpc).toHaveBeenCalledTimes(5);
  for (const [,args] of rpc.mock.calls.slice(1)) {
    expect(args.ledger_hash).toBe(ledger_hash);
    expect(args).not.toHaveProperty('amount_xrp');
    expect(args).not.toHaveProperty('profile');
  }
});
it.each(['provider','ledger','repeat','limit','failure'])('abstains on %s',async mode=>{
  const rpc=provider((r,m,a)=>{
    if (mode==='failure') throw Error('private');
    if (mode==='ledger' && m==='account_info') r.result.ledger_hash='B'.repeat(64);
    if (mode==='provider' && a.marker) r.endpoint='other';
    if (mode==='repeat' && a.marker) r.result.marker='next';
    if (mode==='limit' && a.marker) r.result=page([],null,a.marker+'x').result;
  });
  const r=await reviewPublicAccount(fixture().request,rpc);
  expect(r.verdict).toBe('INSUFFICIENT DATA');
  expect(r.authorization).toBe(false);
  expect(rpc.mock.calls.length).toBeLessThanOrEqual(6);
});
it('validates before requesting public evidence',async()=>{
  const rpc=provider();
  await expect(reviewPublicAccount({...fixture().request,account:'invalid'},rpc)).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
});
