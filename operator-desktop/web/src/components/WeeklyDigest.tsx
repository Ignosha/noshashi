import {useEffect,useState} from "react";
import {call,errorText,nativeAvailable,type PlusAction} from "../bridge";
type Digest={enabled:boolean; text:string; at:string; building:boolean};
export function WeeklyDigest(){
  const [data,setData]=useState<Digest|null>(null),[title,setTitle]=useState(""),[date,setDate]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{if(!nativeAvailable())return; const poll=()=>{void call<Digest>("digest-status").then(setData).catch(e=>setMessage(errorText(e)));};poll();const timer=setInterval(poll,15000);return()=>clearInterval(timer);},[]);
  const act=async(action:PlusAction, payload:Record<string,unknown>={})=>{
    setBusy(true);setMessage("");
    try {
      const result=await call<Digest & {added?:boolean}>(action,payload,180000);
      if("enabled" in result)setData(result);
      if(result.added){setMessage("Added on your Mac.");setTitle("");}
    } catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const disabled=!data||busy||data.building;
  const add=(kind:string)=>act("digest-add",{kind,title:title.trim(),at:new Date(date).toISOString().replace(/\.\d{3}Z$/,"Z")});
  return <section aria-labelledby="digest-heading" className="op-section">
    <div className="section-head"><h2 id="digest-heading" className="section-title">Weekly founder digest</h2>
      <div className="toolbar">
        <button className="button" disabled={disabled} onClick={()=>void act("digest-build")}>{data?.building?"Generating…":"Generate now"}</button>
        <button className={`button ${data?.enabled?"":"primary"}`} disabled={disabled} onClick={()=>void act("digest-enable",{enabled:!data?.enabled})}>{data?.enabled?"Pause weekly":"Every Monday"}</button>
      </div></div>
    <p className="section-note">The past week's project updates, upcoming events and due reminders, written and read aloud.</p>
    <div className="two-column">
      <article className="card digest-card"><div className="card-head"><h2>This week</h2>{data?.at && <span className="fine">{new Date(data.at).toLocaleDateString(undefined,{month:"short",day:"numeric"})}</span>}</div>
        {data?.text?<><div className="digest-text">{data.text.split("\n").map((line,i)=><p key={i}>{line}</p>)}</div>
          <div className="toolbar"><button className="button small" onClick={()=>void act("speak",{text:data.text})}>Read aloud</button><button className="button small" onClick={()=>void act("speak-stop")}>Stop</button></div></>
          :<p className="empty">{data?"No digest yet. Generate one now.":"Open the Operator on your Mac to build the digest."}</p>}
      </article>
      <article className="card"><div className="card-head"><h2>Follow-up</h2></div>
        <div className="toolbar">{(["event","reminder"] as const).map(kind=><button className="button small" key={kind} disabled={disabled} onClick={()=>void act("digest-connect",{kind})}>Connect {kind==="event"?"Calendar":"Reminders"}</button>)}</div>
        <div className="form-stack">
          <div><label htmlFor="digest-title">What</label><input id="digest-title" value={title} maxLength={180} onChange={e=>setTitle(e.target.value)} placeholder="Follow up with…"/></div>
          <div><label htmlFor="digest-when">When</label><input id="digest-when" type="datetime-local" value={date} onChange={e=>setDate(e.target.value)}/></div>
          <div className="toolbar">
            <button className="button" disabled={disabled||!title.trim()||!date} onClick={()=>void add("reminder")}>Add reminder</button>
            <button className="button" disabled={disabled||!title.trim()||!date} onClick={()=>void add("event")}>Add to Calendar</button>
          </div>
        </div>
        {message && <p className="fine form-note" role="status">{message}</p>}
      </article>
    </div>
  </section>;
}
