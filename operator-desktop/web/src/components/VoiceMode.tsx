/*
 * Voice mode: the whole window becomes a conversation with the Operator.
 *
 * It opens when the owner starts talking (the orb, the toolbar mic, the
 * Talk button, or an `operator:voice` event) and when the Operator begins
 * to listen for any other reason. The window behind frosts over; a halo of
 * light circles the orb and swells with the voice; the window's edges glow
 * in the orb's colours while the Operator listens, thinks or speaks. Words
 * appear as they are heard and as they are spoken.
 *
 * It closes on Escape, on Done, by clicking outside the conversation, or by
 * itself a few quiet seconds after the Operator finishes, unless the owner
 * is typing. Every motion is still under Reduce Motion.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useVoice } from "../voice";
import { useStore } from "../store";
import { Orb } from "./Orb";
import { Icon } from "./Icon";
import { TOOL_LABEL } from "./Voice";

export const openVoiceMode = () => window.dispatchEvent(new Event("operator:voice"));

const STATE_LINE = { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking" } as const;
const QUIET_CLOSE_MS = 6000;

export function VoiceMode() {
  const v = useVoice();
  const s = useStore();
  const still = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [typing, setTyping] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const prevState = useRef(v.state);

  const show = useCallback(() => {
    if (!open) returnFocus.current = document.activeElement as HTMLElement | null;
    setOpen(true);
  }, [open]);

  const close = useCallback(() => {
    if (v.state !== "idle") v.stop();
    setOpen(false);
    setTyped("");
    requestAnimationFrame(() => returnFocus.current?.focus?.());
  }, [v]);

  // Open on request; start listening when asked to talk.
  useEffect(() => {
    const talk = () => {
      show();
      if (s.native && v.state === "idle") v.listen();
    };
    window.addEventListener("operator:voice", talk);
    return () => window.removeEventListener("operator:voice", talk);
  }, [show, s.native, v]);

  // Whenever the Operator starts listening, the conversation takes the screen.
  useEffect(() => {
    if (v.state === "listening" && prevState.current !== "listening") show();
    prevState.current = v.state;
  }, [v.state, show]);

  // Back to the desk a few quiet seconds after the Operator finishes.
  useEffect(() => {
    if (!open || v.state !== "idle" || typing || typed) return;
    const t = setTimeout(() => close(), QUIET_CLOSE_MS);
    return () => clearTimeout(t);
  }, [open, v.state, typing, typed, close]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, close]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = typed.trim();
    if (!q) return;
    setTyped("");
    void v.ask(q);
  };

  const busy = v.state !== "idle";
  const level = Math.min(1, v.level * 2.2);
  const line = v.state === "thinking" && v.tool ? `${TOOL_LABEL[v.tool] ?? "Working"}…` : STATE_LINE[v.state];
  const recent = v.log.slice(-3, v.caption ? -1 : undefined);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`voice-mode is-${v.state}`}
          role="dialog"
          aria-modal="true"
          aria-label="Talking with the Operator"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3, ease: [0.4, 0, 0.2, 1] } }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <span className="vm-edge" aria-hidden="true" />
          <span className="vm-edge vm-edge-bloom" aria-hidden="true" />

          <motion.div
            className="vm-stage"
            initial={still ? false : { scale: 0.86, y: 30, opacity: 0, filter: "blur(12px)" }}
            animate={{ scale: 1, y: 0, opacity: 1, filter: "blur(0px)" }}
            exit={still ? { opacity: 0, transition: { duration: 0.15 } } : { scale: 0.94, y: 12, opacity: 0, filter: "blur(8px)", transition: { duration: 0.26, ease: [0.4, 0, 1, 1] } }}
            transition={{ type: "spring", stiffness: 190, damping: 24, mass: 0.9 }}
          >
            <button type="button" className="vm-orb" onClick={() => (busy ? v.stop() : v.listen())} disabled={!s.native} aria-label={busy ? "Stop" : "Talk"}>
              <span className="vm-halo" style={{ "--lvl": level } as React.CSSProperties} aria-hidden="true">
                <i className="vm-halo-ring" />
                <i className="vm-halo-glow" />
                <i className="vm-halo-shine" />
              </span>
              <Orb state={v.state} level={v.level} pulse={v.pulse} size={300} label={`Operator voice: ${STATE_LINE[v.state]}`} />
            </button>

            <div className="vm-state" aria-live="polite">
              <span className="vm-state-dot" aria-hidden="true" />
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={line} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
                  {line}
                </motion.span>
              </AnimatePresence>
            </div>

            <div className="vm-words">
              {recent.length > 0 && (
                <ol className="vm-history">
                  {recent.map((x, i) => (
                    <li key={`${i}-${x.text.slice(0, 12)}`} className={`vm-line vm-${x.from}`}>{x.text}</li>
                  ))}
                </ol>
              )}
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={v.partial ? "partial" : v.caption || "empty"}
                  className={`vm-caption ${v.partial ? "is-partial" : ""}`}
                  initial={still ? false : { opacity: 0, y: 10, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  {v.partial ? (
                    `“${v.partial}”`
                  ) : v.caption ? (
                    v.spoken ? (
                      <>
                        <span>{v.caption.slice(0, v.spoken[1])}</span>
                        <span className="vm-pending">{v.caption.slice(v.spoken[1])}</span>
                      </>
                    ) : (
                      v.caption
                    )
                  ) : s.native ? (
                    "Go ahead, I’m listening."
                  ) : (
                    "Open NOSHASHI Operator for Mac to talk."
                  )}
                </motion.p>
              </AnimatePresence>
              {v.error && <p className="vm-error" role="alert">{v.error}</p>}
            </div>
          </motion.div>

          <motion.form
            className="vm-dock"
            onSubmit={submit}
            initial={still ? false : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}
            transition={{ type: "spring", stiffness: 260, damping: 28, delay: 0.08 }}
          >
            <button type="button" className={`vm-mic ${v.state === "listening" ? "is-live" : ""}`} onClick={() => (busy ? v.stop() : v.listen())} disabled={!s.native} aria-label={busy ? "Stop" : "Talk"}>
              <Icon name={busy ? "stop" : "mic"} />
            </button>
            <label className="visually-hidden" htmlFor="vm-type">Type to the Operator</label>
            <input
              id="vm-type"
              ref={field}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              placeholder="Or type here…"
              autoComplete="off"
              spellCheck={false}
              maxLength={2000}
              disabled={!s.native}
            />
            <button type="submit" className="vm-send" disabled={!typed.trim()} aria-label="Send">
              <Icon name="send" />
            </button>
            <button type="button" className="vm-done" onClick={close}>
              Done <kbd>esc</kbd>
            </button>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
