/*
 * The voice: listen on the Mac, decide what was asked, answer out loud.
 *
 * Speech in and out are the Mac's own (SFSpeechRecognizer, on-device
 * where the Mac supports it, and AVSpeechSynthesizer). Requests about the
 * day, outreach and leads are answered from the Operator's data; anything
 * else goes to NOSHX Core. A dictated reply becomes a draft on screen,
 * and is saved to Gmail as a draft only when you press Save. Nothing is
 * ever sent.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { call, errorText, onEvent } from "./bridge";
import { awaitingReplies, composeBrief, meetingsToday, readAloud } from "./brief";
import { draftBody, findThread, parseIntent, replySubject } from "./intents";
import type { Thread } from "./model";
import { Budget, describe, NEEDS_APPROVAL, screenRequest, type Activity } from "./guard";
import { formatSearch, htmlToText, runAgent, spoken as toSpeech, systemPrompt, toolSchema, untrusted, type ChatMessage } from "./agent";
import { useStore } from "./store";
import { begin } from "./workers";
import { resolveRole, speakable, type Role, type RoleChoice } from "./team";
/** What the Operator is doing with its voice. */
export type OrbState = "idle" | "listening" | "thinking" | "speaking";
import { play } from "./vendor/bencho-sounds";

export type Draft = { thread: Thread; to: string; subject: string; body: string; saved: boolean; error: string | null; saving: boolean };
export type Approval = { id: number; tool: string; title: string; detail: string };
const APPROVALS: Record<string, { title: string; detail: string; action: "run" | "report" | "billing-sync" }> = {
  run_research_check: { title: "Run one research source check", detail: "The hosted operator reads one approved public source and queues review items. It contacts no one.", action: "run" },
  check_founder_report: { title: "Check the founder report", detail: "Inside its weekday window the hosted operator emails the founder report to you only.", action: "report" },
  refresh_stripe: { title: "Refresh the Stripe reading", detail: "Reads active subscriptions from your Stripe account, read-only.", action: "billing-sync" },
};
export type Exchange = { from: "you" | "operator"; text: string; links?: { label: string; href: string }[] };

type Voice = {
  state: OrbState;
  tool: string | null;
  level: number;
  pulse: number;
  caption: string;
  spoken: [number, number] | null;
  partial: string;
  log: Exchange[];
  draft: Draft | null;
  approvals: Approval[];
  activity: Activity[];
  decide: (id: number, approve: boolean) => Promise<void>;
  error: string | null;
  listen: () => void;
  stop: () => void;
  /** `role` picks a specialist; "auto" or none lets the request decide. */
  ask: (text: string, opts?: { role?: RoleChoice }) => Promise<void>;
  /** The specialist answering now, while the Operator thinks or speaks. */
  role: Role | null;
  brief: () => Promise<void>;
  readThread: (t: Thread) => Promise<void>;
  startDraft: (t: Thread, body?: string) => void;
  editDraft: (patch: Partial<Pick<Draft, "subject" | "body">>) => void;
  saveDraft: () => Promise<void>;
  closeDraft: () => void;
};

const Ctx = createContext<Voice | null>(null);
export const useVoice = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("VoiceProvider missing");
  return v;
};

// NOSHX Core is bundled in, but only loaded the first time it is needed.
let noshx: Promise<typeof import("@/site/noshx-web")> | null = null;
const loadNoshx = () => (noshx ??= import("@/site/noshx-web"));

export function VoiceProvider({ children, handlesBrief = false }: { children: ReactNode; handlesBrief?: boolean }) {
  const store = useStore();
  const [state, setState] = useState<OrbState>("idle");
  const [level, setLevel] = useState(0);
  const [pulse, setPulse] = useState(0);
  const [caption, setCaption] = useState("");
  const [spoken, setSpoken] = useState<[number, number] | null>(null);
  const [partial, setPartial] = useState("");
  const [log, setLog] = useState<Exchange[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const storeRef = useRef(store);
  storeRef.current = store;
  // The conversation with the AI, kept short so free tiers stay fast.
  const history = useRef<ChatMessage[]>([]);
  const [tool, setTool] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const approvalSeq = useRef(0);
  const budget = useRef(new Budget());
  const logActivity = useCallback((tool: string, detail: string, outcome: Activity["outcome"]) => {
    setActivity((a) => [{ at: new Date(), tool, detail, outcome }, ...a].slice(0, 60));
  }, []);
  const sound = useCallback((name: Parameters<typeof play>[0]) => {
    if (storeRef.current.prefs.sounds) {
      try {
        play(name, { volume: 0.7 });
      } catch {
        /* audio unavailable */
      }
    }
  }, []);

  const say = useCallback(async (text: string, links?: Exchange["links"], speech?: string) => {
    setLog((l) => [...l.slice(-30), { from: "operator", text, links }]);
    setCaption(text);
    setSpoken(null);
    if (!storeRef.current.native) return setState("idle");
    setState("speaking");
    try {
      await call("speak", { text: (speech ?? text).slice(0, 4000) });
    } catch (e) {
      setError(errorText(e));
      setState("idle");
    }
  }, []);

  const stop = useCallback(() => {
    void call("speak-stop").catch(() => undefined);
    void call("listen-stop").catch(() => undefined);
    setState("idle");
    setPartial("");
    setLevel(0);
  }, []);

  const brief = useCallback(async () => {
    setState("thinking");
    const s = storeRef.current;
    const [meetings, threads] = s.google?.connected ? await Promise.all([s.loadMeetings(), s.loadThreads()]) : [null, null];
    await say(composeBrief({ now: new Date(), meetings, threads, desk: s.desk }));
  }, [say]);

  const readThread = useCallback(
    async (t: Thread) => {
      setState("thinking");
      try {
        const msg = (await call("gmail-message", { id: t.id })) as { body?: unknown };
        await say(readAloud(t, typeof msg?.body === "string" ? msg.body.slice(0, 20000) : ""));
      } catch (e) {
        await say(`I couldn't open that message. ${errorText(e)}`);
      }
    },
    [say]
  );

  const startDraftRef = useRef<(t: Thread, body?: string) => void>(() => undefined);
  const startDraft = useCallback((t: Thread, body = "") => {
    const first = t.from.name.split(/\s+/)[0] ?? "";
    setDraft({ thread: t, to: t.from.email, subject: replySubject(t.subject), body: body ? draftBody(body, first) : first ? `Hi ${first},\n\n` : "", saved: false, error: null, saving: false });
  }, []);
  startDraftRef.current = startDraft;

  const runToolInner = useCallback(
    async (name: string, args: Record<string, unknown>): Promise<string> => {
      const s = storeRef.current;
      const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 2000) : "");
      const needGoogle = () => (s.google?.connected ? null : "Google is not connected, so the calendar and Gmail can't be read.");
      switch (name) {
        case "get_brief": {
          const [meetings, threads] = s.google?.connected ? await Promise.all([s.loadMeetings(), s.loadThreads()]) : [null, null];
          return untrusted("brief built from calendar and Gmail", composeBrief({ now: new Date(), meetings, threads, desk: s.desk }));
        }
        case "list_meetings": {
          const missing = needGoogle();
          if (missing) return missing;
          const ms = (await s.loadMeetings()) ?? [];
          if (!ms.length) return "No events today or tomorrow.";
          return untrusted("Google Calendar", ms.slice(0, 15).map((m) => `${m.start.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}${m.allDay ? " (all day)" : ""} — ${m.title}; ${m.attendees} attendees${m.location ? `; ${m.location}` : ""}`).join("\n"));
        }
        case "list_outreach": {
          const missing = needGoogle();
          if (missing) return missing;
          let ts = ((await s.loadThreads()) ?? []).filter((t) => t.outreach);
          if (args.only_waiting === true) ts = ts.filter((t) => t.awaitingYou);
          if (!ts.length) return "No matching outreach conversations in the last 14 days.";
          return untrusted("Gmail", ts.slice(0, 15).map((t) => `${t.from.name} <${t.from.email}> — "${t.subject}" — ${t.awaitingYou ? "awaiting the owner's reply" : "owner replied last"} — ${t.date?.toLocaleDateString() ?? ""} — ${t.snippet}`).join("\n"));
        }
        case "read_message": {
          const missing = needGoogle();
          if (missing) return missing;
          const t = findThread(s.threads.value ?? (await s.loadThreads()) ?? [], str(args.who));
          if (!t) return `No outreach conversation matches "${str(args.who)}".`;
          const msg = (await call("gmail-message", { id: t.id })) as { body?: unknown };
          return untrusted(`Gmail message from ${t.from.email}`, readAloud(t, typeof msg?.body === "string" ? msg.body.slice(0, 20000) : ""));
        }
        case "draft_reply": {
          const t = findThread(s.threads.value ?? [], str(args.who));
          if (!t) return `No outreach conversation matches "${str(args.who)}", so no draft was made.`;
          startDraftRef.current(t, str(args.body).slice(0, 8000));
          return `A reply draft to ${t.from.name} <${t.from.email}> is on screen for the owner to review. It has not been saved or sent.`;
        }
        case "pipeline": {
          const st = s.desk?.stages ?? [];
          return st.length ? st.map((x) => `${x.name}: ${x.count}`).join("\n") : "The hosted operator's pipeline is not loaded (not connected).";
        }
        case "review_queue": {
          const tasks = s.desk?.tasks ?? [];
          return tasks.length ? untrusted("hosted operator review queue", tasks.map((t) => `${t.kindLabel}: ${t.title}${t.host ? ` (${t.host})` : ""}`).join("\n")) : "No open review items, or the hosted operator is not connected.";
        }
        case "xrp_news": {
          const items = s.news.value?.items ?? [];
          return items.length ? untrusted("NOSHASHI newsroom", items.slice(0, 10).map((h) => `${h.publisher}, ${h.at?.toLocaleString() ?? ""}: ${h.title} ${h.url}`).join("\n")) : "No headlines available right now.";
        }
        case "noshashi_updates": {
          const u = s.updates.value ?? [];
          return u.length ? u.slice(0, 6).map((x) => `${x.at?.toLocaleDateString() ?? ""} ${x.kind}: ${x.title}. ${x.body}`).join("\n") : "No updates available right now.";
        }
        case "ask_noshx": {
          const { ask: noshxAsk } = await loadNoshx();
          const a = await noshxAsk(str(args.question));
          return untrusted("NOSHX Core", a.text);
        }
        case "web_search": {
          const q = str(args.query).slice(0, 200);
          if (!q) return "Empty query.";
          return untrusted(`web search: ${q}`, formatSearch(await call("web-search", { query: q })));
        }
        case "read_webpage": {
          const url = str(args.url);
          const page = (await call("web-read", { url })) as { html?: unknown; url?: unknown };
          return untrusted(`web page ${typeof page?.url === "string" ? page.url : url}`, htmlToText(typeof page?.html === "string" ? page.html : ""));
        }
      }
      return "Unknown tool.";
    },
    []
  );

  /** Every tool call passes here: budget, approval, activity log. */
  const runTool = useCallback(
    async (name: string, args: Record<string, unknown>): Promise<string> => {
      const detail = describe(name, args);
      if (!budget.current.take(name)) {
        logActivity(name, detail, "blocked");
        return `Limit reached: ${name} cannot be used again for this request.`;
      }
      if (NEEDS_APPROVAL.has(name)) {
        const a = APPROVALS[name];
        setApprovals((list) => (list.some((x) => x.tool === name) ? list : [...list, { id: ++approvalSeq.current, tool: name, title: a.title, detail: a.detail }]));
        logActivity(name, "", "asked");
        return `Approval requested from the owner on screen: "${a.title}". It has not run. Tell the owner it is waiting for their approval.`;
      }
      try {
        const out = await runToolInner(name, args);
        logActivity(name, detail, "done");
        return out;
      } catch (e) {
        logActivity(name, detail, "failed");
        throw e;
      }
    },
    [logActivity, runToolInner]
  );

  const decide = useCallback(
    async (id: number, approve: boolean) => {
      const item = approvals.find((a) => a.id === id);
      if (!item) return;
      setApprovals((list) => list.filter((a) => a.id !== id));
      if (!approve) return logActivity(item.tool, "", "declined");
      logActivity(item.tool, "", "approved");
      try {
        await call(APPROVALS[item.tool].action, {}, 60000);
        sound("landed");
        await say(`Done: ${item.title.toLowerCase()}. Check the desk below for what it found.`);
        if ((window as unknown as { operatorRefreshDesk?: () => void }).operatorRefreshDesk) (window as unknown as { operatorRefreshDesk: () => void }).operatorRefreshDesk();
      } catch (e) {
        logActivity(item.tool, "", "failed");
        await say(`That didn't complete. ${errorText(e)}`);
      }
    },
    [approvals, logActivity, say, sound]
  );

  const think = useCallback(
    async (text: string, role: Role) => {
      const s = storeRef.current;
      const finish = begin(role === "operator" ? "auto" : role);
      setState("thinking");
      setRole(role === "operator" ? null : role);
      budget.current = new Budget();
      const base: ChatMessage[] = [{ role: "system", content: systemPrompt(new Date(), role) }, ...history.current.slice(-12), { role: "user", content: text }];
      try {
        const { text: answer, messages } = await runAgent(
          base,
          (messages) => call("ai-chat", { provider: s.ai.provider, model: s.ai.model, messages, tools: toolSchema() }, 90000),
          runTool,
          (name) => setTool(name)
        );
        // Keep only user and final assistant turns in the running history.
        history.current = [...history.current, { role: "user" as const, content: text }, { role: "assistant" as const, content: answer }].slice(-12);
        finish(true);
        void messages;
        setTool(null);
        if (role === "operator") await say(toSpeech(answer));
        else await say(answer.trim(), undefined, speakable(answer));
        setRole(null);
      } catch (e) {
        finish(false);
        setTool(null);
        setRole(null);
        await say(errorText(e));
      }
    },
    [runTool, say]
  );

  const ask = useCallback(
    async (input: string, opts?: { role?: RoleChoice }) => {
      const text = input.trim();
      if (!text) return;
      setError(null);
      setLog((l) => [...l.slice(-30), { from: "you", text }]);
      const intent = parseIntent(text);
      const s = storeRef.current;
      if (intent.kind === "stop") return stop();
      const refusal = screenRequest(text);
      if (refusal) {
        logActivity("request", refusal.category, "blocked");
        return say(refusal.reason);
      }
      if (s.ai.ready) return think(text, resolveRole(opts?.role, text));
      const threads = s.threads.value ?? [];
      switch (intent.kind) {
        case "brief":
          return brief();
        case "meetings": {
          if (!s.google?.connected) return say("Connect your Google account to read your calendar.");
          const today = meetingsToday((await s.loadMeetings()) ?? [], new Date());
          return say(today.length ? today.slice(0, 4).map((m) => `${m.title} at ${m.start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`).join(". ") + "." : "No meetings left today.");
        }
        case "replies": {
          if (!s.google?.connected) return say("Connect Gmail to check outreach replies.");
          const waiting = awaitingReplies((await s.loadThreads()) ?? []);
          return say(waiting.length ? `${waiting.length} waiting on you. ` + waiting.slice(0, 4).map((t) => `${t.from.name}: ${t.subject}`).join(". ") + "." : "No outreach replies are waiting on you.");
        }
        case "leads": {
          const stages = s.desk?.stages ?? [];
          if (!stages.length) return say("The pipeline isn't loaded. Connect the hosted operator to read it.");
          return say("Your pipeline: " + stages.filter((x) => x.count > 0).map((x) => `${x.count} ${x.name.toLowerCase()}`).join(", ") + ".");
        }
        case "news": {
          const items = s.news.value?.items ?? [];
          if (!items.length) return say("No headlines are available right now.");
          return say("Latest XRP headlines. " + items.slice(0, 3).map((h) => `${h.publisher}: ${h.title}`).join(". ") + ".", items.slice(0, 3).map((h) => ({ label: h.publisher, href: h.url })));
        }
        case "updates": {
          const u = s.updates.value?.[0];
          return say(u ? `Latest NOSHASHI update: ${u.title}. ${u.body}` : "No NOSHASHI updates are available right now.");
        }
        case "read": {
          const t = findThread(threads, intent.who);
          return t ? readThread(t) : say(`I couldn't find a conversation with ${intent.who} in your recent outreach.`);
        }
        case "draft": {
          const t = findThread(threads, intent.who);
          if (!t) return say(`I couldn't find a conversation with ${intent.who} to reply to.`);
          startDraft(t, intent.body);
          return say(`I've written a reply to ${t.from.name}. Check it on screen, then save it as a Gmail draft. I won't send it.`);
        }
        case "noshx": {
          setState("thinking");
          try {
            const { ask: noshxAsk } = await loadNoshx();
            const answer = await noshxAsk(intent.question);
            return say(answer.text.slice(0, 1500), answer.links.slice(0, 4));
          } catch {
            return say("NOSHX couldn't answer that right now.");
          }
        }
      }
    },
    [brief, logActivity, readThread, say, startDraft, stop, think]
  );

  const listen = useCallback(() => {
    setError(null);
    setPartial("");
    sound("perk");
    void call("listen-start").catch((e) => {
      setError(errorText(e));
      setState("idle");
    });
    setState("listening");
  }, [sound]);

  const saveDraft = useCallback(async () => {
    const d = draft;
    if (!d || d.saving) return;
    setDraft({ ...d, saving: true, error: null });
    try {
      await call("gmail-draft", { threadId: d.thread.id, to: d.to, subject: d.subject, body: d.body.slice(0, 10000), inReplyTo: d.thread.messageId, references: d.thread.references });
      setDraft({ ...d, saving: false, saved: true });
      sound("landed");
    } catch (e) {
      setDraft({ ...d, saving: false, error: errorText(e) });
    }
  }, [draft, sound]);

  // Native events: speech progress, the microphone, a brief that is due.
  const askRef = useRef(ask);
  askRef.current = ask;
  const briefRef = useRef(brief);
  briefRef.current = brief;
  useEffect(
    () =>
      onEvent((e) => {
        if (e.type === "speech") {
          if (e.state === "word") {
            setPulse((p) => p + 1);
            if (typeof e.location === "number" && typeof e.length === "number") setSpoken([e.location, e.location + e.length]);
          } else if (e.state === "end" || e.state === "cancel") {
            setState((s) => (s === "speaking" ? "idle" : s));
            setSpoken(null);
          }
        } else if (e.type === "level") setLevel(e.value);
        else if (e.type === "listen") {
          if (e.state === "partial" && e.transcript) setPartial(e.transcript);
          else if (e.state === "final") {
            setPartial("");
            setLevel(0);
            sound("tick");
            if (e.transcript?.trim()) void askRef.current(e.transcript);
            else setState("idle");
          } else if (e.state === "error") {
            setError(errorText(new Error(e.error ?? "speech_unavailable")));
            setState("idle");
          } else if (e.state === "end") setState((s) => (s === "listening" ? "idle" : s));
        } else if (e.type === "brief-due" && handlesBrief) {
          void briefRef.current().finally(() => void call("brief-done").catch(() => undefined));
        }
      }),
    [handlesBrief, sound]
  );

  const value = useMemo<Voice>(
    () => ({
      state, tool, role, level, pulse, caption, spoken, partial, log, draft, approvals, activity, decide, error, listen, stop, ask, brief, readThread, startDraft,
      editDraft: (patch) => setDraft((d) => (d ? { ...d, ...patch, saved: false } : d)),
      saveDraft,
      closeDraft: () => setDraft(null),
    }),
    [state, tool, role, level, pulse, caption, spoken, partial, log, draft, approvals, activity, decide, error, listen, stop, ask, brief, readThread, startDraft, saveDraft]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
