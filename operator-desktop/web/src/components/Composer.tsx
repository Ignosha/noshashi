/*
 * The composer: where every request starts. Enter asks, Shift-Enter adds a
 * line, ⌘-Enter answers aloud. "/" offers skills and "@" offers sources;
 * a space's context rides along as a removable chip. A bare https link
 * becomes /summarize.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, AtSign, Mic, Slash, Square, X } from "lucide-react";
import { useStore } from "../store";
import { useVoice } from "../voice";
import { SOURCES, expand, forModel, suggest, type Skill, type Source } from "../skills";

type Props = { variant: "hero" | "dock" | "panel"; context?: string | null; onClearContext?: () => void; onSent?: () => void; autoFocus?: boolean; placeholder?: string; initial?: string };

const spring = { type: "spring", stiffness: 520, damping: 38 } as const;

export function Composer({ variant, context, onClearContext, onSent, autoFocus, placeholder, initial }: Props) {
  const v = useVoice();
  const s = useStore();
  const [text, setText] = useState(initial ?? "");
  const [pick, setPick] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const custom = s.prefs.skills;
  const hints = useMemo(() => suggest(text, custom), [text, custom]);
  const count = hints?.items.length ?? 0;
  const source = context ? SOURCES.find((x) => x.key === context) ?? null : null;
  const busy = v.state !== "idle";

  useEffect(() => {
    setPick(0);
  }, [hints?.kind, count]);
  useEffect(() => {
    if (autoFocus) area.current?.focus();
  }, [autoFocus]);
  // Grow with the text, up to eight lines.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, variant === "hero" ? 220 : 180)}px`;
  }, [text, variant]);

  const send = (raw: string, aloud: boolean) => {
    let input = raw.trim();
    if (!input) return;
    if (/^https:\/\/\S+$/i.test(input)) input = `/summarize ${input}`;
    const withContext = source && !input.startsWith("/") && !input.includes(`@${source.key}`) ? `${input} @${source.key}` : input;
    const e = expand(withContext, custom);
    if (e.error) return setNote(e.error);
    setNote(null);
    setText("");
    void v.ask(s.ai.ready ? forModel(e) : e.text, { quiet: !aloud });
    onSent?.();
  };

  const complete = (i: number, run = false, aloud = false) => {
    if (!hints || !hints.items[i]) return;
    if (hints.kind === "skill") {
      const sk = hints.items[i] as Skill;
      if (run && !sk.prompt.includes("{input}")) return send(`/${sk.name}`, aloud);
      setText(`/${sk.name}${sk.prompt.includes("{input}") ? " " : ""}`);
    } else setText(`${text.slice(0, hints.at)}@${(hints.items[i] as Source).key} `);
    area.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (hints && count) {
      if (e.key === "ArrowDown") return e.preventDefault(), setPick((p) => (p + 1) % count);
      if (e.key === "ArrowUp") return e.preventDefault(), setPick((p) => (p - 1 + count) % count);
      if (e.key === "Tab") return e.preventDefault(), complete(pick);
      if (e.key === "Enter" && !e.shiftKey) return e.preventDefault(), complete(pick, true, e.metaKey);
    }
    if (e.key === "Escape" && text) return e.preventDefault(), setText("");
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(text, e.metaKey);
    }
  };

  const insert = (ch: string) => {
    setText((t) => (ch === "/" ? (t.startsWith("/") ? t : `/${t}`) : `${t}${t && !t.endsWith(" ") ? " " : ""}@`));
    area.current?.focus();
  };

  const id = `composer-${variant}`;
  return (
    <div className={`composer composer-${variant} ${focused ? "is-focused" : ""} ${busy ? `is-${v.state}` : ""}`}>
      <span className="composer-ring" aria-hidden="true" />
      <AnimatePresence>
        {hints && count > 0 && (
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
      <label htmlFor={id} className="visually-hidden">Ask the Operator</label>
      <textarea
        ref={area}
        id={id}
        rows={1}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setNote(null);
        }}
        onKeyDown={onKey}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder ?? "Ask anything. / for skills, @ for sources"}
        maxLength={2000}
        spellCheck={false}
        aria-autocomplete="list"
        aria-controls={hints ? `${id}-hints` : undefined}
        aria-activedescendant={hints && count ? `${id}-hint-${pick}` : undefined}
      />
      {note && <p className="composer-note state-error" role="alert">{note}</p>}
      <div className="composer-bar">
        <div className="composer-tools">
          {source && (
            <span className="composer-chip">
              <AtSign size={11} strokeWidth={2} aria-hidden="true" />
              {source.label}
              {onClearContext && (
                <button type="button" onClick={onClearContext} aria-label={`Stop using ${source.label}`}>
                  <X size={11} strokeWidth={2} />
                </button>
              )}
            </span>
          )}
          <button type="button" className="composer-icon" onClick={() => insert("/")} title="Skills" aria-label="Insert a skill">
            <Slash size={14} strokeWidth={1.8} />
          </button>
          <button type="button" className="composer-icon" onClick={() => insert("@")} title="Sources" aria-label="Insert a source">
            <AtSign size={14} strokeWidth={1.8} />
          </button>
        </div>
        <div className="composer-tools">
          <button type="button" className={`composer-icon composer-mic ${v.state === "listening" ? "is-live" : ""}`} onClick={() => (busy ? v.stop() : v.listen())} disabled={!s.native} aria-label={busy ? "Stop" : "Speak"} title={busy ? "Stop" : "Speak"}>
            {busy ? <Square size={12} strokeWidth={2} fill="currentColor" /> : <Mic size={15} strokeWidth={1.8} />}
            {v.state === "listening" && (
              <span className="mic-level" aria-hidden="true">
                {[0.6, 1, 0.75].map((k, i) => (
                  <i key={i} style={{ transform: `scaleY(${0.25 + Math.min(1, v.level * 2.4) * k})` }} />
                ))}
              </span>
            )}
          </button>
          <motion.button type="button" className="composer-send" onClick={() => send(text, false)} disabled={!text.trim()} aria-label="Ask" whileTap={{ scale: 0.92 }}>
            <ArrowUp size={16} strokeWidth={2.2} />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
