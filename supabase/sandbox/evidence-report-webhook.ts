// Staging-only artifact, deliberately outside normal deployable function list.
// Deploy only to existing NOSHASHI staging receiver after verified approval.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handleSandboxEvidenceWebhook } from "../functions/_shared/evidenceSandboxWebhook.ts";
import { handleEvidenceCheckout, matchesEvidenceOrder } from "../functions/_shared/evidenceCheckout.ts";

type Store=Parameters<typeof handleEvidenceCheckout>[1];
function stageStore(projectUrl:string):Store {
  // The helper checks exact project, explicit opt-in, signature, mode, owner
  // and report scope before this client can be created.
  if(projectUrl.replace(/\/$/,"")!=="https://xldnawlgjmevmlbcffna.supabase.co")throw Error("Wrong staging project");
  const credential=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!credential)throw Error("Staging service credential unavailable");
  const db=createClient(projectUrl,credential,{auth:{persistSession:false,autoRefreshToken:false}}).schema("noshashi");
  return {
    async order(row) {
      const written=await db.from("evidence_report_orders").upsert(row,{onConflict:"stripe_session_id",ignoreDuplicates:true}).select("id").maybeSingle();
      if(written.error)throw written.error;
      if(written.data?.id)return written.data.id;
      const prior=await db.from("evidence_report_orders").select("id,reference,stripe_session_id,tier,email,organization,issuers,wallets,books,period_end,amount_cents,currency").eq("stripe_session_id",row.stripe_session_id).maybeSingle();
      if(prior.error||!prior.data?.id||!matchesEvidenceOrder(prior.data,row))throw Error("Retained staging order conflicts");
      return prior.data.id;
    },
    async deliveries(rows) {
      const {error}=await db.from("evidence_report_deliveries").upsert(rows,{onConflict:"order_id,seq",ignoreDuplicates:true});
      if(error)throw error;
    },
    async kick() {
      // Operator must first verify the existing staging tick URL is not a
      // production URL and the deployed worker is owner-only.
      const {error}=await db.rpc("evidence_reports_kick");
      if(error)throw error;
    },
  };
}

Deno.serve((request:Request)=>{
  const projectUrl=Deno.env.get("SUPABASE_URL")??"";
  return handleSandboxEvidenceWebhook(request,{
    projectUrl,
    enabled:Deno.env.get("NOSHASHI_SANDBOX_REPORTS_ENABLED")==="true",
    signingSecret:Deno.env.get("STRIPE_WEBHOOK_SECRET")??"",
  },()=>stageStore(projectUrl));
});
