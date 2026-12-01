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
  return <section aria-labelledby="watch-heading"><h2 className="section-title" id="watch-heading">Watchlist &amp; notifications</h2>
    <p>Receive Mac alerts for prospect replies, main CI failures, subscription changes and watched XRPL activity while Operator is running.</p>
    <button className="button" disabled={!info} onClick={()=>void change("watch-enable",{enabled:!info?.enabled})}>{info?.enabled?"Pause notifications":"Enable notifications"}</button>
    {error && <p role="alert">{error}</p>}
    <ul>{Object.entries(info?.states??{}).map(([key,v])=><li key={key}>{key} · {v}</li>)}</ul>
    <label>XRPL account <input value={address} onChange={e=>setAddress(e.target.value.trim())}/></label>
    <button className="button" disabled={!info||!isValidClassicAddress(address)} onClick={()=>void change("watch-account",{address})}>Watch account</button>
    {info?.accounts.length?<ul>{info.accounts.map(a=><li key={a}><code>{a}</code> <button className="button" onClick={()=>void change("watch-account",{address:a,remove:true})}>Remove</button></li>)}</ul>:<p>No accounts loaded.</p>}
  </section>;
}
