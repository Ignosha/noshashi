#!/usr/bin/env node
// Offline reference-profile evaluation only. No network, hosted route, signing,
// credential verification, custody, or payment authorization is implemented.
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { isValidClassicAddress } from 'ripple-address-codec';
import { evaluatePolicy, DOMAIN_REGISTRY } from './policy-evaluation/engine.mjs';

export const MAX_BYTES = 256 * 1024;
const SCHEMA = 'noshashi.offline-policy-snapshot.v1';
const FEE_SETTINGS = '4BC50C9B0D8515D3EAAE1E74B29A95804346C491EE1A95BF25E4AAB854A6A651';
const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const allowed = (o, keys) => isRecord(o) && Object.keys(o).every(k => keys.includes(k));
const uint32 = v => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v) ? v.toUpperCase() : null;
const idx = v => {
  if (typeof v === 'string' && /^[1-9][0-9]{0,9}$/.test(v)) v = Number(v);
  return uint32(v) && v > 0 ? v : null;
};
const address = v => typeof v === 'string' && v.length <= 35 && isValidClassicAddress(v);
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
// Local .mjs runtime intentionally imports no hosted .js module. Test parity
// against the hosted canonicalizer for report fingerprints.
function canonical(value) {
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if (value && typeof value==='object') return '{'+Object.keys(value).sort()
    .filter(k=>value[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value ?? null);
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex').toUpperCase();
const drops = (v,allowNumber=false) => {
  if (typeof v === 'number' && (!allowNumber || !Number.isSafeInteger(v) || v < 0)) return null;
  return /^[0-9]{1,18}$/.test(String(v ?? '')) && ['number','string'].includes(typeof v) ? BigInt(v) : null;
};
const xrpText = v => {
  const padded=v.toString().padStart(7,'0');
  const whole=padded.slice(0,-6).replace(/^0+(?=\d)/,'');
  const frac=padded.slice(-6).replace(/0+$/,'');
  return frac ? whole+'.'+frac : whole;
};
const hexText = (v,maxBytes) => {
  if (typeof v !== 'string' || v.length > 2*maxBytes || !/^(?:[a-f0-9]{2})+$/i.test(v)) return null;
  const bytes=Buffer.from(v,'hex'), text=bytes.toString('utf8');
  return Buffer.from(text,'utf8').equals(bytes) ? text : '0x'+v.toUpperCase();
};
const markerKey = v => {
  const atom = x => (typeof x === 'string' && x.length > 0 && x.length <= 512) || (Number.isSafeInteger(x) && x >= 0);
  if (typeof v==='string' && atom(v)) return canonical(v);
  if (!isRecord(v) || Object.keys(v).length===0 || Object.keys(v).length>8 ||
      Object.entries(v).some(([k,x])=>k.length>64 || !atom(x))) return null;
  return canonical(v);
};

export function readPolicySnapshot(bytes) {
  if (typeof bytes === 'string') bytes = Buffer.from(bytes,'utf8');
  if (!Buffer.isBuffer(bytes) || bytes.length===0 || bytes.length>MAX_BYTES) throw Error('Invalid snapshot size.');
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if (!allowed(body,['schema','declared_network','request','ledger','account','reserve','credential_pages']) ||
      body.schema!==SCHEMA || body.declared_network!=='XRPL Mainnet') throw Error('Invalid snapshot envelope.');
  const { request }=body;
  if (!allowed(request,['account','amount_xrp','profile','ledger_index']) || !address(request.account) ||
      typeof request.amount_xrp!=='number' || !Number.isSafeInteger(Math.round(request.amount_xrp*1e6)) ||
      request.amount_xrp<=0 || Math.round(request.amount_xrp*1e6)/1e6!==request.amount_xrp ||
      !DOMAIN_REGISTRY.some(p=>p.id===request.profile) ||
      (own(request,'ledger_index') && (!uint32(request.ledger_index)||request.ledger_index===0))) {
    throw Error('Invalid request. Use a classic address, exact positive XRP amount and one reference profile.');
  }

  const missing=new Set();
  const ledger=body.ledger, head=ledger?.ledger;
  const index=idx(ledger?.ledger_index), ledgerHash=hash(ledger?.ledger_hash);
  const headHashes=[head?.ledger_hash,head?.hash].filter(v=>v!==undefined).map(hash);
  const ledgerValid=ledger?.validated===true && index!==null && ledgerHash!==null && idx(head?.ledger_index)===index &&
    headHashes.length>0 && headHashes.every(v=>v===ledgerHash) && uint32(head?.close_time) &&
    (!own(request,'ledger_index') || request.ledger_index===index);
  if (!ledgerValid) missing.add('validated_ledger');
  // Fields are pinned internally within the supplied snapshot. This does
  // not authenticate validation flags or prove any connection to mainnet.
  const pinned = r => ledgerValid && r?.validated===true && hash(r.ledger_hash)===ledgerHash && idx(r.ledger_index)===index;
  const root=body.account?.account_data;
  const balance=drops(root?.Balance), domain=root?.Domain===undefined ? undefined : hexText(root.Domain,256);
  const accountOk=pinned(body.account) && root?.LedgerEntryType==='AccountRoot' && root.Account===request.account &&
    balance!==null && uint32(root.Sequence) && root.Sequence>0 && uint32(root.OwnerCount) && domain!==null;
  if (!accountOk) missing.add('account');

  const node=body.reserve?.node;
  const modern=node?.ReserveBaseDrops!==undefined || node?.ReserveIncrementDrops!==undefined;
  const legacy=node?.ReserveBase!==undefined || node?.ReserveIncrement!==undefined;
  const base=drops(modern&&!legacy?node.ReserveBaseDrops:legacy&&!modern?node.ReserveBase:null,legacy&&!modern);
  const increment=drops(modern&&!legacy?node.ReserveIncrementDrops:legacy&&!modern?node.ReserveIncrement:null,legacy&&!modern);
  const reserveOk=pinned(body.reserve) && node?.LedgerEntryType==='FeeSettings' && hash(body.reserve.index)===FEE_SETTINGS &&
    (node.index===undefined || hash(node.index)===FEE_SETTINGS) && base!==null && increment!==null;
  if (!reserveOk) missing.add('reserve');

  const credentials=[], seen=new Set(), markers=new Set();
  let nextMarker=null;
  const pages=body.credential_pages;
  if (!Array.isArray(pages)||pages.length<1||pages.length>3) missing.add('credential_pages');
  else for (let i=0;i<pages.length;i++) {
    const page=pages[i], result=page?.result;
    if (!allowed(page,['request_marker','result']) || !own(page,'request_marker') ||
        (i===0 ? page.request_marker!==null : markerKey(page.request_marker)!==nextMarker) ||
        !pinned(result) || result.account!==request.account ||
        !Array.isArray(result.account_objects)||result.account_objects.length>100) {
      missing.add('credential_pages');break;
    }
    for (const c of result.account_objects) {
      const type=hexText(c?.CredentialType,64);
      if (c?.LedgerEntryType!=='Credential'||!address(c.Subject)||!address(c.Issuer)||
          (c.Subject!==request.account&&c.Issuer!==request.account)||!type||!uint32(c.Flags)||
          (c.Expiration!==undefined&&!uint32(c.Expiration))||(c.Revoked!==undefined&&typeof c.Revoked!=='boolean')) {
        missing.add('credentials');continue;
      }
      const id=canonical([c.Subject,c.Issuer,c.CredentialType.toUpperCase()]);
      if (seen.has(id)) {missing.add('credential_duplicates');continue;}
      seen.add(id);
      if (c.Subject===request.account) credentials.push({subject:c.Subject,issuer:c.Issuer,credentialType:type,
        accepted:(c.Flags&0x10000)!==0,revoked:c.Revoked===true||(c.Expiration!==undefined&&c.Expiration<=head.close_time)});
    }
    const more=own(result,'marker');
    if (more) {
      nextMarker=markerKey(result.marker);
      if (nextMarker===null||markers.has(nextMarker)||i===pages.length-1) {missing.add('credential_pagination');break;}
      markers.add(nextMarker);
    } else if (i!==pages.length-1) {missing.add('credential_pagination');break;}
  }
  let reference=null;
  if (missing.size===0) {
    const balanceXrp=Number(xrpText(balance)), baseXrp=Number(xrpText(base)), incXrp=Number(xrpText(increment));
    const required=base+BigInt(root.OwnerCount)*increment, spendable=balance>required?balance-required:0n;
    const floatRequired=baseXrp+root.OwnerCount*incXrp, requested=BigInt(Math.round(request.amount_xrp*1e6));
    if ((balance>=required)!==(balanceXrp>=floatRequired) ||
        (requested<=spendable)!==(request.amount_xrp<=Math.max(0,balanceXrp-floatRequired))) missing.add('numeric_precision');
    else {
      const result=evaluatePolicy({
        account:{address:request.account,balanceXrp,sequence:root.Sequence,ownerCount:root.OwnerCount,...(domain?{domain}:{})},
        reserve:{baseXrp,incXrp},credentials,amountXrp:request.amount_xrp,
        domain:DOMAIN_REGISTRY.find(p=>p.id===request.profile),
      });
      // Reuse the existing rule results exactly. Detail text is not repeated:
      // it can imply a live validation or disclose caller-supplied domains.
      reference={ conditional_verdict:result.verdict, checks:result.checks.map(c=>({
        id:c.id,label:c.label,passed:c.passed,severity:c.severity,...(c.state?{state:c.state}:{})
      })) };
    }
  }
  const report={
    schema:'noshashi.offline-policy-evaluation.v1',mode:'OFFLINE_EVALUATION',
    input_sha256:sha(bytes),declared_network:body.declared_network,network_authenticated:false,
    evidence_authenticated:false,authorization:false,
    verdict:missing.size?'INSUFFICIENT DATA':'HOLD',
    reference_profile:request.profile,conditional_rules:reference,
    ledger_index:ledgerValid?index:null,ledger_hash:ledgerValid?ledgerHash:null,
    missing:[...missing].sort(),
    limitation:'Results evaluate supplied, unauthenticated snapshot fields against a reference profile. They do not verify source, freshness, credential issuer identity, KYC, legal compliance, payment authority or production readiness.',
  };
  return {...report,receipt:{algorithm:'SHA-256',digest:sha(canonical(report)),scope:'Content fingerprint only; not source authentication or a signature.'}};
}

export async function runCli(stdin,stdout,stderr) {
  try {
    const chunks=[];let length=0;
    for await (const chunk of stdin) {
      const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
      length+=bytes.length;if(length>MAX_BYTES)throw Error('Snapshot exceeds 256 KiB.');
      chunks.push(bytes);
    }
    stdout.write(JSON.stringify(readPolicySnapshot(Buffer.concat(chunks)))+'\n');
    return 0;
  } catch {
    // No raw evidence, untrusted field values, credentials or paths in errors.
    stderr.write('Invalid or oversized offline policy snapshot. No decision.\n');return 2;
  }
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  process.exitCode=await runCli(process.stdin,process.stdout,process.stderr);
}
