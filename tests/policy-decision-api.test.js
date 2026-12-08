import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
vi.mock('../api/_lib/authority.js', async original => ({ ...await original(), rippleRpcWithSource: vi.fn() }));
vi.mock('../api/_lib/rate-limit.js', () => ({ clientKey: () => 'policy-test', take: vi.fn(() => ({ok:true})) }));
import { rippleRpcWithSource } from '../api/_lib/authority.js';
import { take } from '../api/_lib/rate-limit.js';
import handler, {readPolicyEvidence} from '../api/_lib/routes/policy-decide.js';
import {validatePolicyRequest, policyDecision, engineEvidence, LIMIT_PER_MINUTE, MAX_CREDENTIAL_PAGES} from '../api/_lib/policy-decision.js';
import {canonical} from '../api/_lib/asset-risk-receipt.js';
import {evaluatePolicy, verdictForChecks, DOMAIN_REGISTRY} from '../api/_lib/policy-engine.js';
import {evaluatePolicy as desktopEvaluate, verdictForChecks as desktopVerdict} from '../src/lib/policy';
import {renderPolicyEngine} from '../scripts/build-policy-engine.mjs';
const captured=JSON.parse(readFileSync(new URL('./fixtures/policy-genesis-mainnet.json',import.meta.url),'utf8'));
const request=captured.request, evidence=captured.evidence;
const copy=()=>structuredClone(evidence);
const req=patch=>({method:'POST',headers:{'content-type':'application/json'},body:request,...patch});
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
function serve(command,params){
 const e=copy();let result;
 if(command==='ledger')result={ledger_index:e.ledger_index,ledger_hash:e.ledger_hash,validated:true,ledger:{ledger_index:e.ledger_index,ledger_hash:e.ledger_hash,close_time:e.close_time}};
 else if(command==='account_info')result=e.account;
 else if(command==='ledger_entry')result=e.reserve;
 else if(command==='account_objects')result={ledger_index:e.ledger_index,ledger_hash:e.ledger_hash,validated:true,account:request.account,account_objects:e.credentials};
 else throw Error('Unexpected command');
 return {result,endpoint:e.sources[0].endpoint};
}
beforeEach(()=>{vi.clearAllMocks();take.mockReturnValue({ok:true});rippleRpcWithSource.mockImplementation(serve);});

describe('shared deterministic rules',()=>{
 it('compiles the API artifact exactly from the canonical desktop rules',async()=>{
  expect(await renderPolicyEngine()).toBe(readFileSync(new URL('../api/_lib/policy-engine.js',import.meta.url),'utf8'));
  const normalized=engineEvidence(request,copy());
  const input={...normalized,domain:DOMAIN_REGISTRY.find(p=>p.id===request.profile),amountXrp:request.amount_xrp};
  const server=evaluatePolicy(input), desktop=desktopEvaluate(input);
  expect(server.checks).toEqual(desktop.checks);expect(server.verdict).toBe(desktop.verdict);
  expect(desktopVerdict(server.checks)).toBe(verdictForChecks(server.checks));
 });
 it('covers all verdict states using actual recorded account checks, without inventing ledger facts',async()=>{
  const report=await policyDecision(request,copy());
  expect(report.verdict).toBe('NO-GO');
  // These are explicit policy-check selections, not fabricated mainnet readings.
  const pass=report.checks.filter(c=>c.passed), advisory=report.checks.filter(c=>c.severity==='warn'&&!c.passed);
  expect(pass.length).toBeGreaterThan(0);expect(advisory.length).toBeGreaterThan(0);
  expect(verdictForChecks(pass)).toBe('go');
  expect(verdictForChecks([...pass,...advisory])).toBe('hold');
  expect(verdictForChecks(report.checks)).toBe('no-go');
  const absent=await policyDecision(request,{...copy(),credentials:null});
  expect(absent.verdict).toBe('INSUFFICIENT DATA');expect(absent.missing).toContain('credentials');
 });
 it('preserves the desktop result for complete recorded evidence and hashes the entire report',async()=>{
  const normalized=engineEvidence(request,copy());
  const same=evaluatePolicy({...normalized,domain:DOMAIN_REGISTRY.find(p=>p.id===request.profile),amountXrp:request.amount_xrp});
  const {receipt,...body}=await policyDecision(request,copy());
  expect(body.checks).toEqual(same.checks);expect(body.ledger_index).toBe(captured.evidence.ledger_index);
  expect(receipt.digest).toBe(createHash('sha256').update(canonical(body)).digest('hex').toUpperCase());
  const tampered={...body,verdict:'GO'};
  expect(createHash('sha256').update(canonical(tampered)).digest('hex').toUpperCase()).not.toBe(receipt.digest);
 });
 it.each(['account','credentials','reserve'])('abstains for missing %s even when a known rule could block',async kind=>{
  const e=copy();e[kind]=null;const report=await policyDecision(request,e);
  expect(report.verdict).toBe('INSUFFICIENT DATA');expect(report.missing).toContain(kind);expect(report.checks).toEqual([]);
 });
});

describe('HTTP contract and public evidence',()=>{
 it('reads real-shaped captured replies at a single ledger hash; never trusts caller facts',async()=>{
  const res=response();await handler(req(),res);
  expect(res.code).toBe(200);expect(res.body.verdict).toBe('NO-GO');expect(res.body.missing).toEqual([]);
  for(const [command,params]of rippleRpcWithSource.mock.calls)if(command!=='ledger'){expect(params.ledger_hash).toBe(evidence.ledger_hash);expect(params.ledger_index).toBeUndefined();}
  expect(res.headers['Cache-Control']).toBe('no-store');expect(take).toHaveBeenCalledWith('policy-decide:policy-test',{limit:LIMIT_PER_MINUTE});
 });
 it.each([[{method:'GET'},405],[{headers:{'content-type':'text/plain'}},415],[{body:{...request,extra:'x'.repeat(5000)}},413],[{body:{...request,credentials:[]}},400],[{body:{...request,amount_xrp:NaN}},400],[{body:{...request,amount_xrp:0.0000001}},400],[{body:{...request,amount_xrp:0.00000000001}},400],[{body:{...request,ledger_index:1.5}},400],[{body:{...request,profile:'__proto__'}},400],[{body:'not-json'},400]])('refuses bad input before public-node reads',async(patch,code)=>{
  const res=response();await handler(req(patch),res);expect(res.code).toBe(code);expect(rippleRpcWithSource).not.toHaveBeenCalled();
 });
 it('returns Retry-After at the configured abuse cap, without reading nodes',async()=>{
  take.mockReturnValue({ok:false,retryAfter:25});const res=response();await handler(req(),res);
  expect(res.code).toBe(429);expect(res.headers['Retry-After']).toBe('25');expect(rippleRpcWithSource).not.toHaveBeenCalled();
 });
 it('returns a receipt-bearing abstention when public sources fail, without echoing upstream secrets',async()=>{
  rippleRpcWithSource.mockRejectedValue(Error('sensitive provider credential'));const res=response();await handler(req(),res);
  expect(res.body.verdict).toBe('INSUFFICIENT DATA');expect(res.body.ledger_index).toBeNull();expect(res.body.receipt.digest).toMatch(/^[A-F0-9]{64}$/);expect(JSON.stringify(res.body)).not.toContain('sensitive');
 });
 it('does not decide on unvalidated or mismatched evidence',async()=>{
  rippleRpcWithSource.mockImplementation((command,params)=>{const r=serve(command,params);if(command==='account_info')r.result.ledger_hash='0'.repeat(64);return r;});
  const e=await readPolicyEvidence(request);expect(e.missing).toContain('account');expect((await policyDecision(request,e)).verdict).toBe('INSUFFICIENT DATA');
 });
 it('bounds credential pagination and abstains rather than interpreting a truncated list as empty',async()=>{
  rippleRpcWithSource.mockImplementation((command,params)=>{const r=serve(command,params);if(command==='account_objects')r.result.marker='test-pagination-continuation-'+rippleRpcWithSource.mock.calls.length;return r;});
  const e=await readPolicyEvidence(request);expect(e.missing).toContain('credentials_pagination');
  expect(rippleRpcWithSource.mock.calls.filter(([c])=>c==='account_objects')).toHaveLength(MAX_CREDENTIAL_PAGES);
  expect((await policyDecision(request,e)).verdict).toBe('INSUFFICIENT DATA');
 });
 it.each([
  ['ledger', 'validated_ledger', r=>{r.ledger.ledger_index += 1;}],
  ['ledger', 'validated_ledger', r=>{r.ledger.ledger_hash='0'.repeat(64);}],
  ['ledger', 'validated_ledger', r=>{r.ledger.close_time=Number.MAX_SAFE_INTEGER;}],
  ['account_info', 'account', r=>{r.account_data.Account='wrong account';}],
  ['ledger_entry', 'reserve', r=>{r.index='0'.repeat(64);}],
  ['ledger_entry', 'reserve', r=>{delete r.node.ReserveIncrementDrops;r.node.ReserveIncrement=200000;}],
  ['account_objects', 'credentials', r=>{delete r.account;}],
  ['account_objects', 'credentials', r=>{r.account_objects=[null];}],
  ['account_objects', 'credentials', r=>{r.account_objects=[{LedgerEntryType:'Credential'}];}],
  ['account_objects', 'credentials_pagination', r=>{r.marker=null;}],
  ['account_objects', 'credentials_pagination', r=>{r.marker='repeat';}],
 ])('abstains on incomplete or inconsistent %s evidence',async(command,missing,change)=>{
  rippleRpcWithSource.mockImplementation((c,params)=>{const r=serve(c,params);if(c===command)change(r.result);return r;});
  const res=response();await handler(req(),res);
  expect(res.code).toBe(200);expect(res.body.verdict).toBe('INSUFFICIENT DATA');
  expect(res.body.missing).toContain(missing);expect(res.body.evidence).toBeNull();expect(res.body.checks).toEqual([]);
  expect(res.body.receipt.digest).toMatch(/^[A-F0-9]{64}$/);
  if(command==='ledger')expect(rippleRpcWithSource).toHaveBeenCalledTimes(1);
 });
 it('does not join paginated evidence after a provider changes',async()=>{
  rippleRpcWithSource.mockImplementation((command,params)=>{
   const r=serve(command,params);
   if(command==='account_objects'){
    if(!Object.hasOwn(params,'marker'))r.result.marker={page:2};
    else r.endpoint='https://second-provider.example';
   }
   return r;
  });
  const res=response();await handler(req(),res);
  expect(res.body.verdict).toBe('INSUFFICIENT DATA');expect(res.body.missing).toContain('credentials_pagination');
 });
 it('accepts complete pagination from one provider, including an empty first page',async()=>{
  rippleRpcWithSource.mockImplementation((command,params)=>{
   const r=serve(command,params);
   if(command==='account_objects'&&!Object.hasOwn(params,'marker'))r.result.marker={page:2};
   return r;
  });
  const res=response();await handler(req(),res);
  expect(res.body.verdict).toBe('NO-GO');expect(res.body.missing).toEqual([]);
  expect(rippleRpcWithSource.mock.calls.filter(([c])=>c==='account_objects')).toHaveLength(2);
 });
 it('does not issue a decision where floating-point math disagrees with exact drops',async()=>{
  const e=copy();
  e.account.account_data.Balance='1200000';e.account.account_data.OwnerCount=1;
  const spend={...request,amount_xrp:0.1};
  e.reserve.node.ReserveBaseDrops='1000000';e.reserve.node.ReserveIncrementDrops='100000';
  const report=await policyDecision(spend,e);
  expect(report.verdict).toBe('INSUFFICIENT DATA');expect(report.missing).toContain('numeric_precision');
 });
 it('rejects caller-controlled endpoints, profiles and ledger evidence',()=>{
  expect(()=>validatePolicyRequest({...request,endpoint:'https://example.com'})).toThrow();
  expect(()=>validatePolicyRequest({...request,profile:{requirements:[]}})).toThrow();
 });
});

 it('keeps the published policy example reproducible from its full recorded response',()=>{
  const example=JSON.parse(readFileSync(new URL('../data/api-examples.json',import.meta.url),'utf8')).examples['policy-decision'];
  const {receipt,...body}=example.response;
  expect(receipt.digest).toBe(createHash('sha256').update(canonical(body)).digest('hex').toUpperCase());
  expect(example.ledger_index).toBe(body.ledger_index);
  expect(example.request_body).toEqual(body.request);
  expect(Date.parse(example.captured_at)).not.toBeNaN();
 });
