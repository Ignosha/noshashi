/*
 * What the Operator says out loud.
 *
 * The brief is built only from what was actually read: today's meetings
 * from the calendar, outreach conversations from Gmail, and the review
 * queue from the hosted operator. A source that could not be read is said
 * to be unavailable, never filled in.
 */
import { isMeeting, type Desk, type Meeting, type Thread } from "./model";

export type BriefInput = {
  now: Date;
  meetings: Meeting[] | null;
  threads: Thread[] | null;
  desk: Desk | null;
};

const timeOf = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Good morning." : h < 18 ? "Good afternoon." : "Good evening.";
}

/** The outreach conversations waiting on you, newest first. */
export const awaitingReplies = (threads: Thread[]) => threads.filter((t) => t.outreach && t.awaitingYou);

/** Meetings later today, in order. */
export function meetingsToday(meetings: Meeting[], now: Date): Meeting[] {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return meetings.filter((m) => isMeeting(m) && m.start.getTime() <= end.getTime() && (m.end ?? m.start).getTime() >= now.getTime());
}

export function composeBrief({ now, meetings, threads, desk }: BriefInput): string {
  const parts: string[] = [greeting(now)];

  if (meetings === null) parts.push("Your calendar isn't connected, so I can't read today's meetings.");
  else {
    const today = meetingsToday(meetings, now);
    if (today.length === 0) parts.push("No meetings left on your calendar today.");
    else {
      const first = today[0];
      const soon = first.start.getTime() - now.getTime();
      const when = soon <= 0 ? "now" : soon < 60 * 60_000 ? `in ${Math.max(1, Math.round(soon / 60_000))} minutes` : `at ${timeOf(first.start)}`;
      parts.push(`You have ${plural(today.length, "meeting")} today. Next is ${first.title}, ${when}.`);
      if (today.length > 1) parts.push(`After that: ${today.slice(1, 3).map((m) => `${m.title} at ${timeOf(m.start)}`).join(", and ")}.`);
    }
  }

  if (threads === null) parts.push("Gmail isn't connected, so I can't check outreach replies.");
  else {
    const waiting = awaitingReplies(threads);
    if (waiting.length === 0) parts.push("No outreach replies are waiting on you.");
    else {
      parts.push(`${plural(waiting.length, "outreach reply", "outreach replies")} waiting on you.`);
      for (const t of waiting.slice(0, 3)) parts.push(`${t.from.name}${t.from.domain ? ` at ${t.from.domain}` : ""}: ${t.subject}.`);
      if (waiting.length > 3) parts.push(`And ${plural(waiting.length - 3, "more")}.`);
    }
  }

  if (desk && desk.taskCount !== null && desk.taskCount > 0) {
    parts.push(`${plural(desk.taskCount, "item")} in your review queue.`);
  }
  return parts.join(" ");
}

/** A message read in full: who, when, what, then the body. */
export function readAloud(thread: Thread, body: string): string {
  const when = thread.date ? thread.date.toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" }) : "";
  const text = body.replace(/\r/g, "").replace(/\n{2,}/g, "\n").trim().slice(0, 2500);
  return `From ${thread.from.name}${when ? `, ${when}` : ""}. Subject: ${thread.subject}. ${text || thread.snippet}`;
}
