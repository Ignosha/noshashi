import { pathToFileURL } from "node:url";
import { rpc } from "./xrpl-obligations.mjs";
import { corroboratePinnedAccountRoot } from "./xrpl-account-root-evidence.mjs";
import { wallets } from "./xrpl-gatehub-wallets.mjs";
import { UPSTREAMS } from "./autopsy-gateway.mjs";

const providers=[UPSTREAMS[0],{name:"Tatum",url:"https://ripple-mainnet.gateway.tatum.io"}];
export async function walletBatch(hash, symbols, fetchFn=fetch, pause=0) {
  const rows=[], seen=new Set();
  for (const symbol of new Set(symbols)) {
    const account=typeof symbol==="string" && Object.hasOwn(wallets,symbol) ? wallets[symbol] : null;
    if (account && seen.has(account)) continue;
    const row={symbol,account,status:"UNKNOWN",balanceDrops:null};
    rows.push(row);
    if (!account || typeof hash!=="string" || !/^[A-F0-9]{64}$/.test(hash)) continue;
    if (seen.size && pause) await new Promise(resolve=>setTimeout(resolve,pause));
    seen.add(account);
    try {
      const [a,b]=await Promise.all(providers.map(provider=>rpc(provider,"account_info",
        {account,ledger_hash:hash},fetchFn)));
      const control=corroboratePinnedAccountRoot(a,b,{account,ledgerHash:hash});
      const amount=a.account_data?.Balance;
      if (control.status!=="CORROBORATED" || typeof amount!=="string" ||
          !/^(0|[1-9]\d{0,17})$/.test(amount) || amount!==b.account_data?.Balance) continue;
      Object.assign(row,{status:"CORROBORATED",balanceDrops:amount,ledgerIndex:control.ledgerIndex});
    } catch { /* Preserve UNKNOWN on transport and ledger errors. */ }
  }
  const valid=rows.filter(r=>r.status==="CORROBORATED");
  const consistent=new Set(valid.map(r=>r.ledgerIndex)).size===1;
  return {status:consistent && valid.length===rows.length?"CORROBORATED":"UNKNOWN",
    ledgerHash:hash,providers:providers.map(p=>p.name),authorizationGranted:false,
    uniqueAccounts:consistent?valid.map(r=>r.account).sort():[],rows};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const result=await walletBatch(process.argv[2],process.argv.slice(3),fetch,12000);
  console.log(JSON.stringify(result));
  if(result.status==="UNKNOWN") process.exitCode=1;
}
