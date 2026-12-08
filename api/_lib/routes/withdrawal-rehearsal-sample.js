import { compareRehearsal } from '../withdrawal-rehearsal.js';

const payment = {chain:'near',network:'synthetic-testnet',asset:'native:near',amountAtomic:'1000000000000000000000000',destination:'demo-recipient.testnet',destinationTag:null};
function run(stage,signingScheme) {
  const runId='sample-'+stage,orderId='order-'+stage,txId='synthetic-tx-'+stage;
  return {
    runId,orderId,
    approval:{...payment,runId,orderId,status:'approved'},
    custody:{...payment,runId,orderId,status:'broadcast',txId},
    receipt:{...payment,txId,finality:'final',execution:'success',blockRef:'synthetic-block-'+stage,signingScheme},
    postingsComplete:true,
    postings:[{runId,orderId,chain:payment.chain,network:payment.network,asset:payment.asset,amountAtomic:payment.amountAtomic,txId,entryId:'journal-'+stage,status:'posted'}],
  };
}
function sample(change=()=>{}) {
  const data={before:run('before','ed25519'),after:run('after','ml-dsa-65'),expectedAfterSigningScheme:'ml-dsa-65'};
  change(data);
  return data;
}
const catalog=Object.freeze({
  'clean':{title:'Clean signing change',data:sample()},
  'short-delivery':{title:'Amount differs after the change',data:sample(({after})=>{after.receipt.amountAtomic='999999999999999999999999';})},
  'missing-journal':{title:'Accounting evidence is missing',data:sample(({after})=>{delete after.postings;after.postingsComplete=false;})},
  'duplicate-journal':{title:'Two distinct postings match one order',data:sample(({after})=>{after.postings.push({...after.postings[0],entryId:'journal-after-2'});})},
});
const owners={
  approval:['Approvals','Check the authorized order and re-run the rehearsal.'],
  custody:['Custody','Check the recorded withdrawal and signer configuration against the approval.'],
  chain:['Chain integration','Check the finalized transfer, amount, asset and destination against the approved intent.'],
  accounting:['Finance operations','Reconcile the journal to the order and transaction; obtain a complete posting export.'],
  distinct_runs:['Migration lead','Record distinct before-and-after runs, with distinct transaction references.'],
  comparable_scope:['Migration lead','Rehearse the same expected payment attributes in both runs.'],
  signing_change:['Custody security','Obtain evidence of the actual signing scheme used in each run.'],
};
const gates={PASS:'GO',MISMATCH:'NO-GO',UNKNOWN:'HOLD'};

function responseFor(id) {
  const {title,data} = catalog[id];
  const report=compareRehearsal(data);
  const blockers = [...report.before.checks.map(c=>({...c,stage:'before'})),...report.after.checks.map(c=>({...c,stage:'after'})),...report.comparison.map(c=>({...c,stage:'comparison'}))]
    .filter(c=>c.status!=='PASS')
    .sort((a,b)=>Number(b.status==='MISMATCH')-Number(a.status==='MISMATCH'));
  const top=blockers[0];
  const next = top ? { owner:owners[top.id][0],action:owners[top.id][1],reason:top.reason,stage:top.stage,check:top.id } :
    {owner:'Migration lead',action:'Save the evidence and repeat the rehearsal with independently sourced staging records before seeking approval.'};
  return {caseId:id,title,environment:'synthetic_fixture',gate:gates[report.verdict],next,report,fixture:data};
}
const responses = Object.freeze(Object.fromEntries(Object.keys(catalog).map(id=>[id,responseFor(id)])));

export default function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method!=='GET') {
    res.setHeader('Allow','GET');
    return res.status(405).json({error:'method_not_allowed'});
  }
  if (typeof req.url!=='string' || req.url.length>220) return res.status(400).json({error:'invalid_request'});
  if (req.headers?.['transfer-encoding'] || (req.headers?.['content-length'] !== undefined && req.headers['content-length'] !== '0') || (req.body!==undefined && req.body!==null && req.body!=='')) {
    return res.status(400).json({error:'request_body_not_supported'});
  }
  let query;
  try { query=new URL(req.url,'http://localhost').searchParams; }
  catch { return res.status(400).json({error:'invalid_request'}); }
  for (const key of query.keys()) if (key!=='case' && key!=='tool') return res.status(400).json({error:'unsupported_parameter'});
  // Rewrites can attach the one internal 'tool' argument, never caller input for a comparison.
  if (query.getAll('case').length!==1 || query.getAll('tool').length>1 || (query.has('tool') && query.get('tool')!=='v1/rehearsals/sample')) {
    return res.status(400).json({error:'invalid_case_parameter'});
  }
  const id=query.get('case');
  if (!Object.hasOwn(responses,id)) return res.status(404).json({error:'sample_not_found'});
  return res.status(200).json(responses[id]);
}

