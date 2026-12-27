import {handle} from "./index.mjs"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
const fixtures = JSON.parse(readFileSync(new URL("../../../tools/pq-assurance/example.json",import.meta.url)))
const request = row=>new Request("https://example.org",row?{method:"POST",body:JSON.stringify(row),headers:{"content-type":"application/json"}}:{})
for(const [i,status] of ["NO-GO","HOLD","GO"].entries()){
  const row=fixtures[i]??{...fixtures[1],algorithm:"ML-DSA-44",recovery_tested:true}
  const data=await (await handle(request(row))).json()
  assert.equal(data.assessment.status,status)
  assert.equal(data.production_authorized,false)
}
assert.equal((await handle(request({...fixtures[0],extra:1}))).status,400)
assert.equal((await handle(request("x".repeat(1200)))).status,413)
assert.equal((await handle(request(),async()=>{throw Error()})).status,503)
const fake=async()=>Response.json({result:{validated:true,ledger:{closed:true,ledger_index:22,ledger_hash:"a".repeat(64),close_time_iso:new Date().toISOString()}},_embedded:{records:[{sequence:5,hash:"b".repeat(64),closed_at:new Date().toISOString()}]}})
assert.equal((await handle(request(),fake)).status,200)
console.log("API tests passed")
