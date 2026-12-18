import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import apiTools from '../api/tools.js';
import { compareRehearsal, InputError } from '../api/_lib/withdrawal-rehearsal.js';
import { buildWithdrawalRehearsal } from '../scripts/build-withdrawal-rehearsal.mjs';

const publicPath='/api/v1/rehearsals/sample';
async function call(suffix='',options={}) {
  let status,body;
  const headers={};
  const req={url:publicPath+suffix,method:'GET',headers:{},...options};
  const res={setHeader(k,v){headers[k.toLowerCase()]=v;},status(n){status=n;return this;},json(value){body=structuredClone(value);return this;}};
  await apiTools(req,res);
  return {status,body,headers};
}
const cases=[
  ['clean','GO','PASS','Migration lead'],
  ['short-delivery','NO-GO','MISMATCH','Chain integration'],
  ['missing-journal','HOLD','UNKNOWN','Finance operations'],
  ['duplicate-journal','NO-GO','MISMATCH','Finance operations'],
];
describe('public withdrawal rehearsal',()=>{
  it('emits a restrictive page CSP ahead of every resource',async()=>{
    let path,html;
    await buildWithdrawalRehearsal((name,contents)=>{path=name;html=contents;});
    expect(path).toBe('withdrawal-rehearsal/index.html');
    const policy=html.indexOf('http-equiv="Content-Security-Policy"');
    expect(policy).toBeGreaterThan(0);
    expect(policy).toBeLessThan(html.indexOf('<link'));
    expect(policy).toBeLessThan(html.indexOf('<script'));
    expect(html).toContain("connect-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'");
  });
  it('labels the interactive sample separately from the historical public case',async()=>{
    let html;
    await buildWithdrawalRehearsal((name,contents)=>{html=contents;});
    expect(html).toContain('RESEARCH PREVIEW / 01');
    const publicNote=html.slice(html.indexOf('id="wr-public-evidence"'));
    expect(html.slice(0,html.indexOf('id="wr-public-evidence"'))).toContain('01 / SAMPLE DATA');
    expect(publicNote).toContain('HOLD / private records unavailable');
    expect(publicNote).toContain('Rate limited; no result');
    expect(publicNote).not.toContain('id="wr-run"');
  });
  it.each(cases)('generates %s through the tool mux',async(id,gate,verdict,owner)=>{
    const r=await call('?case='+id);
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toMatchObject({caseId:id,environment:'synthetic_fixture',gate,report:{verdict,provenance:'caller_supplied_not_independently_verified'},next:{owner}});
    expect(compareRehearsal(r.body.fixture)).toEqual(r.body.report);
    expect(r.body.fixture.after.network).toBeUndefined();
    expect(r.body.fixture.after.receipt.network).toBe('synthetic-testnet');
    expect(r.body.report.evidenceDigest).toMatch(/^sha256:[a-f0-9]{64}$/);
  });
  it('explains the hold in the page and displays exact human and raw amounts',async()=>{
    let html;
    await buildWithdrawalRehearsal((_,contents)=>{html=contents;});
    const node=()=>({
      textContent:'',dataset:{},handlers:{},hidden:false,
      addEventListener(event,fn){this.handlers[event]=fn;},
      setAttribute(){},removeAttribute(){},append(){},replaceChildren(){},
    });
    const elements=Object.fromEntries([...html.matchAll(/id="(wr-[^"]+)"/g)].map(([,id])=>[id,node()]));
    const choices=[{value:'clean',checked:true},{value:'missing-journal',checked:false},{value:'short-delivery',checked:false}];
    elements['wr-cases'].querySelector=()=>choices.find(c=>c.checked);
    elements['wr-cases'].querySelectorAll=()=>choices;
    const source=await readFile(new URL('../site/assets/withdrawal-rehearsal.js',import.meta.url),'utf8');
    runInNewContext(source,{
      document:{getElementById:id=>elements[id],createElement:node},
      fetch:async url=>{
        const r=await call(new URL(url,'https://test.invalid').search);
        return {ok:r.status===200,headers:{get:()=> 'application/json'},json:()=>r.body};
      },
      AbortController,URLSearchParams,location:{search:'?case=missing-journal'},setTimeout,clearTimeout,
    });
    const run=()=>elements['wr-run'].handlers.click();
    const text=id=>elements['wr-'+id].textContent;
    await run();
    expect(elements['wr-result'].hidden).toBe(false);
    expect(text('gate')).toBe('HOLD');
    expect(text('owner')).toBe('Finance operations');
    expect(text('why')).toBe('No accounting record supplied for this payout.');
    expect(elements['wr-why'].hidden).toBe(false);
    expect(choices[1].checked).toBe(true);
    expect(text('posted')).toBe('0');
    expect(text('payout-id')).toBe('order-after');
    expect(text('run-id')).toBe('sample-after');
    expect(text('expected')).toBe('1 NEAR');
    expect(text('delivered')).toBe('1 NEAR');
    expect(text('expected-raw')).toBe('1000000000000000000000000 yoctoNEAR');
    expect(elements['wr-expected-details'].open).toBe(false);
    choices[1].checked=false; choices[2].checked=true;
    await run();
    expect(text('gate')).toBe('NO-GO');
    expect(elements['wr-why'].hidden).toBe(true);
    expect(text('delivered')).toBe('0.999999999999999999999999 NEAR');
  });
  it('rejects all non-synthetic inputs and fails closed',async()=>{
    for (const [query,opts,expected] of [
      ['',{},400],['?case=clean&case=missing-journal',{},400],['?case=clean&customer=private',{},400],
      ['?case=__proto__',{},404],['?case=bogus',{},404],['?case=clean',{body:{test:true}},400],
      ['?case=clean',{headers:{'content-length':'1'}},400],['?case=clean',{headers:{'transfer-encoding':'chunked'}},400],
      ['?case=clean',{method:'POST'},405],['?case=clean',{method:'HEAD'},405],
      ['?case='+'x'.repeat(300),{},400],['?case=clean&tool=v1/rehearsals/sample&tool=another',{},400],
    ]){
      const r=await call(query,opts);
      expect(r.status).toBe(expected);
      expect(r.body).not.toHaveProperty('fixture');
    }
    const rewritten=await call('',{url:'/api/tools?tool=v1%2Frehearsals%2Fsample&case=clean'});
    expect(rewritten.status).toBe(200);
    expect(rewritten.body.gate).toBe('GO');
  });
  it('distinguishes declared finality, success, and record linkage',async()=>{
    const {body}=await call('?case=clean');
    const alter=fn=>{const fixture=structuredClone(body.fixture);fn(fixture.after);return compareRehearsal(fixture).verdict;};
    expect(alter(s=>s.receipt.finality='nonfinal')).toBe('UNKNOWN');
    expect(alter(s=>delete s.receipt.blockRef)).toBe('UNKNOWN');
    expect(alter(s=>s.receipt.execution='failed')).toBe('MISMATCH');
    expect(alter(s=>s.receipt.network='mainnet')).toBe('MISMATCH');
    expect(alter(s=>s.postings[0].orderId='mismatched-order')).toBe('MISMATCH');
    expect(alter(s=>s.postingsComplete=false)).toBe('UNKNOWN');
    expect(alter(s=>s.postings=[])).toBe('UNKNOWN');
    expect(alter(s=>delete s.receipt.signingScheme)).toBe('UNKNOWN');
    expect(alter(s=>s.postings.push({...s.postings[0]}))).toBe('UNKNOWN');
    expect(()=>alter(s=>s.receipt.privateKey='disallowed')).toThrow(InputError);
    expect(()=>alter(s=>s.receipt.amountAtomic=1)).toThrow(InputError);
  });
});
