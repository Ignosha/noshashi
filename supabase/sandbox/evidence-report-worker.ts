/**
 * noshashi-evidence-report — builds and emails the Ledger Evidence Report.
 *
 *   POST /tick               Hourly from pg_cron (noshashi.evidence_reports_kick),
 *                            only while a delivery is due, and at once from
 *                            the Stripe webhook when an order is paid.
 *                            Builds each due report from NOSHASHI's public
 *                            endpoints, emails it to the buyer with the raw
 *                            evidence attached, and records its SHA-256.
 *                            Auth: the random token kept in Vault.
 *
 *   GET  /verify?digest=…    Public. Whether a report with this SHA-256 was
 *                            issued, to whom and when, so an auditor holding
 *                            one can confirm it came from NOSHASHI unaltered.
 *
 * Email goes through Resend (RESEND_API_KEY; REPORT_FROM overrides the
 * sender, which must be on a domain verified in Resend). Until the key is
 * set, nothing is claimed and orders simply wait.
 *
 * A report whose readings could not all be taken is not sent. Uncertain
 * legacy attempts and expired provider windows require manual review.
 * This staging-only candidate does not send additional failure notices. Orders are written by noshashi-stripe-webhook;
 * the schedule each tier buys and the document itself are in
 * ../_shared/evidenceReport.ts.
 */

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  SITE,
  TIERS,
  type Source,
  type Tier,
  evidenceOf,
  emailHtml,
  emailText,
  findings,
  reportModel,
  requestsFor,
} from "../functions/_shared/evidenceReport.ts";
import { type PdfAssets, renderPdf } from "../functions/_shared/evidencePdf.ts";
import { deliverSandboxReport, type SandboxSendAttempt, type SandboxSendStore, type SandboxSender } from "../functions/_shared/evidenceReportSandboxDelivery.ts";

const MAX_ATTEMPTS = 4;
/** Each tick stays well inside the function's wall-clock limit. */
const PER_TICK = 2;
const READ_TIMEOUT_MS = 50_000;
const ALLOWED_ORIGINS = new Set(["https://www.noshashi.app", "https://noshashi.app"]);

type Json = Record<string, unknown>;

function service() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  // This candidate is restricted to the independently owned staging project.
  // It must never be activated by a production deployment or default env.
  if (url?.replace(/\/$/, "") !== "https://xldnawlgjmevmlbcffna.supabase.co" || !key || Deno.env.get("NOSHASHI_SANDBOX_REPORTS_ENABLED") !== "true") return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).schema("noshashi");
}
type Db = NonNullable<ReturnType<typeof service>>;

function cors(origin: string | null): Record<string, string> {
  return origin && ALLOWED_ORIGINS.has(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "GET, OPTIONS", Vary: "Origin" }
    : {};
}

function json(status: number, body: Json, origin: string | null = null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...cors(origin) },
  });
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function base64(data: string | Uint8Array): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function read(path: string): Promise<{ reply?: unknown; error?: string }> {
  try {
    const response = await fetch(SITE + path, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { error: String((body as Json).error ?? `HTTP ${response.status}`) };
    return { reply: body };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** Every reading for one report. Supply is walked when the reading allows it, and read without when it does not. */
async function gather(scope: { issuers: string[]; wallets: string[]; books: string[] }, periodEnd: string | null, tier?: Tier): Promise<Source[]> {
  return await Promise.all(
    requestsFor(scope, periodEnd, tier).map(async (r) => {
      let request = r.path;
      let got = await read(request);
      if (got.error && r.kind === "issuer") {
        request = r.path.replace("&walk=1", "");
        got = await read(request);
      }
      return { kind: r.kind, subject: r.subject, request, ...got } as Source;
    }),
  );
}

/**
 * noshashi.app's fonts and mark, for the PDF. Loaded from the site once per
 * instance; anything that does not load is left out and the PDF falls back
 * to standard fonts rather than holding the report back.
 */
const BRAND_ASSETS: Record<keyof PdfAssets, string> = {
  sans: "/fonts/space-grotesk-500-latin.ttf",
  sansBold: "/fonts/space-grotesk-600-latin.ttf",
  mono: "/fonts/ibm-plex-mono-400-latin.ttf",
  monoBold: "/fonts/ibm-plex-mono-500-latin.ttf",
  mark: "/assets/flower-mark-128.png",
};
let brand: Promise<PdfAssets> | null = null;
function brandAssets(): Promise<PdfAssets> {
  brand ??= Promise.all(
    Object.entries(BRAND_ASSETS).map(async ([key, path]) => {
      try {
        const response = await fetch(SITE + path, { signal: AbortSignal.timeout(15_000) });
        return response.ok ? [key, new Uint8Array(await response.arrayBuffer())] : [key, undefined];
      } catch {
        return [key, undefined];
      }
    }),
  ).then((entries) => {
    const loaded = Object.fromEntries(entries.filter(([, v]) => v)) as PdfAssets;
    // A partial set is retried next time rather than cached.
    if (Object.keys(loaded).length < Object.keys(BRAND_ASSETS).length) brand = null;
    return loaded;
  });
  return brand;
}

const senderFor = (apiKey: string): SandboxSender => async (key, body) => {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": key },
    signal: AbortSignal.timeout(15_000),
    body,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, id: typeof data.id === "string" ? data.id : undefined,
    code: typeof data.name === "string" ? data.name : typeof data.code === "string" ? data.code : undefined };
};

type Order = {
  id: string;
  reference: string;
  tier: Tier;
  email: string;
  organization: string | null;
  issuers: string[];
  wallets: string[];
  books: string[];
};
type Delivery = { id: string; order_id: string; seq: number; period_end: string | null; attempts: number };

function sendStore(db: Db): SandboxSendStore {
  const table = "sandbox_evidence_report_sends";
  async function read(id: string): Promise<SandboxSendAttempt | null> {
    const {data,error} = await db.from(table).select("*").eq("delivery_id",id).maybeSingle<SandboxSendAttempt>();
    if (error) throw error;
    return data;
  }
  return {
    read,
    async reserve(row) {
      // The primary key preserves the first exact bytes across concurrent workers.
      const {error} = await db.from(table).upsert(row,{onConflict:"delivery_id",ignoreDuplicates:true});
      if (error) throw error;
      const saved=await read(row.delivery_id);
      if (!saved) throw Error("Send reservation was not persisted");
      return saved;
    },
    async accept(row,providerId) {
      const {error} = await db.from(table).update({state:"accepted",provider_id:providerId,request_body:null})
        .eq("delivery_id",row.delivery_id).eq("request_sha256",row.request_sha256).eq("provider_context_sha256",row.provider_context_sha256).eq("state","pending");
      if (error) throw error;
      const saved=await read(row.delivery_id);
      if (!saved) throw Error("Provider acknowledgement was not persisted");
      return saved;
    },
    async finalize(row) {
      // Persist provider acceptance before marking deliveries sent. If this
      // update fails, the accepted attempt repairs the row without contacting the provider.
      const {error} = await db.from("evidence_report_deliveries")
        .update({status:"sent",sent_at:new Date().toISOString(),report_sha256:row.report_sha256,
          ledger_indexes:row.ledger_indexes,last_error:null,generated_at:row.generated_at})
        .eq("id",row.delivery_id).neq("status","sent");
      if (error) throw error;
      const prior=await db.from("evidence_report_deliveries").select("status,report_sha256").eq("id",row.delivery_id).maybeSingle();
      if (prior.error || prior.data?.status!=="sent" || prior.data.report_sha256!==row.report_sha256) throw Error("Delivery acknowledgement was not persisted");
    },
    async review(row,id,reason) {
      if (row?.state==="pending") {
        const {error}=await db.from(table).update({state:"needs_attention",request_body:null})
          .eq("delivery_id",id).eq("request_sha256",row.request_sha256).eq("state","pending");
        if (error) throw error;
      }
      const {error}=await db.from("evidence_report_deliveries").update({status:"needs_attention",last_error:reason}).eq("id",id).neq("status","sent");
      if (error) throw error;
    },
  };
}

async function deliver(db: Db, delivery: Delivery): Promise<string> {
  const { data: order,error } = await db.from("evidence_report_orders").select("*").eq("id", delivery.order_id).maybeSingle<Order>();
  if (error) throw error;
  if (!order) return "order_missing";
  // Keep the deployed staging recipient lock. No customer or support email,
  // real payment, or production store is permitted by this candidate.
  if (order.tier !== "listing" || order.email.trim().toLowerCase() !== "ignoshabuild@gmail.com") return "sandbox_recipient_required";
  const inbox = "ignoshabuild@gmail.com";
  const store=sendStore(db);
  const apiKey=Deno.env.get("RESEND_API_KEY");
  if (!apiKey) throw Error("Sandbox sender is not configured");
  const providerContextSha256=(await sha256(apiKey)).toLowerCase();
  const result=await deliverSandboxReport({id:delivery.id,attempts:delivery.attempts,recipient:inbox,providerContextSha256},store,async()=>{
    const reference = `${order.reference}-${String(delivery.seq).padStart(2, "0")}`;
    const sources = await gather(order, delivery.period_end, order.tier as Tier);
    if (sources.some(s=>s.error)) throw Error("Sandbox ledger evidence incomplete; no report sent");
    const generatedAt = new Date().toISOString();
    const evidence = evidenceOf(sources);
    const digest = await sha256(evidence);
    const input = { reference, tier: order.tier, organization: order.organization, scope: order, periodEnd: delivery.period_end, generatedAt, sources, digest };
    const model = reportModel(input);
    const assets = await brandAssets();
    const pdf = await renderPdf(model, assets);
    const printPdf = await renderPdf(model, assets, "light");
    const letter = { reference, organization: order.organization, periodEnd: delivery.period_end, digest, findings: findings(sources), tier: order.tier };
    const file = `NOSHASHI-Ledger-Evidence-Report-${reference}`;
    const ledgers = Object.fromEntries(sources.map(s=>{
      // deno-lint-ignore no-explicit-any
      const r=s.reply as any;
      return [s.request,r?.ledgerIndex??r?.ledger?.index??r?.ledger_index??null];
    }));
    const request_body=JSON.stringify({
      from: Deno.env.get("REPORT_FROM") || "NOSHASHI Reports <reports@mail.noshashi.app>",
      to: [inbox], reply_to: inbox,
      subject: `Your Ledger Evidence Report${order.organization ? ` for ${order.organization}` : ""}${delivery.period_end ? `, period end ${delivery.period_end}` : ""}`,
      html: emailHtml(letter), text: emailText(letter),
      attachments: [
        { filename: `${file}.pdf`, content: base64(pdf) },
        { filename: `${file}-print.pdf`, content: base64(printPdf) },
        { filename: `${file}-evidence.json`, content: base64(evidence) },
      ],
    });
    return {request_body, generated_at:generatedAt, report_sha256:digest, ledger_indexes:ledgers};
  },senderFor(apiKey));
  if (result==="retry") {
    if (delivery.attempts>=MAX_ATTEMPTS) await store.review(await store.read(delivery.id),delivery.id,"sandbox_retry_limit");
    else {
      const {error}=await db.from("evidence_report_deliveries").update({status:"retry",last_error:"Sandbox report send unresolved; retained request will be retried"}).eq("id",delivery.id).neq("status","sent");
      if (error) throw error;
    }
  }
  return result;
}

async function tick(db: Db): Promise<Json> {
  // Without a way to send, claiming would only spend attempts. Orders wait,
  // due, and the hourly tick picks them up once the key is set.
  if (!Deno.env.get("RESEND_API_KEY")) return { processed: 0, waiting: "RESEND_API_KEY is not set" };
  const { data: due, error } = await db.rpc("evidence_reports_claim", { p_limit: PER_TICK });
  if (error) throw error;
  const results: Json[] = [];
  for (const delivery of (due ?? []) as Delivery[]) {
    try {
      results.push({ id: delivery.id, result: await deliver(db, delivery) });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await db.from("evidence_report_deliveries").update({ status: delivery.attempts >= MAX_ATTEMPTS ? "needs_attention" : "retry", last_error: message.slice(0, 900) }).eq("id", delivery.id).neq("status","sent");
      results.push({ id: delivery.id, result: "error", message });
    }
  }
  return { processed: results.length, results };
}

async function verify(db: Db, digest: string, origin: string | null): Promise<Response> {
  if (!/^[0-9A-Fa-f]{64}$/.test(digest)) return json(400, { error: "invalid_digest" }, origin);
  const { data } = await db
    .from("evidence_report_deliveries")
    .select("seq, period_end, generated_at, sent_at, ledger_indexes, evidence_report_orders(reference, organization, tier)")
    .eq("report_sha256", digest.toUpperCase())
    .maybeSingle();
  if (!data) return json(200, { found: false, digest: digest.toUpperCase() }, origin);
  // deno-lint-ignore no-explicit-any
  const order = (data as any).evidence_report_orders ?? {};
  return json(
    200,
    {
      found: true,
      digest: digest.toUpperCase(),
      reference: `${order.reference}-${String(data.seq).padStart(2, "0")}`,
      organization: order.organization ?? null,
      tier: order.tier ? TIERS[order.tier as Tier]?.name ?? order.tier : null,
      period_end: data.period_end,
      generated_at: data.generated_at,
      sent_at: data.sent_at,
      ledger_indexes: data.ledger_indexes,
    },
    origin,
  );
}

Deno.serve(async (request: Request): Promise<Response> => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  try {
    const db = service();
    if (!db) return json(503, { error: "not_configured" });
    const url = new URL(request.url);
    const route = url.pathname.split("/").filter(Boolean).pop();

    if (route === "verify" && request.method === "GET") return await verify(db, url.searchParams.get("digest") ?? "", origin);

    if (route === "tick" && request.method === "POST") {
      const auth = request.headers.get("authorization") ?? "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      if (!/^[0-9a-f]{64}$/.test(bearer)) return json(401, { error: "unauthorized" });
      const { data, error } = await db.rpc("evidence_reports_token_ok", { p_token: bearer });
      if (error) throw error;
      if (data !== true) return json(401, { error: "unauthorized" });
      return json(200, await tick(db));
    }
    return json(404, { error: "not_found", routes: ["GET /verify?digest=", "POST /tick"] }, origin);
  } catch (error) {
    console.error(JSON.stringify({ level: "error", where: "evidence-report", message: error instanceof Error ? error.message : String(error) }));
    return json(500, { error: "internal" }, origin);
  }
});
