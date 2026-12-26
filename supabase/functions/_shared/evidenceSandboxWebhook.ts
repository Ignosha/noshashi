import { handleEvidenceCheckout, verifyStripeWebhookSignature } from "./evidenceCheckout.ts";

type Config = { projectUrl: string; enabled: boolean; signingSecret: string };
type Store = Parameters<typeof handleEvidenceCheckout>[1];
const STAGING = "https://xldnawlgjmevmlbcffna.supabase.co";
const OWNER = "ignoshabuild@gmail.com";
const TYPES = new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed"]);
function json(code:number,status:string):Response {
  return new Response(JSON.stringify({status}),{status:code,headers:{"content-type":"application/json","cache-control":"no-store"}});
}

// Dedicated isolated receiver. Never wire the production receiver's secret
// or client here. No database client exists before signature, project, mode,
// product and owner gates pass. Use only the three Checkout event types.
export async function handleSandboxEvidenceWebhook(
  request: Request,
  config: Config,
  createStore: () => Store,
  nowSeconds = Math.floor(Date.now()/1000),
): Promise<Response> {
  if (request.method !== "POST") return json(405,"method_not_allowed");
  if (!config.enabled || config.projectUrl.replace(/\/$/,"")!==STAGING ||
      !/^whsec_[A-Za-z0-9_-]{16,}$/.test(config.signingSecret)) return json(503,"sandbox_receiver_disabled");
  const signature=request.headers.get("stripe-signature");
  if (!signature) return json(400,"missing_signature");
  const length=Number(request.headers.get("content-length")??"0");
  if (length>1_000_000) return json(413,"payload_too_large");
  const raw=await request.text();
  if (raw.length>1_000_000) return json(413,"payload_too_large");
  if (!(await verifyStripeWebhookSignature(raw,signature,config.signingSecret,nowSeconds))) return json(400,"invalid_signature");
  let event;
  try {event=JSON.parse(raw)} catch {return json(400,"invalid_event")}
  if (event?.livemode!==false) return json(400,"not_test_event");
  if (!TYPES.has(event.type)) return json(200,"ignored");
  const session=event.data?.object;
  if (session?.livemode!==false || !/^cs_test_[A-Za-z0-9]{15,160}$/.test(session.id??"")) return json(400,"not_test_session");
  // The same sandbox endpoint can receive a test Console subscription event.
  // It is deliberately ignored rather than touching any order or entitlement.
  if (session.metadata?.product!=="evidence_report") return json(200,"ignored");
  if (session.mode!=="payment" || session.metadata?.tier!=="listing" ||
      String(session.customer_details?.email??"").trim().toLowerCase()!==OWNER ||
      session.amount_total!==75000 || session.currency!=="usd") return json(400,"not_owner_listing_fixture");
  let store:Store|undefined;
  const get=()=>store??=createStore();
  try {
    const result=await handleEvidenceCheckout(event,{
      order: row=>get().order(row),
      deliveries: rows=>get().deliveries(rows),
      kick: ()=>get().kick(),
    });
    return result==="invalid"||result==="gated"?json(400,"invalid_evidence_event"):json(200,result);
  } catch {
    // Preserve retry signal; do not reveal database errors, tokens or scope.
    return json(500,"sandbox_recording_retry");
  }
}
