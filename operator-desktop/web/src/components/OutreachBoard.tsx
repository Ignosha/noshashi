import { useEffect, useState } from "react";
import { call, errorText, nativeAvailable } from "../bridge";
import { checkContacts } from "../../../../.claude/skills/institutional-outreach/contacts.mjs";
// @ts-expect-error The existing Ledger Desk email renderer is plain JavaScript.
import { outreachEmail } from "../../../../api/_lib/email.js";
type History = {first?: string; followup?: string; sent?: number};
type Snapshot = {csv?: string; history?: Record<string,History>};
const roleInbox = /^(info|contact|hello|team|sales|commercial|business|partners?(hip)?s?|institutional|compliance|investors?|ir|desk|office|enquiries|inquiries)@/i;
const europe = new Set("AT BE BG HR CY CZ DE DK EE ES FI FR GR HU IE IT LT LU LV MT NL PL PT RO SE SI SK UK GB".split(" "));
function eligible(row: Record<string,string>) {
  return row.status==="verified" && row.priority!=="0" && !!row.email && !!row.contact_page && !!row.checked_on && (!europe.has(row.country.toUpperCase()) || roleInbox.test(row.email));
}
export function OutreachBoard() {
  const [snapshot,setSnapshot]=useState<Snapshot>({});
  const [error,setError]=useState("");
  const [selected,setSelected]=useState("");
  const [letter,setLetter]=useState("");
  const [postal,setPostal]=useState("");
  const [optOut,setOptOut]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const refresh=async(choose=false)=>{
    setError("");
    try { setSnapshot(await call<Snapshot>(choose?"outreach-choose":"outreach-read",{},choose?600000:35000)); }
    catch(e){setSnapshot({});setError(errorText(e));}
  };
  useEffect(()=>{if(nativeAvailable()) void refresh();},[]);
  const list=snapshot.csv?checkContacts(snapshot.csv):null;
  const row=list?.rows.find(r=>r.institution===selected);
  const history=row?snapshot.history?.[row.email.toLowerCase()]:undefined;
  const kind=history?.sent?"followup":"first";
  const due=!history?.first || (!!history.sent && Date.now()/1000-history.sent>=604800 && !history.followup);
  const record=async(sent=false)=>{
    if (!row) return;
    try {
      const fresh=await call<Snapshot>("outreach-read");
      if(fresh.csv!==snapshot.csv){setSnapshot(fresh);setConfirmed(false);throw new Error("The CSV changed. Review the current row.");}
      const payload:Record<string,unknown>={email:row.email.toLowerCase(),kind:sent?"sent":kind};
      if(!sent){
        if(!eligible(row)||!confirmed||!due||list?.errors.length||!letter.trim()||!postal.trim()||!/^https:\/\/[^\s]+$/.test(optOut)) return;
        const message=outreachEmail({subject:"NOSHASHI · "+row.institution,paragraphs:letter.trim().split(/\n\s*\n/),signoff:"Joshua Edmond",postalAddress:postal.trim(),optOut:"Unsubscribe: "+optOut,mark:false});
        if(message.text.trim().split(/\s+/).length>=150) throw new Error("Shorten the draft to under 150 words including the footer.");
        Object.assign(payload,{text:message.text,html:message.html});
      }
      setSnapshot(await call<Snapshot>("outreach-record",payload));setLetter("");setConfirmed(false);setError("");
    } catch(e){setError(e instanceof Error?e.message:errorText(e));}
  };
  return <section aria-labelledby="outreach-board"><div className="section-head"><h2 id="outreach-board" className="section-title">Outreach board</h2>
    <button className="button" disabled={!nativeAvailable()} onClick={()=>void refresh(true)}>Choose contacts.csv</button></div>
    {error && <p role="alert">{error}</p>}{!list?<p>Waiting for the private outreach CSV.</p>:<>
    {list.errors.concat(list.warnings).map((line,i)=><p key={i}>{line}</p>)}
    <table><thead><tr><th>Institution</th><th>Priority</th><th>Status</th></tr></thead><tbody>{list.rows.map((r,i)=><tr key={i}><td><button className="text-button" onClick={()=>{setSelected(r.institution);setLetter("");setConfirmed(false);setOptOut("");}}>{r.institution}</button></td><td>{r.priority}</td><td>{r.status}</td></tr>)}</tbody></table>
    {row && <article className="card"><h3>{row.institution}</h3><p>{row.email} · {row.channel}</p><p>{row.contact_page} · {row.checked_on}</p>
    {history?.first && <details><summary>First draft</summary><p>{history.first}</p></details>}{history?.followup && <details><summary>Follow-up draft</summary><p>{history.followup}</p></details>}
    {history?.first && !history.sent && <button className="button" onClick={()=>void record(true)}>Confirm I sent the first email</button>}
    {eligible(row) && due && !list.errors.length && <><label>{kind==="first"?"First draft":"One-week follow-up"}<textarea value={letter} onChange={e=>setLetter(e.target.value)}/></label>
    <label>Business postal address<input value={postal} onChange={e=>setPostal(e.target.value)}/></label>
    <label>Recipient’s one-click unsubscribe URL<input value={optOut} onChange={e=>setOptOut(e.target.value)}/></label>
    <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I checked the published address, contact history, opt-out link and cited measurements.</label>
    <button className="button" disabled={!confirmed} onClick={()=>void record()}>Save local draft</button></>}
    </article>}</>}</section>;
}
