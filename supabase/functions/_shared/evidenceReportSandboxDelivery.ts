// Staging-only report send orchestration. Provider retention is 24h:
// https://resend.com/docs/dashboard/emails/idempotency-keys
// Retain the exact first request and retry no later than 23h to allow clock
// drift/timeouts. Never treat provider acceptance as proof of inbox delivery.
export const SAFE_RETRY_MS = 23 * 60 * 60 * 1000;
const OWNER = "ignoshabuild@gmail.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Prepared = {
  request_body: string;
  generated_at: string;
  report_sha256: string;
  ledger_indexes: Record<string, unknown>;
};
export type SandboxSendAttempt = Omit<Prepared,"request_body"> & {
  delivery_id: string;
  idempotency_key: string;
  request_body: string | null;
  request_sha256: string;
  provider_context_sha256: string;
  first_attempt_at: string;
  state: "pending" | "accepted" | "needs_attention";
  provider_id: string | null;
};
export type SandboxSendStore = {
  read(id: string): Promise<SandboxSendAttempt | null>;
  reserve(row: SandboxSendAttempt): Promise<SandboxSendAttempt>;
  accept(row: SandboxSendAttempt, providerId: string): Promise<SandboxSendAttempt>;
  finalize(row: SandboxSendAttempt): Promise<void>;
  review(row: SandboxSendAttempt | null, id: string, reason: string): Promise<void>;
};
export type SendResult={status:number;id?:string;code?:string};
export type SandboxSender=(key:string,body:string)=>Promise<SendResult>;
const digest = async (body:string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body)))).map(b=>b.toString(16).padStart(2,"0")).join("");
function ownerPayload(body:string): boolean {
  if (typeof body!=="string" || new TextEncoder().encode(body).byteLength>8_000_000) return false;
  try {
    const m=JSON.parse(body);
    return typeof m.from==="string" && Array.isArray(m.to) && m.to.length===1 && m.to[0]===OWNER &&
      m.reply_to===OWNER && !m.cc && !m.bcc && Array.isArray(m.attachments) && m.attachments.length===3 &&
      m.attachments.filter((a:Record<string,unknown>)=>typeof a.filename==="string" && a.filename.endsWith(".pdf") && typeof a.content==="string" && a.content.length>0).length===2 &&
      m.attachments.filter((a:Record<string,unknown>)=>typeof a.filename==="string" && a.filename.endsWith(".json") && typeof a.content==="string" && a.content.length>0).length===1;
  } catch { return false; }
}

// Independent adapter must atomically retain the first request per persisted
// delivery ID. Never send a newly built payload if a prior attempt exists.
export async function deliverSandboxReport(
  delivery:{id:string;attempts:number;recipient:string;providerContextSha256:string},
  store:SandboxSendStore,
  prepare:()=>Promise<Prepared>,
  send:SandboxSender,
  now=()=>Date.now(),
): Promise<"sent"|"retry"|"needs_attention"> {
  const id=delivery.id;
  if (!UUID.test(id) || delivery.recipient.toLowerCase()!==OWNER || !/^[0-9a-f]{64}$/.test(delivery.providerContextSha256)) throw new Error("Sandbox delivery is not authorized");
  const key="noshashi-sandbox-report/v1/"+id.toLowerCase();
  let row=await store.read(id);
  if (!row) {
    // A legacy retry without an attempt marker could have been delivered by
    // the previous worker. Never auto-send it; reconcile provider logs first.
    if (delivery.attempts!==1) { await store.review(null,id,"legacy_attempt_requires_review");return "needs_attention"; }
    const prepared=await prepare();
    if (!ownerPayload(prepared.request_body) || !/^[0-9A-F]{64}$/.test(prepared.report_sha256) ||
      !Number.isFinite(Date.parse(prepared.generated_at))) {
      await store.review(null,id,"invalid_owner_payload");
      return "needs_attention";
    }
    row=await store.reserve({...prepared,delivery_id:id,idempotency_key:key,
      request_sha256:await digest(prepared.request_body),provider_context_sha256:delivery.providerContextSha256,first_attempt_at:new Date(now()).toISOString(),
      state:"pending",provider_id:null});
  }
  if (row.delivery_id!==id || row.idempotency_key!==key || !/^[0-9a-f]{64}$/.test(row.request_sha256)) {
    await store.review(row,id,"attempt_identity_conflict");return "needs_attention";
  }
  if (row.state==="accepted") {
    if (!row.provider_id) { await store.review(row,id,"accepted_without_provider_receipt");return "needs_attention"; }
    await store.finalize(row);
    return "sent";
  }
  if (row.state!=="pending") {await store.review(row,id,"attempt_requires_review");return "needs_attention";}
  // A different provider credential may imply a different idempotency
  // namespace. Never retry an ambiguous send into a new namespace.
  if (row.provider_context_sha256!==delivery.providerContextSha256) {await store.review(row,id,"provider_context_changed");return "needs_attention";}
  const age=now()-Date.parse(row.first_attempt_at);
  if (!Number.isFinite(age) || age<0 || age>=SAFE_RETRY_MS) {await store.review(row,id,"provider_retry_window_closed");return "needs_attention";}
  if (!row.request_body || !ownerPayload(row.request_body) || await digest(row.request_body)!==row.request_sha256) {
    await store.review(row,id,"retained_payload_conflict");return "needs_attention";
  }
  let result:SendResult;
  try {result=await send(key,row.request_body);} catch {return "retry";}
  if (result.status>=200 && result.status<300 && typeof result.id==="string" && UUID.test(result.id)) {
    const accepted=await store.accept(row,result.id);
    if (accepted.state!=="accepted" || accepted.provider_id!==result.id || accepted.request_sha256!==row.request_sha256 || accepted.provider_context_sha256!==row.provider_context_sha256) throw new Error("Provider acceptance persistence conflict");
    await store.finalize(accepted);
    return "sent";
  }
  // Concurrent retries with one identical key are safe to try later. An
  // ambiguous success without id or transient response keeps the same body.
  if (result.status===0 || result.status===429 || result.status>=500 ||
      result.status>=200 && result.status<300 ||
      result.status===409 && result.code==="concurrent_idempotent_requests") return "retry";
  await store.review(row,id,result.status===409?"provider_idempotency_conflict":"provider_rejected");
  return "needs_attention";
}
