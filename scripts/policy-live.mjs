// Explicit local use only. Public RPC operators see the address and ledger,
// never the requested amount or profile. No hosted endpoint or payment authority.
import { pathToFileURL } from 'node:url';
import { rippleRpcWithSource } from '../api/_lib/authority.js';
import { readPolicySnapshot } from './policy-evaluation.mjs';

const feeIndex='4BC50C9B0D8515D3EAAE1E74B29A95804346C491EE1A95BF25E4AAB854A6A651';

export async function reviewPublicAccount(request, rpc=rippleRpcWithSource) {
  const snapshot={schema:'noshashi.offline-policy-snapshot.v1',declared_network:'XRPL Mainnet',request};
  const evaluate=()=>readPolicySnapshot(JSON.stringify(snapshot));
  const missing=evaluate(); // Reject malformed requests before any network traffic.
  try {
    const {result:ledger}=await rpc('ledger',{
      ledger_index:request.ledger_index ?? 'validated',transactions:false,expand:false
    },12000);
    snapshot.ledger=ledger;
    const {ledger_hash}=evaluate();
    if (!ledger_hash) return missing;
    const {account}=request;
    const read=(method,params)=>rpc(method,{...params,ledger_hash},12000);
    const [root,fee]=await Promise.all([
      read('account_info',{account,strict:true}),
      read('ledger_entry',{index:feeIndex,binary:false})
    ]);
    snapshot.account=root.result;
    snapshot.reserve=fee.result;
    snapshot.credential_pages=[];
    let marker=null, provider;
    const seen=new Set();
    for (let i=0;i<3;i++) {
      const {result,endpoint}=await read('account_objects',{
        account,type:'credential',limit:100,...(i?{marker}:{})
      });
      if (!endpoint || (i && provider!==endpoint)) return missing;
      provider=endpoint;
      snapshot.credential_pages.push({request_marker:marker,result});
      const report=evaluate();
      if (!Object.hasOwn(result,'marker')) return report;
      if (report.missing.some(reason=>reason!=='credential_pagination')) return missing;
      marker=result.marker;
      const key=JSON.stringify(marker);
      if (!marker || seen.has(key)) return missing;
      seen.add(key);
    }
  } catch { /* Do not echo remote errors or evidence. */ }
  return missing;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [account,amount,profile]=process.argv.slice(2);
    if (process.argv.length!==5 || !/^(0|[1-9]\d*)(\.\d{1,6})?$/.test(amount)) throw Error();
    const report=await reviewPublicAccount({account,amount_xrp:Number(amount),profile});
    console.log(JSON.stringify(report));
    if (report.verdict!=='HOLD') process.exitCode=1;
  } catch {
    console.error('Usage: node scripts/policy-live.mjs PUBLIC_ACCOUNT XRP_AMOUNT PROFILE');
    process.exitCode=2;
  }
}
