import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readPolicySnapshot, MAX_BYTES } from '../scripts/policy-evaluation.mjs';
import { renderPolicyEngine } from '../scripts/build-policy-evaluation-engine.mjs';
import { evaluatePolicy as desktopEvaluate, DOMAIN_REGISTRY } from '../src/lib/policy';
import { canonical } from '../api/_lib/asset-risk-receipt.js';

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
const read=body=>readPolicySnapshot(JSON.stringify(body));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase();
const assertHold=r=>{expect(r.verdict).toBe('HOLD');expect(r.authorization).toBe(false);expect(r.evidence_authenticated).toBe(false);expect(r.network_authenticated).toBe(false);};
const assertAbstain=(r,missing)=>{expect(r.verdict).toBe('INSUFFICIENT DATA');expect(r.conditional_rules).toBeNull();expect(r.authorization).toBe(false);expect(r.missing).toContain(missing);};

describe('offline reference evaluation (synthetic evidence only)',()=>{
 it('regenerates the exact checked-in artifact from canonical desktop source',async()=>{
  expect(await renderPolicyEngine()).toBe(readFileSync(new URL('../scripts/policy-evaluation/engine.mjs',import.meta.url),'utf8'));
 });
 it('matches actual desktop rule outcomes while never producing a payment authorization',()=>{
  const output=read(fixture()); assertHold(output);
  const desktop=desktopEvaluate({account:{address:account,balanceXrp:100,sequence:100,ownerCount:1,domain:'fixture.invalid'},credentials:[{subject:account,issuer,credentialType:'KYC_LEVEL_1',accepted:true,revoked:false}],reserve:{baseXrp:1,incXrp:0.2},amountXrp:1,domain:DOMAIN_REGISTRY.find(p=>p.id==='d-retail')});
  expect(output.conditional_rules.conditional_verdict).toBe(desktop.verdict);expect(desktop.verdict).toBe('go');
  expect(output.conditional_rules.checks).toEqual(desktop.checks.map(c=>({id:c.id,label:c.label,passed:c.passed,severity:c.severity,...(c.state?{state:c.state}:{})})));
 });
 it('binds exact supplied bytes and the canonical report, not an asserted external identity',()=>{
  const raw=JSON.stringify(fixture(),null,2), r=readPolicySnapshot(raw);
  const {receipt,...report}=r;
  expect(r.input_sha256).toBe(digest(raw));expect(receipt.digest).toBe(digest(canonical(report)));
  expect(readPolicySnapshot(raw+'\n').input_sha256).not.toBe(r.input_sha256);
  expect(JSON.stringify(r)).not.toContain('fixture.invalid');
 });
 it('uses a complete empty credential list as an actual failed conditional rule, not a missing page',()=>{
  const x=fixture();x.credential_pages=[page([])];
  const r=read(x);assertHold(r);expect(r.conditional_rules.conditional_verdict).toBe('no-go');
 });
 it.each([
  ['ledger',x=>{x.ledger.validated=false},'validated_ledger'],
  ['ledger identity',x=>{x.ledger.ledger.ledger_hash='B'.repeat(64)},'validated_ledger'],
  ['account identity',x=>{x.account.account_data.Account=issuer},'account'],
  ['account hash',x=>{x.account.ledger_hash='B'.repeat(64)},'account'],
  ['account missing',x=>{delete x.account},'account'],
  ['unsigned fee metadata',x=>{x.reserve.index='B'.repeat(64)},'reserve'],
  ['ambiguous reserve',x=>{x.reserve.node.ReserveBase=1},'reserve'],
  ['missing pages',x=>{delete x.credential_pages},'credential_pages'],
  ['wrong page account',x=>{x.credential_pages[0].result.account=issuer},'credential_pages'],
  ['incomplete page chain',x=>{x.credential_pages=[page([],null,'next')]},'credential_pagination'],
  ['repeated marker',x=>{x.credential_pages=[page([],null,'x'),page([],'x','x'),page([credential],'x')]},'credential_pagination'],
  ['wrong marker',x=>{x.credential_pages=[page([],null,'x'),page([],'not-x')]},'credential_pages'],
  ['extra page',x=>{x.credential_pages=[page([]),page([credential])]},'credential_pagination'],
  ['duplicate credentials',x=>{x.credential_pages=[page([credential,credential])]},'credential_duplicates'],
  ['bad credential',x=>{x.credential_pages=[page([{...credential,Flags:'65536'}])]},'credentials'],
 ])('fails closed for %s',(_,mutate,missing)=>{const x=fixture();mutate(x);assertAbstain(read(x),missing);});
 it('checks complete multi-page chain and expiration',()=>{
  const x=fixture();x.credential_pages=[page([],null,{cursor:4}),page([credential],{cursor:4})];
  assertHold(read(x));expect(read(x).conditional_rules.conditional_verdict).toBe('go');
  x.credential_pages[1].result.account_objects=[{...credential,Expiration:1000}];
  expect(read(x).conditional_rules.conditional_verdict).toBe('no-go');
 });
 it('abstains when exact drops and desktop floating-point arithmetic disagree',()=>{
  const x=fixture();x.request.amount_xrp=0.1;x.account.account_data.Balance='1200000';x.reserve.node.ReserveIncrementDrops='100000';
  assertAbstain(read(x),'numeric_precision');
 });
 it('rejects injected settings, invalid addresses and oversized inputs',()=>{
  expect(()=>read({...fixture(),endpoint:'https://outside.invalid'})).toThrow();
  const x=fixture();x.request.account='r'+'a'.repeat(26);expect(()=>read(x)).toThrow();
  expect(()=>readPolicySnapshot(Buffer.alloc(MAX_BYTES+1))).toThrow();
  expect(()=>readPolicySnapshot(Buffer.from([0xff]))).toThrow();
 });
 it('runs the actual stdin CLI without network and fails without echoing invalid data',()=>{
  const args=['scripts/policy-evaluation.mjs'];
  const good=spawnSync(process.execPath,args,{input:JSON.stringify(fixture()),encoding:'utf8'});
  expect(good.status).toBe(0);assertHold(JSON.parse(good.stdout));expect(good.stderr).toBe('');
  const bad=spawnSync(process.execPath,args,{input:'private-example-not-json',encoding:'utf8'});
  expect(bad.status).toBe(2);expect(bad.stdout).toBe('');expect(bad.stderr).not.toContain('private-example');
 });
});
