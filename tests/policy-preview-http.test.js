import { describe,it,expect } from 'vitest';
import { createServer,request } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createPolicyPreviewHandler } from '../scripts/policy-evaluation/preview-http.mjs';
import { MAX_BYTES } from '../scripts/policy-evaluation.mjs';

const account='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',other='rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B';
const token='nsh_policy_eval_'+Buffer.alloc(32,17).toString('base64url');
const token2='nsh_policy_eval_'+Buffer.alloc(32,23).toString('base64url');
const digest=x=>createHash('sha256').update(x).digest('hex');
const time=Date.parse('2026-01-02T00:00:00.000Z');
const grant=(key=token,institution_id='synthetic-desk-a',accounts=[account],profiles=['d-retail'])=>({
 institution_id,token_sha256:digest(key),issued_at:'2026-01-01T00:00:00.000Z',expires_at:'2026-01-15T00:00:00.000Z',accounts,profiles,
});
const config=(entries=[grant()])=>({
 NOSHASHI_POLICY_EVALUATION_ENABLED:'true',NOSHASHI_POLICY_EVALUATION_ENVIRONMENT:'isolated-evaluation',
 NOSHASHI_POLICY_EVALUATION_GRANTS:JSON.stringify(entries)
});
const hash='A'.repeat(64),index=100,fee='4BC50C9B0D8515D3EAAE1E74B29A95804346C491EE1A95BF25E4AAB854A6A651';
const pinned={ledger_hash:hash,ledger_index:index,validated:true};
const snapshot=()=>({
 schema:'noshashi.offline-policy-snapshot.v1',declared_network:'XRPL Mainnet',
 request:{account,amount_xrp:1,profile:'d-retail'},
 ledger:{...pinned,ledger:{ledger_hash:hash,ledger_index:index,close_time:1000}},
 account:{...pinned,account_data:{Account:account,LedgerEntryType:'AccountRoot',Balance:'100000000',OwnerCount:1,Sequence:100,Domain:'746573742e696e76616c6964'}},
 reserve:{...pinned,index:fee,node:{LedgerEntryType:'FeeSettings',index:fee,ReserveBaseDrops:'1000000',ReserveIncrementDrops:'200000'}},
 credential_pages:[{request_marker:null,result:{...pinned,account,account_objects:[{LedgerEntryType:'Credential',Subject:account,Issuer:other,CredentialType:'4b59435f4c4556454c5f31',Flags:65536}]}}],
});
async function withServer(env,fn,now=()=>time) {
 const server=createServer(createPolicyPreviewHandler({env,now}));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const send=(opts={})=>new Promise((resolve,reject)=>{
  const bytes=opts.raw===undefined?Buffer.from(JSON.stringify(snapshot(),null,2)):Buffer.from(opts.raw);
  const headers={'content-type':'application/json','content-length':String(bytes.length),authorization:'Bearer '+token,...opts.headers};
  if(opts.dropHeader)delete headers[opts.dropHeader];
  const req=request({host:'127.0.0.1',port:server.address().port,path:opts.path||'/api/v1/policy/decide',method:opts.method||'POST',headers},res=>{
   const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
  });
  req.once('error',reject);req.end(bytes);
 });
 try {await fn(send,server.address().port);}finally{await new Promise(resolve=>server.close(resolve));}
}

describe('isolated policy preview HTTP transport (synthetic operator grants)',()=>{
 it('stays unregistered with the public router and deployment rewrites',()=>{
  const router=readFileSync('api/tools.js','utf8'),vercel=readFileSync('vercel.json','utf8');
  expect(router).not.toContain('policy-evaluation/preview-http');
  expect(router).not.toContain('v1/policy/decide');
  expect(vercel).not.toContain('/api/v1/policy/decide');
 });
 it.each([{}, {...config(),NOSHASHI_POLICY_EVALUATION_ENABLED:'false'}, {...config(),VERCEL_ENV:'production'},
  {...config(),NOSHASHI_POLICY_EVALUATION_ENVIRONMENT:'production'}, {...config(),NOSHASHI_POLICY_EVALUATION_GRANTS:'not JSON'},
  config([grant(),grant()]),config([{...grant(),expires_at:'2027-01-15T00:00:00.000Z'}])])('fails closed without valid explicit evaluation configuration',async env=>{
  await withServer(env,async send=>{expect((await send()).status).toBe(404);});
 });
 it('returns actual bounded policy evaluation over loopback with exact input fingerprint and no authority',async()=>{
  await withServer(config(),async send=>{
   const raw=JSON.stringify(snapshot(),null,2)+'\n',r=await send({raw});
   expect(r.status).toBe(200);expect(r.headers['cache-control']).toBe('no-store');
   expect(r.body.institution_scope).toBe('synthetic-desk-a');
   expect(r.body.evaluation.input_sha256).toBe(digest(raw).toUpperCase());
   expect(r.body.evaluation.verdict).toBe('HOLD');expect(r.body.evaluation.conditional_rules.conditional_verdict).toBe('go');
   expect(r.body.evaluation.authorization).toBe(false);expect(r.body.evaluation.evidence_authenticated).toBe(false);
   expect(r.body.evaluation.network_authenticated).toBe(false);expect(JSON.stringify(r.body)).not.toContain(token);
   const x=snapshot();delete x.credential_pages;
   const hold=await send({raw:JSON.stringify(x)});
   expect(hold.body.evaluation.verdict).toBe('INSUFFICIENT DATA');expect(hold.body.evaluation.conditional_rules).toBeNull();
  });
 });
 it('rejects other routes and methods, missing or wrong credentials, and out-of-scope accounts or profiles',async()=>{
  await withServer(config(),async send=>{
   expect((await send({path:'/api/v1/other'})).status).toBe(404);
   expect((await send({method:'GET'})).status).toBe(405);
   expect((await send({dropHeader:'authorization'})).status).toBe(401);
   expect((await send({headers:{authorization:'Bearer '+token2}})).status).toBe(401);
   expect((await send({headers:{authorization:'Bearer '+token+', Bearer '+token2}})).status).toBe(401);
   expect((await send({headers:{authorization:['Bearer '+token,'Bearer '+token2]}})).status).toBe(400);
   for(const patch of [{account:other},{profile:'d-custody'}]) {
    const x=snapshot();Object.assign(x.request,patch);
    const r=await send({raw:JSON.stringify(x)});expect(r.status).toBe(403);expect(r.body.evaluation).toBeUndefined();
   }
  });
 });
 it('does not authorize expired grants and rechecks expiration after upload',async()=>{
  const expired=Date.parse('2026-01-15T00:00:00.000Z');
  await withServer(config(),async send=>{expect((await send()).status).toBe(401);},()=>expired);
  let calls=0;
  await withServer(config(),async send=>{expect((await send()).status).toBe(401);},()=>calls++===0?time:expired);
 });
 it('rejects ambiguous or oversized body framing and avoids echoing data on invalid JSON',async()=>{
  await withServer(config(),async send=>{
   const r=await send({raw:'private-invalid',headers:{'content-type':'application/json'}});
   expect(r.status).toBe(400);expect(JSON.stringify(r.body)).not.toContain('private-invalid');
   expect((await send({headers:{'content-type':'text/plain'}})).status).toBe(415);
   expect((await send({headers:{'content-encoding':'gzip'}})).status).toBe(400);
   expect((await send({raw:'',headers:{'content-length':String(MAX_BYTES+1)}})).status).toBe(413);
   expect((await send({dropHeader:'content-length',headers:{'transfer-encoding':'chunked'}})).status).toBe(400); // node uses chunked transfer
  });
 });
 it('blocks a slow incomplete upload at the raw body deadline',async()=>{
  await withServer(config(),async (_send,port)=>{
   const result=await new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port,path:'/api/v1/policy/decide',method:'POST',
      headers:{authorization:'Bearer '+token,'content-type':'application/json','content-length':'64'}},res=>{
     const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>{
       resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))});req.destroy();
     });
    });
    req.on('error',reject);req.write('{');
   });
   expect(result.status).toBe(408);expect(result.body.evaluation).toBeUndefined();
  });
 },12_000);
 it('caps evaluation requests across keys of one institution and separates another institution',async()=>{
  await withServer(config([grant(),grant(token2,'synthetic-desk-a'),grant('nsh_policy_eval_'+Buffer.alloc(32,29).toString('base64url'),'synthetic-desk-b')]),async send=>{
   for(let i=0;i<10;i++)expect((await send({headers:{authorization:'Bearer '+(i%2?token:token2)}})).status).toBe(200);
   expect((await send({headers:{authorization:'Bearer '+token2}})).status).toBe(429);
   const b=await send({headers:{authorization:'Bearer nsh_policy_eval_'+Buffer.alloc(32,29).toString('base64url')}});
   expect(b.status).toBe(200);expect(b.body.institution_scope).toBe('synthetic-desk-b');
  });
 });
});
