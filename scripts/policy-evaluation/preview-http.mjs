// Isolated HTTP evaluation adapter. Deliberately NOT wired to api/tools.js,
// Vercel, billing or a public router. Never accept a production invocation.
import { createHash, timingSafeEqual } from 'node:crypto';
import { isValidClassicAddress } from 'ripple-address-codec';
import { DOMAIN_REGISTRY } from './engine.mjs';
import { readPolicySnapshot, MAX_BYTES } from '../policy-evaluation.mjs';

const PATH = '/api/v1/policy/decide';
const MAX_GRANTS = 32;
const MAX_GRANT_WINDOW = 30*24*60*60*1000;
const RATE = 10; // per institution, per warm process, per minute; not distributed
const RATE_WINDOW = 60_000;
const MAX_INFLIGHT = 8;
const INSTITUTION_INFLIGHT = 2;
const BODY_DEADLINE = 5000;
const record = x => x!==null && typeof x==='object' && !Array.isArray(x);
const keys = (x, set) => record(x) && Object.keys(x).length===set.length && Object.keys(x).every(k=>set.includes(k));
const address = x => typeof x==='string' && x.length<=35 && isValidClassicAddress(x);
const profile = x => typeof x==='string' && DOMAIN_REGISTRY.some(p=>p.id===x);
const timestamp = x => {
  if(typeof x!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x))return null;
  const ms=Date.parse(x);
  return Number.isFinite(ms) && new Date(ms).toISOString()===x ? ms:null;
};
const sha = b => createHash('sha256').update(b).digest();
const validSecret = x => {
  if(typeof x!=='string' || !/^nsh_policy_eval_[A-Za-z0-9_-]{43}$/.test(x))return false;
  const encoded=x.slice('nsh_policy_eval_'.length), decoded=Buffer.from(encoded,'base64url');
  return decoded.length===32 && decoded.toString('base64url')===encoded;
};

function readGrants(env) {
  // A separate opt-in is needed even on Preview; the explicit production
  // veto cannot be overridden by any grant or flag.
  if(env.NOSHASHI_POLICY_EVALUATION_ENABLED!=='true' ||
     env.NOSHASHI_POLICY_EVALUATION_ENVIRONMENT!=='isolated-evaluation' ||
     env.VERCEL_ENV==='production')return null;
  const raw=env.NOSHASHI_POLICY_EVALUATION_GRANTS;
  if(typeof raw!=='string' || raw.length>32_768)return null;
  try {
    const entries=JSON.parse(raw);
    if(!Array.isArray(entries)||entries.length<1||entries.length>MAX_GRANTS)return null;
    const hashes=new Set(), grants=[];
    for(const g of entries) {
      if(!keys(g,['institution_id','token_sha256','issued_at','expires_at','accounts','profiles'])||
         typeof g.institution_id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(g.institution_id)||
         typeof g.token_sha256!=='string'||!/^[a-f0-9]{64}$/.test(g.token_sha256)||
         hashes.has(g.token_sha256)||!Array.isArray(g.accounts)||g.accounts.length<1||g.accounts.length>16||
         !g.accounts.every(address)||new Set(g.accounts).size!==g.accounts.length||
         !Array.isArray(g.profiles)||g.profiles.length<1||g.profiles.length>DOMAIN_REGISTRY.length||
         !g.profiles.every(profile)||new Set(g.profiles).size!==g.profiles.length)return null;
      const issued=timestamp(g.issued_at), expires=timestamp(g.expires_at);
      if(issued===null||expires===null||issued>=expires||expires-issued>MAX_GRANT_WINDOW)return null;
      hashes.add(g.token_sha256);
      grants.push({institution:g.institution_id,digest:Buffer.from(g.token_sha256,'hex'),issued,expires,
        accounts:g.accounts,profiles:g.profiles});
    }
    return grants;
  }catch{return null;}
}
function uniqueSensitiveHeaders(req) {
  const seen=new Set(), sensitive=new Set(['authorization','content-length','content-type','content-encoding','transfer-encoding']);
  if(!Array.isArray(req.rawHeaders))return false; // exact raw transport required
  for(let i=0;i<req.rawHeaders.length;i+=2) {
    const h=String(req.rawHeaders[i]).toLowerCase();
    if(sensitive.has(h)){if(seen.has(h))return false;seen.add(h);}
  }
  return true;
}
function authorize(req, grants, now) {
  const header=req.headers.authorization;
  if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
  const token=header.slice(7);
  if(!validSecret(token))return null;
  const digest=sha(token);let match=null;
  for(const grant of grants) {
    if(timingSafeEqual(digest,grant.digest)&&grant.issued<=now&&now<grant.expires)match=grant;
  }
  return match;
}

class BodyError extends Error {
  constructor(status){super('Unreadable request body.');this.status=status;}
}
function readRaw(req, expected) {
  return new Promise((resolve,reject)=>{
    let length=0, finished=false; const chunks=[];
    const timer=setTimeout(()=>done(new BodyError(408)),BODY_DEADLINE);
    function done(err) {
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      req.removeListener('data',onData);req.removeListener('end',onEnd);
      req.removeListener('aborted',onAbort);req.removeListener('error',onAbort);
      if(err){req.on('error',()=>{});req.pause();reject(err);}
      else resolve(Buffer.concat(chunks,length));
    }
    function onData(chunk) {
      if(!Buffer.isBuffer(chunk)){done(new BodyError(400));return;}
      length+=chunk.length;
      if(length>expected||length>MAX_BYTES){done(new BodyError(413));return;}
      chunks.push(chunk);
    }
    function onEnd(){done(length===expected?null:new BodyError(400));}
    function onAbort(){done(new BodyError(400));}
    req.on('data',onData);req.once('end',onEnd);req.once('aborted',onAbort);req.once('error',onAbort);
  });
}

function send(res,status,body,headers={}) {
  // Closing the connection bounds refused or stalled request bodies; no
  // raw request contents, auth header, secret hashes or evidence in errors.
  if(res.destroyed||res.writableEnded)return;
  const output=JSON.stringify(body);
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',
    'x-content-type-options':'nosniff','connection':'close','content-length':Buffer.byteLength(output),...headers});
  res.end(output);
}

export function createPolicyPreviewHandler({env=process.env,now=Date.now}={}) {
  const limits=new Map(), active=new Map();let globalActive=0;
  function take(institution,time) {
    for(const [key,slot] of limits)if(slot.ends<=time)limits.delete(key);
    let slot=limits.get(institution);
    if(!slot) {
      if(limits.size>=MAX_GRANTS)return false;
      limits.set(institution,slot={ends:time+RATE_WINDOW,used:0});
    }
    if(slot.used>=RATE)return false;
    slot.used++;return true;
  }
  return async function policyPreview(req,res) {
    const grants=readGrants(env);
    if(!grants||req.url!==PATH)return send(res,404,{error:'NOT_FOUND'});
    if(req.method!=='POST')return send(res,405,{error:'METHOD_NOT_ALLOWED'},{allow:'POST'});
    if(!uniqueSensitiveHeaders(req))return send(res,400,{error:'AMBIGUOUS_HEADERS'});
    const deny=()=>send(res,401,{error:'UNAUTHORIZED'},{'www-authenticate':'Bearer'});
    const time=now(), grant=authorize(req,grants,time);
    if(!grant)return deny();
    // A body parser would erase the input-byte provenance; do not silently
    // reserialize it or let compressed/chunked bodies bypass the cap.
    if(req.body!==undefined || req.headers['transfer-encoding']!==undefined ||
       (req.headers['content-encoding']!==undefined&&req.headers['content-encoding']!=='identity'))return send(res,400,{error:'RAW_BODY_REQUIRED'});
    if(typeof req.headers['content-type']!=='string'||
       !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']))return send(res,415,{error:'JSON_REQUIRED'});
    const size=req.headers['content-length'];
    if(typeof size!=='string'||!/^\d{1,9}$/.test(size)||Number(size)<1)return send(res,411,{error:'CONTENT_LENGTH_REQUIRED'});
    const length=Number(size);
    if(length>MAX_BYTES)return send(res,413,{error:'BODY_TOO_LARGE'});
    const current=active.get(grant.institution)||0;
    if(globalActive>=MAX_INFLIGHT||current>=INSTITUTION_INFLIGHT||!take(grant.institution,time))return send(res,429,{error:'RATE_LIMITED'},{'retry-after':'60'});
    globalActive++;active.set(grant.institution,current+1);
    try {
      const bytes=await readRaw(req,length);
      // Revalidate the current grant and enabled state before touching policy
      // evidence: a grant may expire or be revoked during a slow upload.
      const fresh=readGrants(env);
      if(!fresh)return send(res,404,{error:'NOT_FOUND'});
      const currentGrant=authorize(req,fresh,now());
      if(!currentGrant||currentGrant.institution!==grant.institution)return deny();
      let scope;
      try {
        scope=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))?.request;
      }catch{return send(res,400,{error:'INVALID_SNAPSHOT'});}
      if(!record(scope)||typeof scope.account!=='string'||typeof scope.profile!=='string')
        return send(res,400,{error:'INVALID_SNAPSHOT'});
      if(!currentGrant.accounts.includes(scope.account)||!currentGrant.profiles.includes(scope.profile))
        return send(res,403,{error:'SCOPE_DENIED'});
      let evaluation;
      try { evaluation=readPolicySnapshot(bytes); }
      catch {return send(res,400,{error:'INVALID_SNAPSHOT'});}
      // This is a local administrative scope, not verified institutional
      // identity or authenticated evidence. The nested receipt covers the
      // evaluation only, not this transport metadata.
      return send(res,200,{transport:'ISOLATED_POLICY_EVALUATION',institution_scope:currentGrant.institution,evaluation});
    }catch(err){return send(res,err instanceof BodyError?err.status:400,{error:'UNREADABLE_BODY'});}
    finally {
      globalActive--;
      const remaining=(active.get(grant.institution)||1)-1;
      if(remaining<=0)active.delete(grant.institution);else active.set(grant.institution,remaining);
    }
  };
}
