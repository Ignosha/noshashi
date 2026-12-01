import {useState,useEffect} from "react";
import {call,errorText} from "../bridge";
import {skillProblem} from "../skills";
import {useStore} from "../store";
export function Memory(){
  const s=useStore();
  const [text,setText]=useState(""),[note,setNote]=useState(""),[shortcut,setShortcut]=useState(false),[loaded,setLoaded]=useState(false);
  const [name,setName]=useState(""),[prompt,setPrompt]=useState("");
  useEffect(()=>{if(s.native)void call<{text:string;hotkey:boolean}>("memory-get").then(r=>{setText(r.text);setShortcut(r.hotkey);setLoaded(true);}).catch(e=>setNote(errorText(e)));},[s.native]);
  return <section aria-labelledby="memory-heading"><h2 className="section-title" id="memory-heading">Quick ask &amp; memory</h2>
    <p>{shortcut?"Press ⌥Space in any app to ask the Operator.":s.native?"⌥Space unavailable. Open the menu bar panel to ask.":"Open Operator on your Mac to use ⌥Space."}</p>
    <label>Owner memory<textarea rows={4} value={text} disabled={!loaded} onChange={e=>{setText(e.target.value);setNote("");}}/></label>
    <p className="fine">Saved on this Mac and included in requests to your selected AI provider. Clear the field and save to remove it.</p>
    <button className="button" disabled={!loaded} onClick={()=>void call("memory-set",{text}).then(()=>setNote("Memory saved.")).catch(e=>setNote(errorText(e)))}>Save memory</button>
    <h3>Saved skills</h3><ul>{s.prefs.skills.map(skill=><li key={skill.name}>/{skill.name} <button className="text-button" onClick={()=>void s.setPrefs({skills:s.prefs.skills.filter(x=>x.name!==skill.name)})}>Remove</button></li>)}</ul>
    <label>Skill name<input value={name} onChange={e=>setName(e.target.value)} /></label>
    <label>Prompt<textarea value={prompt} onChange={e=>setPrompt(e.target.value)} /></label>
    <button className="button" disabled={!s.native} onClick={()=>{const problem=skillProblem(name,prompt,s.prefs.skills);if(problem){setNote(problem);return;}void s.setPrefs({skills:[...s.prefs.skills,{name,prompt}]});setName("");setPrompt("");}}>Save skill</button>
    {note && <p role="status">{note}</p>}</section>;
}
