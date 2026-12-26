import { TIERS, type Tier, schedule } from "./evidenceReport.ts";

// Verify the raw body, not reserialized JSON, and never process a signed
// test event in the production receiver.
export async function verifyStripeWebhookSignature(payload: string, header: string, secret: string, nowSeconds = Math.floor(Date.now()/1000)): Promise<boolean> {
  if (!secret || typeof header !== "string") return false;
  const parts = header.split(",").map(piece => piece.trim().split("="));
  const timestamps = parts.filter(([k,v]) => k === "t" && /^\d+$/.test(v ?? "")).map(([,v]) => Number(v));
  const signatures = parts.filter(([k,v]) => k === "v1" && /^[0-9a-f]{64}$/.test(v ?? "")).map(([,v]) => v);
  if (timestamps.length !== 1 || !Number.isSafeInteger(timestamps[0]) || !signatures.length ||
      Math.abs(nowSeconds-timestamps[0])>300) return false;
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac = await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(`${timestamps[0]}.${payload}`));
  const expected = Array.from(new Uint8Array(mac)).map(byte=>byte.toString(16).padStart(2,"0")).join("");
  return signatures.some(candidate=>{
    let diff=0;
    for(let i=0;i<expected.length;i++) diff|=expected.charCodeAt(i)^candidate.charCodeAt(i);
    return diff===0;
  });
}
export function isLiveStripeEvent(event: Record<string,unknown>): boolean { return event?.livemode === true; }

type EvidenceOrder = {
  reference: string;
  stripe_session_id: string;
  tier: Tier;
  email: string;
  organization: string | null;
  issuers: string[];
  wallets: string[];
  books: string[];
  period_end: string | null;
  amount_cents: number;
  currency: string;
};

// A provider replay may repeat the same session, but cannot change the
// previously reserved report scope, amount or delivery schedule.
export function matchesEvidenceOrder(existing: Record<string,unknown>, incoming: EvidenceOrder): boolean {
  const keys = ["reference","stripe_session_id","tier","email","organization","period_end","amount_cents","currency"] as const;
  if (keys.some(k=>existing[k]!==incoming[k])) return false;
  return (["issuers","wallets","books"] as const).every(k=>Array.isArray(existing[k]) &&
    JSON.stringify(existing[k])===JSON.stringify(incoming[k]));
}

type EvidenceStore = {
  order: (row: EvidenceOrder) => Promise<string>;
  deliveries: (rows: Array<{ order_id: string; seq: number; period_end: string | null; due_on: string }>) => Promise<void>;
  kick: () => Promise<void>;
};

// This handler is shared with the authorized test harness and the separate
// live webhook. No network or secrets are used by this module. Authentication
// must be completed by the caller before supplying the event.
export async function handleEvidenceCheckout(
  event: Record<string, any>,
  store: EvidenceStore,
): Promise<"other" | "waiting" | "failed" | "invalid" | "gated" | "recorded"> {
  const kind = event.type;
  if (!["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed"].includes(kind)) return "other";
  const session = event.data?.object;
  if (session?.metadata?.product !== "evidence_report") return "other";
  if (typeof event.livemode !== "boolean" || session.livemode !== event.livemode ||
      !new RegExp("^cs_" + (event.livemode ? "live" : "test") + "_[A-Za-z0-9]{15,160}$").test(session.id ?? "") ||
      session.mode !== "payment") return "invalid";
  if (kind === "checkout.session.async_payment_failed") return "failed";
  // Do not introduce asynchronous live delivery before a separately approved
  // gateway/receiver replay test. Test-mode exercises can validate the same
  // event and durable adapter without creating real customer deliveries.
  if (event.livemode && kind === "checkout.session.async_payment_succeeded") return "gated";
  if (session.payment_status === "unpaid" && kind === "checkout.session.completed") return "waiting";
  const meta = session.metadata;
  const tier = meta.tier as Tier;
  const email = String(session.customer_details?.email ?? "").trim();
  const amount = session.amount_total;
  // The isolated report receiver can never authorize another recipient or
  // product. The live dispatcher retains its existing independent contract.
  if (!event.livemode && (tier !== "listing" || email.toLowerCase() !== "ignoshabuild@gmail.com" || amount !== TIERS.listing.cents)) return "invalid";
  if (!Object.hasOwn(TIERS, tier) || tier === "verified" ||
      session.status !== "complete" || session.payment_status !== "paid" ||
      session.currency !== "usd" || !Number.isSafeInteger(amount) ||
      amount < TIERS[tier].cents || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !Number.isSafeInteger(session.created) || session.created <= 0 ||
      session.created > 253402300799) return "invalid";
  const split = (v: unknown) => String(v ?? "").split(",").map(x => x.trim()).filter(Boolean);
  const issuers = split(meta.issuers), wallets = split(meta.wallets), books = split(meta.books);
  if (!issuers.length && !wallets.length ||
      issuers.length > TIERS[tier].limits.issuers || wallets.length > TIERS[tier].limits.wallets || books.length > TIERS[tier].limits.books ||
      [...issuers, ...wallets].some(v => !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(v)) ||
      books.some(v => !/^(?:[A-Za-z0-9]{3,20}|[0-9A-Fa-f]{40})\.r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(v) || v.toUpperCase().startsWith("XRP."))) return "invalid";
  const periodEnd = meta.period_end ? String(meta.period_end) : null;
  if (periodEnd) {
    const day = new Date(periodEnd + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) || !Number.isFinite(day.getTime()) ||
        day.toISOString().slice(0,10) !== periodEnd || day.getTime() < Date.parse("2013-01-01")) return "invalid";
  }
  const created = new Date(session.created * 1000);
  const reference = `NER-${created.toISOString().slice(0, 10).replaceAll("-", "")}-${session.id.slice(-6).toUpperCase()}`;
  // Durable adapter must enforce unique session id and unique (order,seq)
  // and propagate failures. Replays repair a partial order and schedule.
  const orderId = await store.order({ reference, stripe_session_id: session.id, tier, email,
    organization: String(meta.organization ?? "").trim() || null, issuers, wallets, books,
    period_end: periodEnd, amount_cents: amount, currency: session.currency });
  if (!orderId) throw new Error("Evidence order was not written");
  await store.deliveries(schedule(tier, created, periodEnd).map((d, i) => ({
    order_id: orderId, seq: i+1, period_end: d.period_end, due_on: d.due_on,
  })));
  await store.kick();
  return "recorded";
}
