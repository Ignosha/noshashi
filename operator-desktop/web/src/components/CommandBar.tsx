/*
 * The command bar (⌘K or ⌘L): one field for everything, the way an AI
 * browser's address bar works. Type a question and the answer appears in
 * the thread below; "/" runs a saved skill; "@" points the Operator at one
 * of its sources; a bare https link is summarised. ⌘↵ answers aloud.
 * The thread is this session's conversation with the Operator.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { call } from "../bridge";
import { useStore } from "../store";
import { useVoice } from "../voice";
import { BUILT_IN_SKILLS, MAX_SKILL_PROMPT, expand, forModel, skillProblem, suggest, type Skill } from "../skills";
import { Orb } from "./Orb";
import { TOOL_LABEL } from "./Voice";

export const OPEN_COMMAND = "operator-command";
export const openCommandBar = () => window.dispatchEvent(new Event(OPEN_COMMAND));

const spring = { type: "spring", stiffness: 420, damping: 34 } as const;
const STARTERS = ["/brief", "/triage", "@calendar what is next?", "/research XRPL stablecoin issuers", "@leads how many are in review?"];

function SkillForm({ onDone }: { onDone: () => void }) {
  const s = useStore();
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim().replace(/^\//, "").toLowerCase();
    const why = skillProblem(n, prompt.trim(), s.prefs.skills);
    if (why) return setProblem(why);
    void s.setPrefs({ skills: [...s.prefs.skills, { name: n, prompt: prompt.trim() }] });
    onDone();
  };
  return (
    <form className="cmd-skill-form" onSubmit={save}>
      <p className="eyebrow">New skill · saved on this Mac</p>
      <div className="cmd-skill-row">
        <label className="visually-hidden" htmlFor="skill-name">Skill name</label>
        <span className="cmd-slash" aria-hidden="true">/</span>
        <input id="skill-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="weekly" maxLength={25} autoComplete="off" spellCheck={false} />
      </div>
      <label className="visually-hidden" htmlFor="skill-prompt">What it asks</label>
      <textarea id="skill-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={MAX_SKILL_PROMPT} placeholder="Summarise my week: meetings held, replies sent, leads that moved. Use {input} for words typed after the name." />
      {problem && <p className="fine state-error" role="alert">{problem}</p>}
      <div className="cmd-skill-actions">
        <button type="button" className="text-button" onClick={onDone}>Cancel</button>
        <button type="submit" className="button small primary">Save skill</button>
      </div>
    </form>
  );
}

function Thread() {
  const v = useVoice();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [v.log.length, v.state]);
  return (
    <div className="cmd-thread" aria-live="polite">
      {v.log.map((x, i) => (
        <motion.div key={i} className={`cmd-msg cmd-${x.from}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          {x.from === "you" ? <p>{x.text}</p> : <p className="cmd-answer">{x.text}</p>}
          {x.links && x.links.length > 0 && (
            <p className="cmd-links">
              {x.links.map((l) => (
                <button key={l.href} type="button" className="text-button" onClick={() => void call("open-link", { url: l.href }).catch(() => undefined)}>
                  {l.label} <span aria-hidden="true">↗</span>
                </button>
              ))}
            </p>
          )}
        </motion.div>
      ))}
      {v.state === "thinking" && (
        <div className="cmd-msg cmd-operator">
          <p className="cmd-working shimmer-text">{v.tool ? `${TOOL_LABEL[v.tool] ?? "Working"}…` : "Thinking…"}</p>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

export function CommandBar() {
  const v = useVoice();
  const s = useStore();
  const still = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [pick, setPick] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const show = () => {
      opener.current = document.activeElement;
      setOpen(true);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === "k" || e.key === "l")) {
        e.preventDefault();
        setOpen((o) => {
          if (!o) opener.current = document.activeElement;
          return !o;
        });
      }
    };
    window.addEventListener(OPEN_COMMAND, show);
    document.addEventListener("keydown", key);
    return () => {
      window.removeEventListener(OPEN_COMMAND, show);
      document.removeEventListener("keydown", key);
    };
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => field.current?.focus());
    else if (opener.current instanceof HTMLElement) opener.current.focus();
  }, [open]);

  const custom = s.prefs.skills;
  const hints = useMemo(() => suggest(input, custom), [input, custom]);
  const count = hints?.items.length ?? 0;
  useEffect(() => {
    setPick(0);
  }, [hints?.kind, count]);

  const complete = (i: number) => {
    if (!hints || !hints.items[i]) return;
    if (hints.kind === "skill") {
      const sk = hints.items[i];
      setInput(`/${sk.name}${sk.prompt.includes("{input}") ? " " : ""}`);
    } else setInput(`${input.slice(0, hints.at)}@${hints.items[i].key} `);
    field.current?.focus();
  };

  const run = (aloud: boolean) => {
    let raw = input.trim();
    if (!raw) return;
    if (/^https:\/\/\S+$/i.test(raw)) raw = `/summarize ${raw}`;
    const e = expand(raw, custom);
    if (e.error) return setNote(e.error);
    setNote(null);
    setInput("");
    void v.ask(s.ai.ready ? forModel(e) : e.text, { quiet: !aloud });
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (hints && count) {
      if (e.key === "ArrowDown") return e.preventDefault(), setPick((p) => (p + 1) % count);
      if (e.key === "ArrowUp") return e.preventDefault(), setPick((p) => (p - 1 + count) % count);
      if (e.key === "Tab" || (e.key === "Enter" && hints.kind === "source")) return e.preventDefault(), complete(pick);
      if (e.key === "Enter" && hints.kind === "skill") {
        const sk = hints.items[pick] as Skill;
        if (sk && sk.prompt.includes("{input}")) return e.preventDefault(), complete(pick);
        if (sk) {
          e.preventDefault();
          const ex = expand(`/${sk.name}`, custom);
          setInput("");
          if (!ex.error) void v.ask(s.ai.ready ? forModel(ex) : ex.text, { quiet: !e.metaKey });
          return;
        }
      }
    }
    if (e.key === "Enter") {
      e.preventDefault();
      run(e.metaKey);
    }
  };

  const removeSkill = (name: string) => void s.setPrefs({ skills: custom.filter((x) => x.name !== name) });
  const busy = v.state !== "idle";

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="cmd-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} onMouseDown={() => setOpen(false)}>
          <motion.div
            className={`cmd ${busy ? `cmd-busy cmd-${v.state}` : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="Ask the Operator"
            onMouseDown={(e) => e.stopPropagation()}
            initial={still ? false : { opacity: 0, y: -10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={spring}
          >
            <div className="cmd-field">
              <button type="button" className="cmd-orb" onClick={() => (busy ? v.stop() : v.listen())} disabled={!s.native} aria-label={busy ? "Stop" : "Speak instead"}>
                <Orb state={v.state} level={v.level} pulse={v.pulse} size={34} label={`Operator voice: ${v.state}`} />
              </button>
              <input
                ref={field}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setNote(null);
                }}
                onKeyDown={onKey}
                placeholder="Ask, /skill, @source, or paste a link…"
                aria-label="Ask the Operator"
                aria-autocomplete="list"
                aria-controls={hints ? "cmd-hints" : undefined}
                aria-activedescendant={hints && count ? `cmd-hint-${pick}` : undefined}
                maxLength={2000}
                autoComplete="off"
                spellCheck={false}
              />
              <kbd className="cmd-kbd">esc</kbd>
            </div>
            <div className="cmd-sheen" aria-hidden="true" />
            {note && <p className="cmd-note state-error" role="alert">{note}</p>}

            {hints && count > 0 ? (
              <ul className="cmd-hints" id="cmd-hints" role="listbox" aria-label={hints.kind === "skill" ? "Skills" : "Sources"}>
                {hints.items.map((item, i) => {
                  const isSkill = hints.kind === "skill";
                  const sk = item as Skill;
                  const key = isSkill ? `/${sk.name}` : `@${(item as { key: string }).key}`;
                  const detail = isSkill ? sk.hint ?? sk.prompt : (item as { label: string }).label;
                  return (
                    <li key={key} id={`cmd-hint-${i}`} role="option" aria-selected={i === pick} className={i === pick ? "is-picked" : ""} onMouseEnter={() => setPick(i)} onMouseDown={(e) => { e.preventDefault(); complete(i); }}>
                      <span className="cmd-hint-key">{key}</span>
                      <span className="cmd-hint-detail">{detail}</span>
                      {isSkill && !sk.builtIn && (
                        <button type="button" className="text-button cmd-hint-remove" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); removeSkill(sk.name); }} aria-label={`Delete /${sk.name}`}>
                          Delete
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : making ? (
              <SkillForm onDone={() => setMaking(false)} />
            ) : v.log.length ? (
              <Thread />
            ) : (
              <div className="cmd-empty">
                <p className="eyebrow">Try</p>
                <div className="cmd-starters">
                  {STARTERS.map((t) => (
                    <button key={t} type="button" className="cmd-chip" onClick={() => { setInput(t.startsWith("/") && BUILT_IN_SKILLS.some((b) => b.name === t.slice(1) && b.prompt.includes("{input}")) ? `${t} ` : t); field.current?.focus(); }}>
                      {t}
                    </button>
                  ))}
                </div>
                {!s.ai.ready && <p className="fine">No model is set, so NOSHX Core and the Operator’s own readers answer. Add a free model in Built-in AI for open questions and web research.</p>}
              </div>
            )}

            <div className="cmd-foot">
              <span><kbd>/</kbd> skills</span>
              <span><kbd>@</kbd> sources</span>
              <span><kbd>↵</kbd> ask</span>
              <span><kbd>⌘↵</kbd> answer aloud</span>
              {!making && (
                <button type="button" className="text-button" onClick={() => setMaking(true)}>New skill</button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
