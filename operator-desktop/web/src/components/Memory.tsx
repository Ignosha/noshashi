import {useState,useEffect} from "react";
import {call,errorText} from "../bridge";
import {skillProblem} from "../skills";
import {useStore} from "../store";
export function Memory(){
  const s=useStore();
  const [text,setText]=useState(""),[note,setNote]=useState(""),[shortcut,setShortcut]=useState(false),[loaded,setLoaded]=useState(false);
  const [name,setName]=useState(""),[prompt,setPrompt]=useState("");
  useEffect(()=>{if(s.native)void call<{text:string;hotkey:boolean}>("memory-get").then(r=>{setText(r.text);setShortcut(r.hotkey);setLoaded(true);}).catch(e=>setNote(errorText(e)));},[s.native]);
  return <section aria-labelledby="memory-heading" className="op-section">
    <div className="section-head"><h2 className="section-title" id="memory-heading">Quick ask &amp; memory</h2>
      <span className={`pill ${shortcut?"pill-go":""}`}>{shortcut?"⌥Space ready":s.native?"⌥Space unavailable":"Mac app only"}</span></div>
    <p className="section-note">{shortcut?"Press ⌥Space in any app to ask the Operator.":s.native?"⌥Space is taken or unavailable; open the menu bar panel to ask.":"Open the Operator on your Mac to use ⌥Space."}</p>
    <div className="two-column">
      <article className="card"><div className="card-head"><h2>Memory</h2></div>
        <label className="visually-hidden" htmlFor="owner-memory">Owner memory</label>
        <textarea id="owner-memory" className="memory-text" rows={6} value={text} disabled={!loaded} placeholder="Facts the AI should know: pricing, priorities, who's who…" onChange={e=>{setText(e.target.value);setNote("");}}/>
        <p className="fine">Kept on this Mac and sent with requests to the AI provider you chose. Clear and save to remove it.</p>
        <button className="button primary" disabled={!loaded} onClick={()=>void call("memory-set",{text}).then(()=>setNote("Memory saved.")).catch(e=>setNote(errorText(e)))}>Save memory</button>
      </article>
      <article className="card"><div className="card-head"><h2>Skills</h2><span className="pill">{s.prefs.skills.length}</span></div>
        {s.prefs.skills.length ? <ul className="kv-list">{s.prefs.skills.map(skill=><li key={skill.name}><code className="mono">/{skill.name}</code><button className="text-button" onClick={()=>void s.setPrefs({skills:s.prefs.skills.filter(x=>x.name!==skill.name)})}>Remove</button></li>)}</ul> : <p className="empty">No saved skills yet.</p>}
        <div className="form-stack">
          <div><label htmlFor="skill-name">Name</label><input id="skill-name" value={name} placeholder="weekly" onChange={e=>setName(e.target.value)} spellCheck={false}/></div>
          <div><label htmlFor="skill-prompt">What it asks</label><textarea id="skill-prompt" rows={3} value={prompt} onChange={e=>setPrompt(e.target.value)} /></div>
          <button className="button" disabled={!s.native} onClick={()=>{const problem=skillProblem(name,prompt,s.prefs.skills);if(problem){setNote(problem);return;}void s.setPrefs({skills:[...s.prefs.skills,{name,prompt}]});setName("");setPrompt("");}}>Save skill</button>
        </div>
      </article>
    </div>
    {note && <p className="fine form-note" role="status">{note}</p>}
  </section>;
}
