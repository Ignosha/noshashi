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
  // The sender's name lives on this Mac, never in the repository.
  const [signoff,setSignoff]=useState(()=>{try{return localStorage.getItem("outreachSignoff")??"";}catch{return "";}});
  const saveSignoff=(v:string)=>{setSignoff(v);try{localStorage.setItem("outreachSignoff",v);}catch{/* private mode */}};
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
        if(!eligible(row)||!confirmed||!due||list?.errors.length||!letter.trim()||!signoff.trim()||!postal.trim()||!/^https:\/\/[^\s]+$/.test(optOut)) return;
        const message=outreachEmail({subject:"NOSHASHI · "+row.institution,paragraphs:letter.trim().split(/\n\s*\n/),signoff:signoff.trim(),postalAddress:postal.trim(),optOut:"Unsubscribe: "+optOut,mark:false});
        if(message.text.trim().split(/\s+/).length>=150) throw new Error("Shorten the draft to under 150 words including the footer.");
        Object.assign(payload,{text:message.text,html:message.html});
      }
      setSnapshot(await call<Snapshot>("outreach-record",payload));setLetter("");setConfirmed(false);setError("");
    } catch(e){setError(e instanceof Error?e.message:errorText(e));}
  };
  return <section aria-labelledby="outreach-board" className="op-section"><div className="section-head"><h2 id="outreach-board" className="section-title">Outreach board</h2>
    <div className="toolbar"><button className="button" disabled={!nativeAvailable()} onClick={()=>void refresh(true)}>{list?"Change contacts.csv":"Choose contacts.csv"}</button></div></div>
    <p className="section-note">Institutions from your private contacts.csv. Only verified, published addresses can be drafted; you send every email yourself, with one follow-up after a week.</p>
    {error && <p className="fine state-error" role="alert">{error}</p>}
    {!list?<article className="card"><p className="empty">{nativeAvailable()?"Choose your private outreach CSV to see the board.":"Open the Operator on your Mac to choose the outreach CSV."}</p></article>:<>
    {list.errors.concat(list.warnings).length>0 && <div className="notice">{list.errors.concat(list.warnings).map((line,i)=><span key={i}>{line}</span>)}</div>}
    <div className="outreach-grid">
      <article className="card outreach-list"><div className="card-head"><h2>Institutions</h2><span className="pill">{list.rows.length}</span></div>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Institutions"><table><thead><tr><th>Institution</th><th>Priority</th><th>Status</th></tr></thead><tbody>{list.rows.map((r,i)=><tr key={i} className={r.institution===selected?"is-selected":""}><td><button className="text-button" onClick={()=>{setSelected(r.institution);setLetter("");setConfirmed(false);setOptOut("");}}>{r.institution}</button></td><td>{r.priority}</td><td><span className={`pill ${r.status==="verified"?"pill-go":r.status==="skip"?"":"pill-hold"}`}>{r.status}</span></td></tr>)}</tbody></table></div>
      </article>
      <article className="card outreach-detail">{!row?<p className="empty">Choose an institution to see its contact and draft.</p>:<>
        <div className="card-head"><h2>{row.institution}</h2><span className="pill">{row.channel}</span></div>
        <p className="fine">{row.email || "No published address"} · checked {row.checked_on || "never"}</p>
        {row.contact_page && <p className="fine mono outreach-source">{row.contact_page}</p>}
        {history?.first && <details className="setup"><summary>First draft</summary><p className="draft-text">{history.first}</p></details>}
        {history?.followup && <details className="setup"><summary>Follow-up draft</summary><p className="draft-text">{history.followup}</p></details>}
        {history?.first && !history.sent && <button className="button" onClick={()=>void record(true)}>Confirm I sent the first email</button>}
        {eligible(row) && due && !list.errors.length ? <div className="form-stack">
          <div><label htmlFor="outreach-letter">{kind==="first"?"First email":"One-week follow-up"}</label><textarea id="outreach-letter" rows={7} value={letter} onChange={e=>setLetter(e.target.value)} placeholder="Under 150 words, one measurement they can check, one ask."/></div>
          <div className="two-up">
            <div><label htmlFor="outreach-signoff">Sign-off name</label><input id="outreach-signoff" value={signoff} onChange={e=>saveSignoff(e.target.value)} autoComplete="name"/></div>
            <div><label htmlFor="outreach-postal">Business postal address</label><input id="outreach-postal" value={postal} onChange={e=>setPostal(e.target.value)}/></div>
          </div>
          <div><label htmlFor="outreach-optout">One-click unsubscribe URL</label><input id="outreach-optout" value={optOut} onChange={e=>setOptOut(e.target.value)} placeholder="https://…"/></div>
          <label className="check-row"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I checked the published address, contact history, opt-out link and cited measurements.</span></label>
          <button className="button primary" disabled={!confirmed||!signoff.trim()} onClick={()=>void record()}>Save local draft</button>
        </div> : <p className="empty">{!eligible(row)?"Not draftable: only verified, published addresses (role inboxes in the UK and EU).":!due?"No draft due: the follow-up opens a week after the first email is sent.":"Fix the CSV problems above first."}</p>}
      </>}</article>
    </div></>}</section>;
}
