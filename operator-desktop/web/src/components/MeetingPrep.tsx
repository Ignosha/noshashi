import { useEffect, useState } from "react";
import { isValidClassicAddress } from "ripple-address-codec";
import { useStore } from "../store";
import type { Meeting } from "../model";

function PrepCard({meeting}: {meeting: Meeting}) {
  const store = useStore();
  const guests = meeting.guests ?? [];
  const domains = [...new Set(guests.map(g => g.split("@")[1]))];
  const threads = (store.threads.value ?? []).filter(t => guests.includes(t.from.email));
  const [address, setAddress] = useState("");
  const [reading, setReading] = useState("");
  const [busy, setBusy] = useState(false);
  const lookup = async () => {
    if (!isValidClassicAddress(address) || busy) return;
    setBusy(true);
    try {
      const {ask} = await import("@/site/noshx-web");
      const answer = await ask("Show recent ledger activity for " + address);
      setReading(answer.source === "ledger" ? answer.text : "NOSHX returned no ledger reading for this address.");
    } catch { setReading("NOSHX could not complete the ledger read."); }
    finally { setBusy(false); }
  };
  return <article className="card prep-card"><div className="card-head"><h2>{meeting.title}</h2></div>
    <p className="fine">{meeting.start.toLocaleTimeString([], {hour:"numeric", minute:"2-digit"})} · {domains.length ? "Guest domains: "+domains.join(", ") : "Guest company unavailable"}</p>
    <h3 className="mini-label">Recent Gmail history</h3>
    {store.threads.error ? <p>{store.threads.error}</p> : !store.threads.value ? <p>Waiting for Gmail.</p> :
      threads.length ? <ul>{threads.slice(0,4).map(t=><li key={t.id}>{t.date?.toLocaleDateString()} · {t.subject}<p>{t.snippet}</p></li>)}</ul> : <p>No matching guest in recent outreach conversations.</p>}
    <h3 className="mini-label">XRP Ledger activity</h3>
    <div className="inline-form"><label className="visually-hidden" htmlFor={`prep-${meeting.id}`}>Company’s published XRPL account</label>
      <input id={`prep-${meeting.id}`} placeholder="Their published r… address" value={address} disabled={busy} onChange={e=>{setAddress(e.target.value.trim());setReading("");}} spellCheck={false}/>
      <button className="button" disabled={busy || !isValidClassicAddress(address)} onClick={()=>void lookup()}>{busy?"Reading…":"Read with NOSHX"}</button></div>
    {reading && <p className="prep-reading">{reading}</p>}
  </article>;
}

export function MeetingPrep() {
  const s = useStore();
  const [now,setNow] = useState(Date.now);
  useEffect(()=>{
    const refresh=()=>setNow(Date.now());
    const timer=setInterval(refresh,10000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[]);
  const due=(s.meetings.value??[]).filter(m=>!m.allDay && (m.attendees>1 || m.guests?.length) && m.start.getTime()>=now && m.start.getTime()-now<=15*60000);
  if (!s.google?.connected || !s.meetings.value || !due.length) return null;
  return <section aria-labelledby="prep-heading" className="op-section prep">
    <div className="section-head"><h2 id="prep-heading" className="section-title">Meeting prep</h2><span className="pill pill-hold">Starting soon</span></div>
    <div className="prep-grid">{due.map(m=><PrepCard key={m.id} meeting={m}/>)}</div>
  </section>;
}
