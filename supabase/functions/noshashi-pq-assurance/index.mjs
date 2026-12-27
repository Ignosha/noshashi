const headers = {"Cache-Control":"no-store"}
const reply = (data, status=200) => Response.json(
  {version:1, production_authorized:false, ...data}, {status, headers})

export function assess(row) {
  if (!row || Object.keys(row).sort().join() !== "algorithm,fallback,network,recovery_tested,role" ||
      !["XRPL","Stellar"].includes(row.network) ||
      !["payment","admin","validator","recovery"].includes(row.role) ||
      !["ML-DSA-44","SLH-DSA-SHA2-128s","ED25519","ECDSA-secp256k1","unknown"].includes(row.algorithm) ||
      typeof row.fallback !== "boolean" || typeof row.recovery_tested !== "boolean")
    throw Error("Invalid metadata")
  const reasons = []
  if (row.fallback) reasons.push("Legacy-only authorization allowed")
  if (!["ML-DSA-44","SLH-DSA-SHA2-128s"].includes(row.algorithm)) reasons.push("Classical or unidentified signer")
  if (!row.recovery_tested) reasons.push("Recovery untested")
  return {...row,reasons,status:row.fallback ? "NO-GO" : reasons.length ? "HOLD" : "GO"}
}

async function snapshot(network, read) {
  const xrpl = network === "XRPL"
  const url = xrpl ? "https://xrplcluster.com/" : "https://horizon.stellar.org/ledgers?order=desc&limit=1"
  try {
    const res = await read(url, {signal:AbortSignal.timeout(6000),redirect:"error",
      ...(xrpl ? {method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({method:"ledger",params:[{ledger_index:"validated"}]})} : {})})
    if (!res.ok) throw Error()
    const data = await res.json()
    const item = xrpl ? data.result.ledger : data._embedded.records[0]
    if (xrpl && (data.result.validated !== true || item.closed !== true)) throw Error()
    const sequence = Number(xrpl ? item.ledger_index : item.sequence)
    const hash = xrpl ? item.ledger_hash : item.hash
    const closed = xrpl ? item.close_time_iso : item.closed_at
    const age = Date.now()-Date.parse(closed)
    if (!Number.isSafeInteger(sequence) || sequence < 1 || typeof hash !== "string" ||
        !/^[a-f0-9]{64}$/i.test(hash) || !Number.isFinite(age) || age < -10000 || age > 120000) throw Error()
    return {network,sequence,hash,closed,status:"observed"}
  } catch {
    return {network,status:"HOLD"}
  }
}

export async function handle(req, read=fetch) {
  if (req.method === "GET") {
    const ledgers = await Promise.all(["XRPL","Stellar"].map(n=>snapshot(n, read)))
    return reply({scope:"Public ledger freshness only",ledgers},
      ledgers.some(l=>l.status==="HOLD") ? 503 : 200)
  }
  if (req.method !== "POST") return reply({error:"GET or POST only"},405)
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply({error:"Expected JSON"},415)
  try {
    let size=0, body=""
    const decoder = new TextDecoder("utf-8",{fatal:true})
    for await (const chunk of req.body) {
      size+=chunk.length
      if (size>1024) return reply({error:"Metadata too large"},413)
      body+=decoder.decode(chunk,{stream:true})
    }
    return reply({scope:"Declared metadata only",assessment:assess(JSON.parse(body+decoder.decode()))})
  } catch {
    return reply({error:"Invalid metadata"},400)
  }
}
if (globalThis.Deno) Deno.serve(req=>handle(req))
