/*
 * The Operator's data, read defensively.
 *
 * Everything the desk shows arrives from one of three places: the hosted
 * operator (pipeline, review queue, sources, Stripe reading, report), the
 * user's Google account (calendar, Gmail) through the native app, or the
 * public NOSHASHI feeds (news, product updates). None of it is trusted:
 * each reader below keeps only the fields it knows, bounds every string
 * and list, and returns an empty value rather than guessing.
 */

export const SERVICE_URL = "https://noshashi-operator.joshedmond18.workers.dev";

const str = (value: unknown, max: number): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

const count = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;

export function validDate(value: unknown): Date | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function dateLabel(value: unknown): string {
  const date = validDate(value);
  return date
    ? date.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : "Unknown";
}

export function httpsUrl(value: unknown): string | null {
  const text = str(value, 2048);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function hostOf(value: unknown): string | null {
  const url = httpsUrl(value);
  return url ? new URL(url).hostname.replace(/^www\./, "") : null;
}

/* ── Hosted operator ───────────────────────────────────────────── */

/** Funnel order. Only stages the hosted operator actually records. */
export const STAGES = [
  ["RESEARCH", "Research"],
  ["QUALIFIED", "Qualified"],
  ["CONTACT READY", "Contact ready"],
  ["CONTACTED", "Contacted"],
  ["REPLIED", "Replied"],
  ["TESTER", "Testers"],
  ["MEETING", "Meetings"],
  ["PILOT", "Pilots"],
  ["NEGOTIATION", "Negotiation"],
  ["CUSTOMER", "Customers"],
  ["DORMANT", "Dormant"],
  ["DISQUALIFIED", "Disqualified"],
] as const;
export type StageId = (typeof STAGES)[number][0];
const STAGE_NAMES = new Map<string, string>(STAGES);
/** Short codes for the split-flap board, at most four characters. */
export const STAGE_CODES: Record<StageId, string> = {
  RESEARCH: "RSCH", QUALIFIED: "QUAL", "CONTACT READY": "RDY", CONTACTED: "SENT", REPLIED: "RPLY", TESTER: "TEST",
  MEETING: "MEET", PILOT: "PLOT", NEGOTIATION: "NEGO", CUSTOMER: "CUST", DORMANT: "DORM", DISQUALIFIED: "DQ",
};

export type Stage = { id: StageId; name: string; count: number };
export type Task = { title: string; kind: string; kindLabel: string; guidance: string; url: string | null; host: string | null; detail: string };
export type Source = { id: string; name: string; reading: string; tone: "" | "warning" | "error"; lastSuccess: string | null };
export type Revenue = { value: string | null; amount: number | null; state: string; observedAt: string | null };
export type Desk = {
  observedAt: string | null;
  pendingApprovals: number | null;
  stages: Stage[];
  tasks: Task[];
  taskCount: number | null;
  sources: Source[];
  revenue: Revenue;
  report: { state: string; text: string };
};

const KIND_LABELS: Record<string, string> = {
  followup_review: "Contact-history review",
  grant_review: "Grant review",
  reply_review: "Reply review",
};
const SOURCE_NAMES: Record<string, string> = {
  "xrplf-rippled": "XRPLF · rippled releases",
  "zodia-custody": "Zodia Custody",
  fireblocks: "Fireblocks",
  chainalysis: "Chainalysis",
  "trm-labs": "TRM Labs",
};
const REVENUE_STATES: Record<string, string> = {
  fresh_manual_snapshot: "Dated manual snapshot. Automatic refresh needs secure setup.",
  fresh_runtime_snapshot: "Automatic reading from the live ignosha account.",
  stale_snapshot: "This reading is stale. Refresh it before using a current total.",
  billing_data_unavailable: "Stripe data is unavailable. A current revenue total is unknown.",
  not_connected: "A Stripe reading has not been connected yet.",
};
const REPORT_STATES: Record<string, string> = {
  sent: "Accepted by mail provider",
  uncertain: "Delivery unconfirmed",
  failed: "Delivery failed",
  processing: "Delivery in progress",
  manual_review: "Delivery needs review",
};

export function money(value: unknown): string | null {
  return typeof value === "string" && /^\d{1,12}\.\d{2}$/.test(value)
    ? "$" + Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : null;
}

function readRevenue(raw: unknown): Revenue {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const status = typeof r.status === "string" ? r.status : "";
  const observed = validDate(r.observedAt) ? (r.observedAt as string) : null;
  const fresh = r.connected === true && (status === "fresh_manual_snapshot" || status === "fresh_runtime_snapshot") && r.stale !== true && observed !== null;
  const value = fresh ? money(r.verifiedMonthlyRevenue) : null;
  return {
    value,
    amount: value ? Number(r.verifiedMonthlyRevenue) : null,
    state: REVENUE_STATES[status] ?? "A current Stripe reading is unavailable.",
    observedAt: observed,
  };
}

function readTask(raw: unknown): Task | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const kind = typeof t.kind === "string" ? t.kind : "research_review";
  const evidence = t.evidence && typeof t.evidence === "object" ? (t.evidence as Record<string, unknown>) : {};
  const article = evidence.article && typeof evidence.article === "object" ? (evidence.article as Record<string, unknown>) : {};
  const url = httpsUrl(article.url);
  return {
    title: str(t.title, 500) ?? "Review item",
    kind,
    kindLabel: KIND_LABELS[kind] ?? "Research review",
    guidance:
      kind === "followup_review"
        ? "Verify actual contact dates, replies, permission and approval before another contact."
        : "Verify the full source, current evaluator and opportunity score before preparing outreach.",
    url,
    host: hostOf(url),
    detail: JSON.stringify({ evidence, reviewRequirements: t.guard ?? {} }, null, 2).slice(0, 25000),
  };
}

function readSource(raw: unknown): Source | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  let observed: Record<string, unknown> = s.observed && typeof s.observed === "object" ? (s.observed as Record<string, unknown>) : {};
  if (!s.observed && typeof s.observed_json === "string" && s.observed_json.length < 20000) {
    try {
      const parsed = JSON.parse(s.observed_json);
      if (parsed && typeof parsed === "object") observed = parsed;
    } catch {
      observed = {};
    }
  }
  let reading = "Awaiting first successful check";
  let tone: Source["tone"] = "";
  if (s.last_error) {
    reading = s.last_error === "feed_http_429" ? "Rate limited · retry scheduled" : "Unavailable · last reading retained";
    tone = "error";
  } else if (s.last_success_at) {
    reading = observed.staleOrUndated ? "Older or undated feed · review required" : "Feed read · article verification required";
    tone = observed.staleOrUndated ? "warning" : "";
  }
  const id = str(s.source_id, 120) ?? "unknown";
  return { id, name: SOURCE_NAMES[id] ?? id, reading, tone, lastSuccess: validDate(s.last_success_at) ? (s.last_success_at as string) : null };
}

/** The hosted operator's /status payload. Throws only when it is not a desk at all. */
export function readDesk(payload: unknown): Desk {
  if (!payload || typeof payload !== "object") throw new Error("invalid_response");
  const p = payload as Record<string, unknown>;
  if (!p.dashboard || typeof p.dashboard !== "object") throw new Error("invalid_response");
  const d = p.dashboard as Record<string, unknown>;
  const byId = new Map<string, number>();
  if (Array.isArray(d.stages)) {
    for (const raw of d.stages) {
      const s = raw as Record<string, unknown> | null;
      const n = count(s?.count);
      if (s && typeof s.pipeline_stage === "string" && STAGE_NAMES.has(s.pipeline_stage) && n !== null) byId.set(s.pipeline_stage, n);
    }
  }
  const stages = STAGES.filter(([id]) => byId.has(id)).map(([id, name]) => ({ id, name, count: byId.get(id)! }));
  const tasks = Array.isArray(p.tasks) ? p.tasks.slice(0, 20).map(readTask).filter((t): t is Task => t !== null) : [];
  const sources = Array.isArray(d.sources) ? d.sources.slice(0, 30).map(readSource).filter((s): s is Source => s !== null) : [];
  const report = p.latestReport && typeof p.latestReport === "object" ? (p.latestReport as Record<string, unknown>) : null;
  return {
    observedAt: validDate(d.observedAt) ? (d.observedAt as string) : null,
    pendingApprovals: count(d.pendingApprovals),
    stages,
    tasks,
    taskCount: Array.isArray(p.tasks) ? tasks.length : null,
    sources,
    revenue: readRevenue(d.revenue),
    report: {
      state: report && typeof report.status === "string" && REPORT_STATES[report.status] ? REPORT_STATES[report.status] : "No delivery confirmation",
      text: report && typeof report.text === "string" ? report.text.slice(0, 30000) : "No report is available.",
    },
  };
}

/* ── Google: calendar and Gmail (read through the native app) ──── */

export type Meeting = {
  id: string;
  title: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  attendees: number;
  guests?: string[];
  location: string | null;
  link: string | null;
};

export function readMeetings(raw: unknown, now = new Date()): Meeting[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { events?: unknown }).events) ? (raw as { events: unknown[] }).events : [];
  const out: Meeting[] = [];
  for (const item of list.slice(0, 25)) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    if (e.status === "cancelled") continue;
    const startRaw = (e.start ?? {}) as Record<string, unknown>;
    const endRaw = (e.end ?? {}) as Record<string, unknown>;
    const allDay = typeof startRaw.date === "string" && !startRaw.dateTime;
    const start = validDate(allDay ? `${startRaw.date}T00:00:00` : startRaw.dateTime);
    if (!start) continue;
    const end = validDate(allDay ? (typeof endRaw.date === "string" ? `${endRaw.date}T00:00:00` : null) : endRaw.dateTime);
    if (end && end.getTime() < now.getTime()) continue;
    out.push({
      id: str(e.id, 200) ?? String(out.length),
      title: str(e.summary, 200) ?? "Untitled event",
      start,
      end,
      allDay,
      guests: Array.isArray(e.guests) ? e.guests.filter((g): g is string => typeof g === "string" && isEmail(g)).slice(0, 50) : [],
      attendees: Array.isArray(e.attendees) ? Math.min(e.attendees.length, 999) : 0,
      location: str(e.location, 200),
      link: httpsUrl(e.hangoutLink),
    });
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** A meeting worth reading aloud: timed, and with someone else in it. */
export const isMeeting = (m: Meeting) => !m.allDay && m.attendees > 1;

export type Correspondent = { name: string; email: string; domain: string };
export type Thread = {
  id: string;
  subject: string;
  from: Correspondent;
  date: Date | null;
  snippet: string;
  unread: boolean;
  /** You wrote first or wrote in it: a conversation from your outreach. */
  outreach: boolean;
  messages: number;
  /** The newest message is from them, not you. */
  awaitingYou: boolean;
  messageId: string | null;
  references: string | null;
};

const EMAIL = /^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$/;
export const isEmail = (value: string) => EMAIL.test(value);

/** "Ada Lovelace <ada@example.com>" → parts. */
export function parseFrom(value: unknown): Correspondent | null {
  const text = str(value, 320);
  if (!text) return null;
  const angled = /^(.*?)<([^<>\s]+)>\s*$/.exec(text);
  const email = (angled ? angled[2] : text).trim().toLowerCase();
  if (!isEmail(email)) return null;
  const name = (angled ? angled[1] : "").trim().replace(/^"|"$/g, "").trim() || email.split("@")[0];
  return { name: name.slice(0, 120), email, domain: email.split("@")[1] };
}

const MESSAGE_ID = /^<[^<>\s]{3,250}>$/;

export function readThreads(raw: unknown): Thread[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { threads?: unknown }).threads) ? (raw as { threads: unknown[] }).threads : [];
  const out: Thread[] = [];
  for (const item of list.slice(0, 25)) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    const id = str(t.id, 64);
    const from = parseFrom(t.from);
    if (!id || !/^[A-Za-z0-9]+$/.test(id) || !from) continue;
    const messageId = typeof t.messageId === "string" && MESSAGE_ID.test(t.messageId) ? t.messageId : null;
    const references = typeof t.references === "string" && t.references.length <= 4000 && /^(<[^<>\s]{3,250}>\s*)+$/.test(t.references.trim()) ? t.references.trim() : null;
    out.push({
      id,
      subject: str(t.subject, 300) ?? "(no subject)",
      from,
      date: validDate(t.date),
      snippet: str(t.snippet, 400) ?? "",
      unread: t.unread === true,
      outreach: t.outreach === true,
      messages: count(t.messages) ?? 1,
      awaitingYou: t.awaitingYou === true,
      messageId,
      references,
    });
  }
  return out.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
}

/* ── Public feeds ──────────────────────────────────────────────── */

export type Headline = { title: string; url: string; publisher: string; at: Date | null };
export type Update = { kind: string; title: string; body: string; url: string | null; at: Date | null };

export function readNews(raw: unknown): { items: Headline[]; live: boolean } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const items: Headline[] = [];
  for (const item of Array.isArray(r.items) ? r.items.slice(0, 20) : []) {
    const i = (item ?? {}) as Record<string, unknown>;
    const title = str(i.title, 300);
    const url = httpsUrl(i.url);
    if (title && url) items.push({ title, url, publisher: str(i.publisher, 80) ?? "News", at: validDate(i.publishedAt) });
  }
  return { items, live: r.live === true };
}

export function readUpdates(raw: unknown): Update[] {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Update[] = [];
  for (const item of Array.isArray(r.entries) ? r.entries.slice(0, 12) : []) {
    const e = (item ?? {}) as Record<string, unknown>;
    const title = str(e.title, 200);
    if (!title) continue;
    const link = typeof e.url === "string" && e.url.startsWith("/") ? `https://www.noshashi.app${e.url.slice(0, 500)}` : httpsUrl(e.url);
    out.push({ kind: str(e.kind, 20) ?? "note", title, body: str(e.body, 400) ?? "", url: link, at: validDate(e.at) });
  }
  return out;
}
