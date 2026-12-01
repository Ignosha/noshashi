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
  return <section aria-labelledby="digest-heading"><h2 id="digest-heading" className="section-title">Weekly founder digest</h2>
    <p>Project updates from the past week, upcoming events and due reminders.</p>
    <button className="button" disabled={disabled} onClick={()=>void act("digest-enable",{enabled:!data?.enabled})}>{data?.enabled?"Pause weekly digest":"Enable weekly digest"}</button>
    <button className="button" disabled={disabled} onClick={()=>void act("digest-build")}>Generate now</button>
    {data?.text?<article className="card">{data.text.split("\n").map((line,i)=><p key={i}>{line}</p>)}<button className="button" onClick={()=>void act("speak",{text:data.text})}>Read aloud</button><button className="button" onClick={()=>void act("speak-stop")}>Stop</button></article>:<p>Waiting for the first digest.</p>}
    <div className="toolbar">{(["event","reminder"] as const).map(kind=><button className="button" key={kind} disabled={disabled} onClick={()=>void act("digest-connect",{kind})}>Connect {kind==="event"?"Apple Calendar":"Reminders"}</button>)}</div>
    <label>Follow-up <input value={title} maxLength={180} onChange={e=>setTitle(e.target.value)}/></label>
    <label>When <input type="datetime-local" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <button className="button" disabled={disabled||!title.trim()||!date} onClick={()=>void add("reminder")}>Add reminder</button>
    <button className="button" disabled={disabled||!title.trim()||!date} onClick={()=>void add("event")}>Add calendar event</button>
    {message && <p role="status">{message}</p>}
  </section>;
}
