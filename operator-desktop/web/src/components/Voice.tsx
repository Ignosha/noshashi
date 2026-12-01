/* The voice tile: orb, live caption, and a typed fallback. */
import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Orb } from "./Orb";
import { useVoice } from "../voice";
import { useStore } from "../store";

const STATE_LABEL = { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking" } as const;
export const TOOL_LABEL: Record<string, string> = {
  get_brief: "Building your brief", list_meetings: "Reading your calendar", list_outreach: "Reading outreach in Gmail", read_message: "Opening the message",
  draft_reply: "Writing a draft", pipeline: "Reading the pipeline", review_queue: "Reading the review queue", xrp_news: "Reading the newsroom",
  noshashi_updates: "Reading NOSHASHI updates", ask_noshx: "Asking NOSHX", web_search: "Searching the web", read_webpage: "Reading a web page",
};

/** The caption, with the words the Mac has already spoken brightened. */
function Caption({ text, spoken }: { text: string; spoken: [number, number] | null }) {
  if (!text) return <p className="voice-caption muted">Ask about today, your outreach, your leads, or anything NOSHASHI and NOSHX know.</p>;
  if (!spoken) return <p className="voice-caption">{text}</p>;
  return (
    <p className="voice-caption">
      <span>{text.slice(0, spoken[1])}</span>
      <span className="voice-pending">{text.slice(spoken[1])}</span>
    </p>
  );
}

export function VoicePanel({ compact = false }: { compact?: boolean }) {
  const v = useVoice();
  const { native } = useStore();
  const [typed, setTyped] = useState("");
  const busy = v.state !== "idle";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = typed;
    setTyped("");
    void v.ask(text);
  };
  return (
    <div className={`voice ${compact ? "voice-compact" : ""}`}>
      <div className="voice-stage">
        <span className="orb-wrap">
          <span className={`orb-halo orb-halo-${v.state}`} aria-hidden="true" />
          <button
            type="button"
            className="orb-button"
            onClick={() => (busy ? v.stop() : v.listen())}
            disabled={!native}
            aria-label={busy ? "Stop" : "Speak to the Operator"}
            aria-pressed={v.state === "listening"}
          >
            <Orb state={v.state} level={v.level} pulse={v.pulse} size={compact ? 96 : 188} label={`Operator voice: ${STATE_LABEL[v.state]}`} />
          </button>
        </span>
        <div className="voice-meta">
          <p className="eyebrow">
            <span className={`voice-dot voice-dot-${v.state}`} aria-hidden="true" />
            {v.state === "thinking" && v.tool ? `${TOOL_LABEL[v.tool] ?? "Working"}…` : STATE_LABEL[v.state]}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={v.partial ? "partial" : v.caption} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
              {v.partial ? <p className="voice-caption voice-partial">“{v.partial}”</p> : <Caption text={v.caption} spoken={v.spoken} />}
            </motion.div>
          </AnimatePresence>
          {v.error && <p className="fine state-error" role="alert">{v.error}</p>}
        </div>
      </div>
      <div className="voice-actions">
        <button type="button" className="button primary" onClick={() => void v.brief()} disabled={!native || busy}>
          Brief me <span aria-hidden="true">↗</span>
        </button>
        <button type="button" className="button" onClick={() => (busy ? v.stop() : v.listen())} disabled={!native}>
          {busy ? "Stop" : "Speak"}
        </button>
      </div>
      <AnimatePresence initial={false}>
        {v.approvals.map((a) => (
          <motion.div key={a.id} className="approval" role="alertdialog" aria-labelledby={`approval-${a.id}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ type: "spring", stiffness: 380, damping: 34 }}>
            <p className="eyebrow">Needs your approval</p>
            <p className="approval-title" id={`approval-${a.id}`}>{a.title}</p>
            <p className="fine">{a.detail}</p>
            <div className="approval-actions">
              <button type="button" className="button small" onClick={() => void v.decide(a.id, false)}>Decline</button>
              <button type="button" className="button small primary" onClick={() => void v.decide(a.id, true)}>Approve</button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      <form className="voice-ask" onSubmit={submit}>
        <label htmlFor={compact ? "ask-compact" : "ask"} className="visually-hidden">Ask the Operator or NOSHX</label>
        <input id={compact ? "ask-compact" : "ask"} value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={2000} placeholder="Ask the Operator or NOSHX…" autoComplete="off" spellCheck={false} />
      </form>
    </div>
  );
}
