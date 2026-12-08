import { CloudPreview } from "@/components/noshx/CloudPreview";
/*
 * The conversation and the composer: the Operator's one place to ask.
 *
 * The conversation is the Operator's ring of light and what it is saying,
 * captions brightening word by word as the Mac speaks. The composer glows
 * from its edges while the voice is live (VoiceFx.tsx). The composer sits beneath it, as in Codex
 * or Dia: a growing field, quick asks that each route to a real intent in
 * intents.ts, the model that will answer, and a microphone.
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {expand,forModel,suggest,type Skill,type Source} from "../skills";
import { Icon } from "./Icon";
import { useVoice } from "../voice";
import { useStore } from "../store";
import { PROVIDERS } from "../agent";
import { ROLE_CHOICES, TEAM, isRoleChoice, type RoleChoice } from "../team";
import { Glow, Ring } from "./VoiceFx";

const STATE_LABEL = { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking" } as const;
export const TOOL_LABEL: Record<string, string> = {
  get_brief: "Building your brief", list_meetings: "Reading your calendar", list_outreach: "Reading outreach in Gmail", read_message: "Opening the message",
  draft_reply: "Writing a draft", pipeline: "Reading the pipeline", review_queue: "Reading the review queue", xrp_news: "Reading the newsroom",
  noshashi_updates: "Reading NOSHASHI updates", ask_noshx: "Asking NOSHX", web_search: "Searching the web", read_webpage: "Reading a web page",
};

/** Quick asks. Each phrase is one intents.ts recognises, so it works with no model set. */
const QUICK: { label: string; ask: string | null }[] = [
  { label: "Brief me", ask: null },
  { label: "Meetings today", ask: "What meetings do I have today?" },
  { label: "Who replied?", ask: "Who replied to my outreach?" },
  { label: "Pipeline", ask: "How is the pipeline?" },
  { label: "XRP headlines", ask: "Latest XRP headlines" },
  { label: "NOSHASHI updates", ask: "Latest NOSHASHI updates" },
];

const spring = { type: "spring", stiffness: 380, damping: 32 } as const;

/** The caption, with the words the Mac has already spoken brightened. */
function Caption({ text, spoken }: { text: string; spoken: [number, number] | null }) {
  if (!text) return <p className="caption caption-empty">Ask about today, your outreach, your leads, or anything NOSHASHI and NOSHX know.</p>;
  if (!spoken) return <p className="caption">{text}</p>;
  return (
    <p className="caption">
      <span>{text.slice(0, spoken[1])}</span>
      <span className="caption-pending">{text.slice(spoken[1])}</span>
    </p>
  );
}

/** What the Operator is doing while it thinks, and who on the team is doing it. */
function thinkingLabel(v: ReturnType<typeof useVoice>) {
  const who = v.role ? `${TEAM[v.role].label} · ` : "";
  return `${who}${v.tool ? TOOL_LABEL[v.tool] ?? "Working" : "Thinking"}…`;
}

function StateLine() {
  const v = useVoice();
  const label = v.state === "thinking" ? thinkingLabel(v) : STATE_LABEL[v.state];
  return (
    <p className={`state-line is-${v.state}`}>
      <span className="state-dot" aria-hidden="true" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={label} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={{ duration: 0.16 }}>
          {label}
        </motion.span>
      </AnimatePresence>
    </p>
  );
}

/** Requests the agent will not carry out without the owner. */
function Approvals() {
  const v = useVoice();
  return (
    <AnimatePresence initial={false}>
      {v.approvals.map((a) => (
        <motion.div key={a.id} className="approval" role="alertdialog" aria-labelledby={`approval-${a.id}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring}>
          <div className="approval-body">
            <Icon name="shield" className="approval-icon" />
            <div>
              <p className="approval-title" id={`approval-${a.id}`}>{a.title}</p>
              <p className="fine">{a.detail}</p>
            </div>
          </div>
          <div className="approval-actions">
            <button type="button" className="button small" onClick={() => void v.decide(a.id, false)}>Decline</button>
            <button type="button" className="button small primary" onClick={() => void v.decide(a.id, true)}>Approve</button>
          </div>
        </motion.div>
      ))}
    </AnimatePresence>
  );
}

export function Conversation({ compact = false }: { compact?: boolean }) {
  const v = useVoice();
  const { native } = useStore();
  const busy = v.state !== "idle";
  return (
    <div className={`convo ${compact ? "convo-compact" : ""}`}>
      <button
        type="button"
        className="orb-button"
        onClick={() => (busy ? v.stop() : v.listen())}
        disabled={!native}
        aria-label={busy ? "Stop" : "Speak to the Operator"}
        aria-pressed={v.state === "listening"}
      >
        <Ring size={compact ? 72 : 128} />
      </button>
      <div className="convo-text">
        {v.state !== "thinking" && <StateLine />}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={v.partial ? "partial" : v.state === "thinking" ? "thinking" : v.caption} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={spring}>
            {v.partial ? (
              <p className="caption caption-partial">“{v.partial}”</p>
            ) : v.state === "thinking" ? (
              <p className="caption caption-thinking" role="status"><span className="shimmer">{thinkingLabel(v)}</span></p>
            ) : (
              <Caption text={v.caption} spoken={v.spoken} />
            )}
          </motion.div>
        </AnimatePresence>
        {v.error && <p className="fine state-error" role="alert">{v.error}</p>}
      </div>
    </div>
  );
}

export function Composer({ compact = false }: { compact?: boolean }) {
  const v = useVoice();
  const s = useStore();
  const [text, setText] = useState("");
  const [role, setRole] = useState<RoleChoice>("auto");
  const [pick,setPick] = useState(0);
  const [note,setNote] = useState("");
  const hints = suggest(text,s.prefs.skills);
  const id = compact ? "quick-skill" : "desk-skill";
  const complete = (i: number) => {
    if(!hints?.items[i]) return;
    setText(hints.kind==="skill" ? "/"+hints.items[i].name+" " : text.slice(0,hints.at)+"@"+hints.items[i].key+" ");
    field.current?.focus();
  };
  const field = useRef<HTMLTextAreaElement>(null);
  const busy = v.state !== "idle";
  const model = s.ai.ready && s.ai.provider ? `${PROVIDERS[s.ai.provider].label} · ${s.ai.model}` : "NOSHX Core";

  // Grow with the text, to six lines, then scroll: the Codex composer's manner.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, compact ? 96 : 140)}px`;
  }, [text, compact]);

  // The palette hands questions to the composer's owner through this event.
  useEffect(() => {
    if (compact) return;
    const focus = () => field.current?.focus();
    window.addEventListener("operator:focus-composer", focus);
    return () => window.removeEventListener("operator:focus-composer", focus);
  }, [compact]);

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const q = text.trim();
    if (!q || !s.native) return;
    setText("");
    const expanded=expand(q,s.prefs.skills);
    if(expanded.error){setText(q);setNote(expanded.error);return;}
    setNote("");
    void v.ask(s.ai.ready ? forModel(expanded) : expanded.text, {role});
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if(hints?.items.length && ["ArrowDown","ArrowUp","Tab"].includes(e.key)){
      e.preventDefault();
      if(e.key==="Tab") complete(pick%hints.items.length);
      else setPick((pick+(e.key==="ArrowDown"?1:-1)+hints.items.length)%hints.items.length);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e as unknown as FormEvent);
  };

  return (
    <Glow className="composer-glow">
    <form className={`composer ${compact ? "composer-compact" : ""}`} onSubmit={send}>
      <label htmlFor={compact ? "ask-compact" : "ask"} className="visually-hidden">Ask the Operator or NOSHX</label>
      {note && <p role="alert">{note}</p>}
      <AnimatePresence>
        {hints && hints.items.length > 0 && (
          <motion.ul
            className="composer-hints"
            id={`${id}-hints`}
            role="listbox"
            aria-label={hints.kind === "skill" ? "Skills" : "Sources"}
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={spring}
          >
            {hints.items.map((item, i) => {
              const sk = item as Skill;
              const key = hints.kind === "skill" ? `/${sk.name}` : `@${(item as Source).key}`;
              const detail = hints.kind === "skill" ? sk.hint ?? sk.prompt : (item as Source).label;
              return (
                <li key={key} id={`${id}-hint-${i}`} role="option" aria-selected={i === pick} className={i === pick ? "is-picked" : ""} onMouseEnter={() => setPick(i)} onMouseDown={(e) => { e.preventDefault(); complete(i); }}>
                  {i === pick && <motion.span layoutId={`${id}-pick`} className="composer-pick" transition={spring} />}
                  <span className="composer-hint-key">{key}</span>
                  <span className="composer-hint-detail">{detail}</span>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
      <textarea
        id={compact ? "ask-compact" : "ask"}
        ref={field}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        maxLength={2000}
        placeholder={s.native ? "Ask the Operator or NOSHX…" : "Open NOSHASHI Operator for Mac to ask"}
        autoComplete="off"
        spellCheck={false}
        disabled={!s.native}
      />
      {!compact && (
        <div className="quick" role="group" aria-label="Quick asks">
          {QUICK.map((q) => (
            <button key={q.label} type="button" className="chip" disabled={!s.native || busy} onClick={() => void (q.ask ? v.ask(q.ask) : v.brief())}>
              {q.ask === null && <Icon name="sparkle" />}
              {q.label}
            </button>
          ))}
        </div>
      )}
      <div className="composer-bar">
        <span className="model-chip" title="The model that answers. Change it in Voice & accounts.">
          <Icon name="sparkle" />
          <span>{model}</span>
        </span>
        {s.ai.ready && (
          <label className="team-select" title="Who answers: Auto picks a specialist from what you ask">
            <span className="visually-hidden">Who answers</span>
            <select value={role} onChange={(e) => isRoleChoice(e.target.value) && setRole(e.target.value)}>
              {ROLE_CHOICES.map((r) => <option key={r} value={r}>{r === "auto" ? "Team · Auto" : TEAM[r].label}</option>)}
            </select>
          </label>
        )}
        <span className="composer-hint" aria-hidden="true">Return to send · Shift-Return for a new line</span>
        <button type="button" className={`round-button ${v.state === "listening" ? "is-live" : ""}`} onClick={() => (busy ? v.stop() : v.listen())} disabled={!s.native} aria-label={busy ? "Stop" : "Speak instead"} title={busy ? "Stop" : "Speak instead"}>
          <Icon name={busy ? "stop" : "mic"} />
        </button>
        <button type="submit" className="round-button send" disabled={!s.native || !text.trim()} aria-label="Send">
          <Icon name="send" />
        </button>
      </div>
    </form>
    </Glow>
  );
}

/** The menu bar's compact form: conversation, approvals, composer. */
export function VoicePanel({ compact = false }: { compact?: boolean }) {
  return (
    <div className="voice">
      <Conversation compact={compact} />
      <Approvals />
      <Composer compact={compact} />
      <CloudPreview />
    </div>
  );
}

export { Approvals };
