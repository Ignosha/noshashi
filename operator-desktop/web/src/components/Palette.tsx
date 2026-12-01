/*
 * The command palette: ⌘K from anywhere, the omnibox in the toolbar, or the
 * "operator:palette" event. Spotlight's material and manners: type to filter,
 * arrows to move, Return to act, Escape to close, focus handed back after.
 *
 * Every command is real. Desk actions press the desk's own buttons, so the
 * palette inherits their disabled state and can never run what the desk
 * itself would refuse. A typed question becomes an ask to the Operator.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Icon, type IconName } from "./Icon";
import { useStore } from "../store";
import { useVoice } from "../voice";

type Command = { id: string; group: string; label: string; icon: IconName; hint?: string; disabled?: string; run: () => void };

const press = (id: string) => {
  const b = document.getElementById(id) as HTMLButtonElement | null;
  if (b && !b.disabled) b.click();
};
const pressed = (id: string) => (document.getElementById(id) as HTMLButtonElement | null)?.disabled !== false;
const go = (index: number) => {
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("a.nav-item"));
  links[index]?.click();
};

/** Subsequence match, scored so prefixes and word starts rank first. */
function score(label: string, query: string) {
  if (!query) return 1;
  const l = label.toLowerCase();
  const q = query.toLowerCase().trim();
  if (l.startsWith(q)) return 100 - l.length * 0.01;
  if (l.includes(` ${q}`)) return 80;
  if (l.includes(q)) return 60;
  let i = 0;
  for (const ch of l) if (ch === q[i]) i += 1;
  return i === q.length ? 20 : 0;
}

export function Palette() {
  const s = useStore();
  const v = useVoice();
  const still = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const show = useCallback(() => {
    returnTo.current = document.activeElement as HTMLElement | null;
    setQuery("");
    setActive(0);
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => returnTo.current?.focus?.());
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) hide();
        else show();
      }
    };
    const event = () => show();
    document.addEventListener("keydown", key);
    window.addEventListener("operator:palette", event);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("operator:palette", event);
    };
  }, [open, show, hide]);

  const desk = !pressed("refresh") ? undefined : "Connect the desk first";
  const commands = useMemo<Command[]>(() => {
    const voice = s.native ? undefined : "Needs NOSHASHI Operator for Mac";
    const list: Command[] = [
      { id: "go-today", group: "Go to", label: "Today", icon: "today", hint: "⌘1", run: () => go(0) },
      { id: "go-reviews", group: "Go to", label: "Review queue", icon: "checklist", hint: "⌘2", run: () => go(1) },
      { id: "go-sources", group: "Go to", label: "Source readings", icon: "antenna", hint: "⌘3", run: () => go(2) },
      { id: "go-report", group: "Go to", label: "Founder report", icon: "doc", hint: "⌘4", run: () => go(3) },
      { id: "go-ledger", group: "Go to", label: "Leads ledger", icon: "people", hint: "⌘5", run: () => go(4) },
      { id: "go-news", group: "Go to", label: "News & updates", icon: "news", hint: "⌘6", run: () => go(5) },
      { id: "go-coder", group: "Go to", label: "Coder", icon: "code", hint: "⌘7", run: () => go(6) },
      { id: "go-accounts", group: "Go to", label: "Voice & accounts", icon: "waveform", hint: "⌘8", run: () => go(7) },
      { id: "brief", group: "Voice", label: "Brief me", icon: "sparkle", disabled: voice, run: () => void v.brief() },
      { id: "listen", group: "Voice", label: "Start listening", icon: "mic", disabled: voice, run: () => v.listen() },
      { id: "refresh", group: "Desk", label: "Refresh desk", icon: "refresh", disabled: desk, run: () => press("refresh") },
      { id: "run", group: "Desk", label: "Check a research source", icon: "play", disabled: desk, run: () => press("run") },
      { id: "billing", group: "Desk", label: "Refresh Stripe reading", icon: "card", disabled: desk, run: () => press("billing") },
      { id: "report", group: "Desk", label: "Check founder report", icon: "plane", disabled: desk, run: () => press("send-report") },
      { id: "gmail", group: "Accounts", label: "Refresh Gmail", icon: "tray", disabled: s.google?.connected ? undefined : "Connect Google first", run: () => void s.loadThreads() },
    ];
    return list;
  }, [s, v, desk]);

  const results = useMemo(() => {
    const q = query.trim();
    const hits = commands
      .map((c) => ({ c, n: score(c.label, q) + (c.disabled ? -0.5 : 0) }))
      .filter((x) => x.n > 0)
      .sort((a, b) => (q ? b.n - a.n : 0))
      .map((x) => x.c);
    if (q)
      hits.push({
        id: "ask",
        group: "Ask",
        label: `Ask “${q.length > 60 ? `${q.slice(0, 60)}…` : q}”`,
        icon: "sparkle",
        hint: "↩",
        disabled: s.native ? undefined : "Needs NOSHASHI Operator for Mac",
        run: () => void v.ask(q),
      });
    return hits;
  }, [commands, query, s.native, v]);

  useEffect(() => setActive((i) => Math.min(i, Math.max(0, results.length - 1))), [results.length]);
  useEffect(() => {
    document.getElementById(`cmd-${results[active]?.id}`)?.scrollIntoView({ block: "nearest" });
  }, [active, results]);

  const choose = (c: Command | undefined) => {
    if (!c || c.disabled) return;
    hide();
    // Run after the palette has let go of focus, so a scroll or a dialog lands cleanly.
    setTimeout(c.run, 0);
  };

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      hide();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % Math.max(1, results.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % Math.max(1, results.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Tab") {
      e.preventDefault(); // focus stays in the palette while it is open
    }
  };

  let lastGroup = "";
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="palette-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} onMouseDown={hide}>
          <motion.div
            className="palette"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={onKey}
            initial={still ? false : { opacity: 0, scale: 0.97, y: -8, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={still ? { opacity: 0 } : { opacity: 0, scale: 0.985, filter: "blur(4px)", transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onAnimationStart={() => input.current?.focus()}
          >
            <div className="palette-field">
              <Icon name="search" />
              <input
                ref={input}
                autoFocus
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                placeholder="Search the desk, run a command, or ask"
                aria-label="Command"
                aria-controls="palette-list"
                aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
                autoComplete="off"
                spellCheck={false}
              />
              <kbd className="palette-esc">esc</kbd>
            </div>
            <div className="palette-list" id="palette-list" role="listbox" aria-label="Commands">
              {results.length === 0 && <p className="palette-empty">No commands match.</p>}
              {results.map((c, i) => {
                const header = c.group !== lastGroup ? c.group : null;
                lastGroup = c.group;
                return (
                  <div key={c.id}>
                    {header && <p className="palette-group">{header}</p>}
                    <div
                      id={`cmd-${c.id}`}
                      role="option"
                      aria-selected={i === active}
                      aria-disabled={c.disabled ? true : undefined}
                      className={`palette-item ${i === active ? "is-active" : ""} ${c.disabled ? "is-disabled" : ""}`}
                      onMouseMove={() => i !== active && setActive(i)}
                      onClick={() => choose(c)}
                    >
                      <span className="palette-icon"><Icon name={c.icon} /></span>
                      <span className="palette-label">{c.label}</span>
                      {c.disabled ? <span className="palette-why">{c.disabled}</span> : c.hint ? <kbd className="palette-hint">{c.hint}</kbd> : null}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="palette-foot" aria-hidden="true">
              <span><kbd>↑</kbd><kbd>↓</kbd> to move</span>
              <span><kbd>↩</kbd> to choose</span>
              <span className="palette-brand">NOSHASHI Operator</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
