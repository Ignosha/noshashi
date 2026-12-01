/*
 * What a spoken or typed request means.
 *
 * The Operator handles its own requests (brief, meetings, replies, leads,
 * news, reading or drafting a reply) from the data it already has. Any
 * other question goes to NOSHX, which answers from NOSHASHI's pages and
 * the live ledger. A reply is only ever saved as a Gmail draft: nothing
 * here sends mail.
 */
import type { Thread } from "./model";

export type Intent =
  | { kind: "brief" }
  | { kind: "meetings" }
  | { kind: "replies" }
  | { kind: "leads" }
  | { kind: "news" }
  | { kind: "updates" }
  | { kind: "read"; who: string }
  | { kind: "draft"; who: string; body: string }
  | { kind: "stop" }
  | { kind: "noshx"; question: string };

const clean = (text: string) => text.replace(/\s+/g, " ").trim();

export function parseIntent(input: string): Intent {
  const text = clean(input).slice(0, 2000);
  const lower = text.toLowerCase().replace(/[.!?]+$/, "");
  if (!lower) return { kind: "brief" };
  if (/^(stop|cancel|quiet|be quiet|never ?mind|shut up)$/.test(lower)) return { kind: "stop" };

  // "reply to Ada saying we can do Thursday" / "draft a reply to ada: ..."
  const draft = /^(?:draft|write|reply|respond)(?: a)?(?: reply| response)? to ([^:,]+?)(?:\s*[:,]\s*|\s+(?:saying|that|with)\s+)(.+)$/i.exec(text);
  if (draft) return { kind: "draft", who: draft[1].trim(), body: draft[2].trim() };

  const read = /^(?:read|open|play)(?: me)?(?: the)?(?: (?:latest|last|new))?(?: (?:message|email|reply))?(?: from)? (.+)$/i.exec(text);
  if (read && !/^(my )?(brief|briefing|news|updates|meetings|replies|inbox)$/i.test(read[1])) return { kind: "read", who: read[1].trim() };

  if (/\b(brief|briefing|catch me up|what did i miss|what'?s (new|up|happening)|good (morning|afternoon|evening))\b/.test(lower)) return { kind: "brief" };
  if (/\b(meeting|meetings|calendar|schedule|agenda|call today|calls today)\b/.test(lower)) return { kind: "meetings" };
  if (/\b(replies|reply|inbox|emails?|messages?|outreach|who (wrote|replied))\b/.test(lower)) return { kind: "replies" };
  if (/\b(leads?|pipeline|prospects?|leads ledger|funnel)\b/.test(lower)) return { kind: "leads" };
  if (/\b(news|headlines?|xrp (news|price))\b/.test(lower)) return { kind: "news" };
  if (/\b(updates?|release|releases|changelog|noshashi status)\b/.test(lower)) return { kind: "updates" };
  return { kind: "noshx", question: text };
}

/** The outreach thread a spoken name points at: by name, email or company domain. */
export function findThread(threads: Thread[], who: string): Thread | null {
  const q = who.toLowerCase().replace(/^(the )?(message|email|reply) from /, "").trim();
  if (!q) return null;
  const words = q.split(/\s+/).filter((w) => w.length > 1);
  const score = (t: Thread) => {
    const hay = `${t.from.name} ${t.from.email} ${t.from.domain}`.toLowerCase();
    if (t.from.email === q) return 100;
    if (hay.includes(q)) return 50;
    return words.filter((w) => hay.includes(w)).length * 10;
  };
  let best: Thread | null = null;
  let bestScore = 0;
  for (const t of threads) {
    const s = score(t) + (t.awaitingYou ? 1 : 0);
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return bestScore >= 10 ? best : null;
}

/** A dictated reply, tidied into an email body. Never invents words. */
export function draftBody(dictated: string, firstName: string): string {
  let body = clean(dictated).slice(0, 8000);
  if (!body) return "";
  body = body.charAt(0).toUpperCase() + body.slice(1);
  if (!/[.!?]$/.test(body)) body += ".";
  const greeting = firstName ? `Hi ${firstName},\n\n` : "";
  return `${greeting}${body}\n`;
}

export const replySubject = (subject: string) => (/^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`).slice(0, 300);
