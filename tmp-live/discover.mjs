import handler from "../api/tools.js";
import { rippleRpcWithSource } from "../api/_lib/authority.js";
import { partiesOf } from "../api/_lib/domain-proof.js";
const REG="https://xiurbiwuwcfowqnpmwki.supabase.co/functions/v1/noshashi-ledger-registry";
const j=async(p)=>{const r=await fetch(REG+p);if(!r.ok)console.log(p,r.status,await r.text());return r.json().catch(()=>({}))};
const {domains=[]}=await j("/domains");
console.log("domains",domains.length);
const byDomain={},samples=[];
const accounts=new Set();
const creds=[];
for(const d of domains){accounts.add(d.owner);for(const a of d.accepted_credentials){const c=await j(`/credentials?issuer=${a.issuer}`);for(const x of c.credentials??[]) if(x.credential_type_hex===a.typeHex){accounts.add(x.subject);creds.push(x)}}}
console.log("accounts",accounts.size);
for(const account of accounts){let marker,n=0;
 for(let p=0;p<8;p++){let r;try{r=(await rippleRpcWithSource("account_tx",{account,ledger_index_min:102000000,ledger_index_max:-1,limit:200,...(marker?{marker}:{})},15000)).result}catch(e){console.log("err",account,e.message);break}
  for(const t of r.transactions??[]){const tx=t.tx_json??t.tx;const D=tx?.DomainID;if(!D||!["OfferCreate","Payment"].includes(tx.TransactionType)||tx.Account!==account)continue;
   const s=byDomain[D]??={OfferCreate:0,Payment:0,filled:0,failed:0,accts:new Set(),first:9e9,last:0};s[tx.TransactionType]++;s.accts.add(account);
   const L=Number(t.ledger_index??tx.ledger_index);s.first=Math.min(s.first,L);s.last=Math.max(s.last,L);
   if(t.meta.TransactionResult!=="tesSUCCESS"){s.failed++;samples.push({k:"FAILED",r:t.meta.TransactionResult,h:t.hash??tx.hash,D,L})}
   else{const ps=partiesOf(tx,t.meta);if(ps.length>1){s.filled++;samples.push({k:"FILLED",T:tx.TransactionType,h:t.hash??tx.hash,D,L,n:ps.length})}}}
  marker=r.marker;if(!marker)break}}
for(const [d,s] of Object.entries(byDomain))console.log(d,JSON.stringify({...s,accts:[...s.accts]}));
const pick=[],seen={};for(const s of samples){const k=s.k+(s.r??s.T)+s.D;seen[k]=(seen[k]??0)+1;if(seen[k]<=2)pick.push(s)}
pick.forEach(s=>console.log(JSON.stringify(s)));
const ask=(query)=>new Promise(done=>{const h={};const res={setHeader(){},status(c){this.c=c;return this},json(b){done({c:this.c,b})}};handler({method:"GET",url:"/",headers:{"x-forwarded-for":String(Math.random())},query:{tool:"v1/domain-proof",...query}},res)});
const show=(l,x)=>console.log(l,x.c,JSON.stringify(x.b));
for(const s of pick.slice(0,14)){const t=Date.now();const a=await ask({tx:s.h});show(s.k+" "+(Date.now()-t)+"ms",a)}
if(pick[0]){const a=await ask({tx:pick[0].h}),b=await ask({tx:pick[0].h});console.log("repeat digest equal",a.b.receipt?.digest===b.b.receipt?.digest)}
const exp=creds.filter(c=>c.expiration);console.log("expiring creds",JSON.stringify(exp.slice(0,12)));
for(const c of creds.slice(0,3)){const D=domains.find(d=>d.accepted_credentials.some(a=>a.issuer===c.issuer&&a.typeHex===c.credential_type_hex));const L=c.previous_txn_ledger;
 for(const l of [L-1,L,L+1])show("CRED@"+(l-L),await ask({domain:D.domain_id,account:c.subject,ledger:String(l)}))}
show("OLD",await ask({domain:domains[0].domain_id,account:domains[0].owner,ledger:"90000000"}));
show("FUTURE",await ask({domain:domains[0].domain_id,account:domains[0].owner,ledger:"990000000"}));
show("NODOMAIN",await ask({tx:"B76F020222859F1CB43771F998D8B6477D8477EBB96E47BE93EF32A57600A491"}));
