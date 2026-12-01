import {useState,useEffect} from "react";
import {isValidClassicAddress} from "ripple-address-codec";
import {call,errorText,nativeAvailable} from "../bridge";
type Info={enabled:boolean; accounts:string[]; states:Record<string,string>};
export function Watchlist(){
  const [info,setInfo]=useState<Info|null>(null),[address,setAddress]=useState(""),[error,setError]=useState("");
  useEffect(()=>{if(!nativeAvailable())return;let active=true;
    const read=()=>{void call<Info>("watch-status").then(s=>{if(active)setInfo(s);}).catch(e=>{if(active)setError(errorText(e));});};
    read();const timer=setInterval(read,10000);return()=>{active=false;clearInterval(timer);};
  },[]);
  async function change(action:"watch-enable"|"watch-account",payload:Record<string,unknown>){
    try{setInfo(await call<Info>(action,payload,120000));setAddress("");setError("");}catch(e){setError(errorText(e));}
  }
  const on=info?.enabled===true;
  return <section aria-labelledby="watch-heading" className="op-section">
    <div className="section-head"><h2 className="section-title" id="watch-heading">Watchlist &amp; notifications</h2>
      <div className="toolbar"><button className={`button ${on?"":"primary"}`} disabled={!info} onClick={()=>void change("watch-enable",{enabled:!on})}>{on?"Pause notifications":"Enable notifications"}</button></div></div>
    <p className="section-note">Mac alerts for prospect replies, failing CI on main, subscription changes and watched XRP Ledger accounts, while the Operator is running.</p>
    {error && <p className="fine state-error" role="alert">{error}</p>}
    <div className="two-column">
      <article className="card"><div className="card-head"><h2>Sources</h2><span className={`pill ${on?"pill-go":""}`}>{on?"On":"Off"}</span></div>
        {Object.keys(info?.states??{}).length ? <ul className="kv-list">{Object.entries(info!.states).map(([key,v])=><li key={key}><span>{key}</span><span className="fine">{v}</span></li>)}</ul> : <p className="empty">{info?"No sources checked yet.":"Open the Operator on your Mac to watch sources."}</p>}
      </article>
      <article className="card"><div className="card-head"><h2>XRP Ledger accounts</h2><span className="pill">{info?.accounts.length??0} of 20</span></div>
        <div className="inline-form"><label className="visually-hidden" htmlFor="watch-address">XRPL account</label>
          <input id="watch-address" placeholder="r… classic address" value={address} onChange={e=>setAddress(e.target.value.trim())} spellCheck={false} autoComplete="off"/>
          <button className="button" disabled={!info||!isValidClassicAddress(address)} onClick={()=>void change("watch-account",{address})}>Watch</button></div>
        {info?.accounts.length?<ul className="kv-list">{info.accounts.map(a=><li key={a}><code className="mono">{a}</code><button className="text-button" onClick={()=>void change("watch-account",{address:a,remove:true})}>Remove</button></li>)}</ul>:<p className="empty">No accounts watched yet.</p>}
      </article>
    </div>
  </section>;
}
