import { gzipSync } from "node:zlib";
const real=globalThis.fetch; let rec=null;
globalThis.fetch=async(u,o)=>{const r=await real(u,o);if(rec&&o?.body){const t=await r.clone().text();try{const b=JSON.parse(o.body);const k=JSON.stringify([b.method,b.params[0]]);const v=JSON.parse(t).result;delete v?.warnings;rec[k]=v}catch{}}return r};
const {default:handler}=await import("../api/tools.js");
const {rippleRpcWithSource}=await import("../api/_lib/authority.js");
const {partiesOf}=await import("../api/_lib/domain-proof.js");
const REG="https://xiurbiwuwcfowqnpmwki.supabase.co/functions/v1/noshashi-ledger-registry";
const j=async(p)=>(await real(REG+p)).json();
const ask=(query)=>new Promise(done=>{const res={setHeader(){},status(c){this.c=c;return this},json(b){done({c:this.c,b})}};handler({method:"GET",url:"/",headers:{"x-forwarded-for":String(Math.random())},query:{tool:"v1/domain-proof",...query}},res)});
const {domains}=await j("/domains");const accounts=new Set();
for(const d of domains){accounts.add(d.owner);for(const a of d.accepted_credentials){const c=await j(`/credentials?issuer=${a.issuer}`);for(const x of c.credentials??[])if(x.credential_type_hex===a.typeHex)accounts.add(x.subject)}}
["rpprg47cqNU2rdmUDd8vjJfh9aWW4mYmhg"].forEach(a=>accounts.add(a));
const cur=(a)=>typeof a==="string"?"XRP":a?.currency?.length===40?Buffer.from(a.currency,"hex").toString().replace(/\0/g,""):(a?.currency??"MPT");
const S=[],pairs={};
for(const account of accounts){let marker;for(let p=0;p<6;p++){let r;try{r=(await rippleRpcWithSource("account_tx",{account,ledger_index_min:102000000,ledger_index_max:-1,limit:200,...(marker?{marker}:{})},15000)).result}catch(e){break}
 for(const t of r.transactions??[]){const tx=t.tx_json??t.tx;if(!tx?.DomainID||tx.Account!==account||!["OfferCreate","Payment"].includes(tx.TransactionType))continue;
  const D=tx.DomainID.slice(0,8);const pr=tx.TransactionType==="OfferCreate"?[cur(tx.TakerGets),cur(tx.TakerPays)].sort().join("/"):[cur(tx.SendMax??tx.Amount??tx.DeliverMax),cur(tx.Amount??tx.DeliverMax)].sort().join("/")+" pay";(pairs[D]??={})[pr]=((pairs[D]??={})[pr]??0)+1;
  S.push({h:t.hash??tx.hash,D,res:t.meta.TransactionResult,n:partiesOf(tx,t.meta).length})}
 marker=r.marker;if(!marker)break}}
console.log("PAIRS",JSON.stringify(pairs));
const refused=S.filter(s=>s.res==="tecNO_PERMISSION"),filled=S.filter(s=>s.res==="tesSUCCESS"&&s.n>1);
const by={};const pick=filled.filter(s=>{by[s.D]=(by[s.D]??0)+1;return by[s.D]<=40});
const tally={};const odd=[];let ms=[];
for(const [set,want,list] of [["refused","NOT_IN_DOMAIN",refused],["filled","IN_DOMAIN",pick]])for(const s of list){let a;const t0=Date.now();for(let k=0;k<3;k++){a=await ask({tx:s.h});if(a.c===200)break;await new Promise(r=>setTimeout(r,3000))}ms.push(Date.now()-t0);const v=a.c===200?a.b.verdict:"HTTP"+a.c;const key=set+":"+v;tally[key]=(tally[key]??0)+1;if(v!==want)odd.push({set,...s,v,accts:a.b.accounts?.map(x=>[x.account,x.verdict,x.basis])})}
ms.sort((a,b)=>a-b);console.log("TALLY",JSON.stringify(tally),"median ms",ms[ms.length>>1],"max",ms.at(-1));console.log("ODD",JSON.stringify(odd));
const cases={filled:{tx:"C5254E2682753C69961B6B71C89BBB6CF14ACE7354B8AAB11C1E6B939EFC7C07"},refused:{tx:"E1EDF1E1598CB9D45CB71A102816C900EBB9844E583A73B3AE695F8D3C32A794"},payment:{tx:"594EFCE5C01B72F5335BA3CCC2047471694839135E7C1181D18A7104EA54EB08"},
 changed:{domain:"D84A09AB93D58BF8CEED001F5D04920CE2F2473EB8D3B0B5BCC7F6FC47D45E2D",account:"raEYfu59ZhAF1BmMKyYPz2JNzkt3CwQARi",ledger:"108380992"},
 after:{domain:"D84A09AB93D58BF8CEED001F5D04920CE2F2473EB8D3B0B5BCC7F6FC47D45E2D",account:"raEYfu59ZhAF1BmMKyYPz2JNzkt3CwQARi",ledger:"108380993"},
 too_early:{domain:"DBABFD44A80DB623522628550B270FA5E2A845341E137530728E2E3699181A4E",account:"rpKh5yG6saV3DUtVqGSJJFauxx1pD1EeZK",ledger:"108144620"},
 not_domain:{tx:"B76F020222859F1CB43771F998D8B6477D8477EBB96E47BE93EF32A57600A491"}};
rec={};const out={};for(const [k,q] of Object.entries(cases)){const a=await ask(q);out[k]={query:q,status:a.c,body:a.b}}
const z=gzipSync(JSON.stringify({captured_at:new Date().toISOString(),rpc:rec,cases:out})).toString("base64");for(let i=0;i<z.length;i+=3000)console.log("Z:"+z.slice(i,i+3000));
rec=null;
