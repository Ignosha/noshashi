/*
 * The Operator's window, laid out like an AI-native Mac app: a sidebar of
 * spaces and conversations, a stage, and a chat panel that sits beside
 * whatever is open and reads it as context.
 *
 *   Home      the orb, a composer and a few starting points
 *   Chat      the conversation, full width
 *   Today     the bento board        Leads  the leads ledger
 *   News      headlines and releases Desk   the hosted operator (app.js)
 *   Settings  Google, the built-in AI, skills, preferences
 *
 * The hosted operator's page (app.js) is moved, not rebuilt: its <main>
 * is re-parented into the Desk space so every id app.js reads still exists.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { BookOpen, Building2, CalendarDays, Home as HomeIcon, MessageSquare, Newspaper, PanelLeft, PanelRight, Plus, Search, Settings as SettingsIcon, Trash2 } from "lucide-react";
import { awaitingReplies } from "../brief";
import { useStore } from "../store";
import { useVoice, type Exchange } from "../voice";
import { BUILT_IN_SKILLS } from "../skills";
import { call } from "../bridge";
import { Accounts, AiSettings, LeadsLedger, NewsSection, Today, UpdateNotice } from "./Sections";
import { Aurora } from "./Aurora";
import { Composer } from "./Composer";
import { Orb } from "./Orb";
import { TOOL_LABEL } from "./Voice";
import { openCommandBar } from "./CommandBar";

type Space = "home" | "chat" | "today" | "leads" | "news" | "desk" | "settings";
type Archived = { id: number; title: string; log: Exchange[]; at: Date };

const SPACES: { id: Space; label: string; icon: typeof HomeIcon; context: string | null }[] = [
  { id: "home", label: "Home", icon: HomeIcon, context: null },
  { id: "today", label: "Today", icon: CalendarDays, context: "calendar" },
  { id: "leads", label: "Leads ledger", icon: BookOpen, context: "leads" },
  { id: "news", label: "News & updates", icon: Newspaper, context: "news" },
  { id: "desk", label: "Operator desk", icon: Building2, context: "leads" },
  { id: "settings", label: "Settings", icon: SettingsIcon, context: null },
];
const TITLES: Record<Space, string> = { home: "Home", chat: "Conversation", today: "Today", leads: "Leads ledger", news: "News & updates", desk: "Operator desk", settings: "Settings" };
// In-page links the sections already use, mapped to spaces.
const ANCHORS: Record<string, Space> = { "#ledger": "leads", "#news": "news", "#accounts": "settings", "#connection-panel": "desk", "#today": "today", "#overview": "desk" };
const DESK_PARTS = [
  { id: "reviews", label: "Review queue" },
  { id: "sources", label: "Source readings" },
  { id: "report", label: "Founder report" },
];

const spring = { type: "spring", stiffness: 380, damping: 34 } as const;
const soft = { type: "spring", stiffness: 220, damping: 30 } as const;

const greeting = (d: Date) => (d.getHours() < 5 ? "Working late." : d.getHours() < 12 ? "Good morning." : d.getHours() < 18 ? "Good afternoon." : "Good evening.");
const titleOf = (log: Exchange[]) => (log.find((x) => x.from === "you")?.text ?? "Conversation").replace(/\s+/g, " ").slice(0, 60);

/* ── Conversation ─────────────────────────────────────────────── */

/** A fresh answer arrives word by word; older ones render at once. */
function Words({ text, animate }: { text: string; animate: boolean }) {
  const still = useReducedMotion();
  if (!animate || still) return <>{text}</>;
  const words = text.split(/(\s+)/);
  return (
    <>
      {words.map((w, i) => (
        <motion.span key={i} initial={{ opacity: 0, filter: "blur(4px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ duration: 0.28, delay: Math.min(i * 0.012, 1.4) }}>
          {w}
        </motion.span>
      ))}
    </>
  );
}

export function Conversation({ log, live, compact = false }: { log: Exchange[]; live: boolean; compact?: boolean }) {
  const v = useVoice();
  const end = useRef<HTMLDivElement>(null);
  // Only an answer that arrives while this view is open is revealed word by word.
  const prev = useRef(log.length);
  const fresh = useRef(-1);
  if (log.length > prev.current && log[log.length - 1]?.from === "operator") fresh.current = log.length - 1;
  prev.current = log.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [log.length, v.state]);
  return (
    <div className={`convo ${compact ? "convo-compact" : ""}`} aria-live={live ? "polite" : undefined}>
      {log.map((x, i) => (
        <motion.div key={i} className={`msg msg-${x.from}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          {x.from === "operator" && <span className="msg-mark" aria-hidden="true" />}
          <div className="msg-body">
            <p>{x.from === "operator" ? <Words text={x.text} animate={live && i === fresh.current} /> : x.text}</p>
            {x.links && x.links.length > 0 && (
              <p className="msg-links">
                {x.links.map((l) => (
                  <button key={l.href} type="button" className="msg-link" onClick={() => void call("open-link", { url: l.href }).catch(() => undefined)}>
                    {l.label} <span aria-hidden="true">↗</span>
                  </button>
                ))}
              </p>
            )}
          </div>
        </motion.div>
      ))}
      {live && v.state === "thinking" && (
        <motion.div className="msg msg-operator" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <span className="msg-mark is-thinking" aria-hidden="true" />
          <p className="shimmer-text">{v.tool ? `${TOOL_LABEL[v.tool] ?? "Working"}…` : "Thinking…"}</p>
        </motion.div>
      )}
      {live && v.error && <p className="fine state-error" role="alert">{v.error}</p>}
      <div ref={end} />
    </div>
  );
}

/* ── Home ─────────────────────────────────────────────────────── */

/** A card that tilts toward the pointer in 3D, with a moving sheen. */
function TiltCard({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  const still = useReducedMotion();
  const x = useMotionValue(0.5);
  const y = useMotionValue(0.5);
  const rx = useSpring(useTransform(y, [0, 1], [7, -7]), soft);
  const ry = useSpring(useTransform(x, [0, 1], [-9, 9]), soft);
  const sheen = useTransform([x, y] as never, ([a, b]: number[]) => `radial-gradient(420px circle at ${a * 100}% ${b * 100}%, rgba(255,255,255,.10), transparent 45%)`);
  return (
    <motion.button
      type="button"
      className="tilt-card"
      aria-label={label}
      onClick={onClick}
      style={still ? undefined : { rotateX: rx, rotateY: ry, transformPerspective: 800 }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left) / r.width);
        y.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => {
        x.set(0.5);
        y.set(0.5);
      }}
      whileTap={{ scale: 0.98 }}
    >
      <motion.span className="tilt-sheen" style={{ background: sheen }} aria-hidden="true" />
      {children}
    </motion.button>
  );
}

function HomeView({ go, seed }: { go: (s: Space) => void; seed: (text: string) => void }) {
  const v = useVoice();
  const s = useStore();
  const waiting = s.threads.value ? awaitingReplies(s.threads.value) : null;
  const stagesTotal = (s.desk?.stages ?? []).reduce((a, x) => a + x.count, 0);
  const ask = (text: string) => {
    void v.ask(text, { quiet: true });
    go("chat");
  };
  const energy = v.state === "idle" ? 0 : v.state === "listening" ? 0.9 : 0.6;
  const cards = [
    { k: "Brief", t: "Read me my day", d: s.google?.connected ? "Meetings, replies and the review queue" : "Connect Google for meetings and replies", run: () => ask("Brief me.") },
    { k: "Outreach", t: waiting ? `${waiting.length} waiting on you` : "Who is waiting on me?", d: "Most urgent first, one line each", run: () => ask(BUILT_IN_SKILLS.find((b) => b.name === "triage")!.prompt) },
    { k: "Leads", t: s.desk ? `${stagesTotal} leads recorded` : "How do my leads look?", d: "Pipeline by stage from the hosted operator", run: () => ask("How do my leads look in the pipeline?") },
    { k: "XRP Ledger", t: "Look up an address", d: "NOSHX reads the live ledger", run: () => seed("/ledger ") },
  ];
  return (
    <div className="home">
      <Aurora energy={energy} />
      <div className="home-inner">
        <motion.div layoutId="orb" className="home-orb" transition={soft}>
          <button type="button" className="orb-hit" onClick={() => (v.state === "idle" ? v.listen() : v.stop())} disabled={!s.native} aria-label={v.state === "idle" ? "Speak to the Operator" : "Stop"}>
            <Orb state={v.state} level={v.level} pulse={v.pulse} size={300} label={`Operator voice: ${v.state}`} />
          </button>
        </motion.div>
        <motion.h1 className="home-title" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...soft, delay: 0.05 }}>
          {greeting(new Date())}
        </motion.h1>
        <motion.p className="home-sub" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...soft, delay: 0.1 }}>
          What should the Operator do?
        </motion.p>
        <motion.div className="home-composer" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...soft, delay: 0.14 }}>
          <Composer variant="hero" autoFocus onSent={() => go("chat")} placeholder="Ask anything, run a /skill, point at an @source, or paste a link" />
        </motion.div>
        <div className="home-cards">
          {cards.map((c, i) => (
            <motion.div key={c.k} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ ...soft, delay: 0.2 + i * 0.05 }}>
              <TiltCard onClick={c.run} label={c.t}>
                <span className="eyebrow">{c.k}</span>
                <span className="tilt-title">{c.t}</span>
                <span className="tilt-detail">{c.d}</span>
              </TiltCard>
            </motion.div>
          ))}
        </div>
        {!s.ai.ready && (
          <p className="home-foot">
            NOSHX Core answers now. <button type="button" className="text-button" onClick={() => go("settings")}>Add a free model</button> for open questions and web research.
          </p>
        )}
      </div>
    </div>
  );
}

/* ── Chat (full width) ────────────────────────────────────────── */

function ChatView({ archived, initial }: { archived: Archived | null; initial: string }) {
  const v = useVoice();
  const log = archived ? archived.log : v.log;
  return (
    <div className="chat">
      <div className="chat-head">
        <motion.div layoutId="orb" className="chat-orb" transition={soft}>
          <Orb state={archived ? "idle" : v.state} level={v.level} pulse={v.pulse} size={64} label={`Operator voice: ${v.state}`} />
        </motion.div>
        <div>
          <p className="eyebrow">{archived ? `Earlier · ${archived.at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : "This conversation"}</p>
          <h2 className="chat-title">{titleOf(log)}</h2>
        </div>
      </div>
      <div className="chat-scroll">
        {log.length ? <Conversation log={log} live={!archived} /> : <p className="chat-empty">Ask the Operator anything. It reads your calendar, outreach, leads, the newsroom, NOSHX and the web.</p>}
      </div>
      {!archived && (
        <div className="chat-dock">
          <Composer variant="dock" autoFocus initial={initial} />
        </div>
      )}
    </div>
  );
}

/* ── The chat panel beside every space ────────────────────────── */

function Assistant({ space, onClose }: { space: Space; onClose: () => void }) {
  const v = useVoice();
  const base = SPACES.find((x) => x.id === space)?.context ?? null;
  const [context, setContext] = useState<string | null>(base);
  useEffect(() => {
    setContext(base);
  }, [base]);
  return (
    <motion.aside className="assist" aria-label="Chat with the Operator" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={spring}>
      <header className="assist-head">
        <Orb state={v.state} level={v.level} pulse={v.pulse} size={30} label={`Operator voice: ${v.state}`} />
        <div className="assist-title">
          <strong>Operator</strong>
          <span>{context ? `Reading ${TITLES[space].toLowerCase()}` : "Ask about anything"}</span>
        </div>
        <button type="button" className="icon-button" onClick={v.newChat} title="New chat" aria-label="New chat">
          <Plus size={15} strokeWidth={1.8} />
        </button>
        <button type="button" className="icon-button" onClick={onClose} title="Close chat (⌘E)" aria-label="Close chat">
          <PanelRight size={15} strokeWidth={1.8} />
        </button>
      </header>
      <div className="assist-scroll">
        {v.log.length ? <Conversation log={v.log} live compact /> : (
          <div className="assist-empty">
            <p className="eyebrow">Beside {TITLES[space]}</p>
            <p>Ask about what is on screen. The chip below tells the Operator where to look; remove it to ask about anything.</p>
          </div>
        )}
      </div>
      <div className="assist-dock">
        <Composer variant="panel" context={context} onClearContext={() => setContext(null)} placeholder="Ask about this…" />
      </div>
    </motion.aside>
  );
}

/* ── Shell ────────────────────────────────────────────────────── */

export function Shell() {
  const v = useVoice();
  const s = useStore();
  const still = useReducedMotion();
  const [space, setSpace] = useState<Space>("home");
  const [sidebar, setSidebar] = useState(true);
  const [panel, setPanel] = useState(false);
  const [archive, setArchive] = useState<Archived[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [draftText, setDraftText] = useState("");
  const deskHost = useRef<HTMLDivElement>(null);
  const footHost = useRef<HTMLDivElement>(null);
  const brandHost = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  // Re-home app.js's page: its <main> into Desk, its brand and connection controls into the sidebar.
  useEffect(() => {
    document.body.classList.add("plus-shell");
    const main = document.getElementById("overview");
    if (main && deskHost.current) deskHost.current.append(main);
    const brand = document.querySelector(".rail .brand");
    if (brand && brandHost.current) brandHost.current.append(brand);
    for (const id of ["connection-label", "disconnect"]) {
      const el = document.getElementById(id);
      if (el && footHost.current) footHost.current.append(el);
    }
  }, []);

  const seed = (text: string) => {
    setDraftText(text);
    go("chat");
  };
  const go = (next: Space) => {
    if (next !== "chat") setDraftText("");
    setViewing(null);
    setSpace(next);
    stage.current?.scrollTo({ top: 0 });
  };

  const newChat = () => {
    if (v.log.length) setArchive((a) => [{ id: ++seq.current, title: titleOf(v.log), log: v.log, at: new Date() }, ...a].slice(0, 30));
    v.newChat();
    go("home");
  };

  // Keyboard: ⌘N new chat, ⌘E chat panel, ⌘\ sidebar, ⌘1–6 spaces.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.metaKey || e.altKey || e.ctrlKey) return;
      if (e.key === "n" && !e.shiftKey) return e.preventDefault(), newChat();
      if (e.key === "e" && !e.shiftKey) return e.preventDefault(), setPanel((p) => !p);
      if (e.key === "\\") return e.preventDefault(), setSidebar((x) => !x);
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= SPACES.length && !e.shiftKey) {
        e.preventDefault();
        go(SPACES[n - 1].id);
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  // The sections' own in-page links switch spaces.
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href^='#']");
      if (!a) return;
      const to = ANCHORS[a.getAttribute("href") ?? ""];
      if (!to || a.closest(".rail")) return;
      e.preventDefault();
      go(to);
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);

  // Asking from anywhere but Home or a side panel opens the conversation.
  const lastLog = useRef(v.log.length);
  useEffect(() => {
    if (v.log.length > lastLog.current && space === "home") setSpace("chat");
    lastLog.current = v.log.length;
  }, [v.log.length, space]);

  const waiting = s.threads.value ? awaitingReplies(s.threads.value).length : 0;
  const leadTotal = (s.desk?.stages ?? []).reduce((a, x) => a + x.count, 0);
  const badges: Partial<Record<Space, number>> = { today: waiting, leads: leadTotal };
  const viewingChat = archive.find((a) => a.id === viewing) ?? null;
  const current = viewing ? "chat" : space;
  const view = useMemo(() => {
    switch (current) {
      case "home":
        return <HomeView go={go} seed={seed} />;
      case "chat":
        return <ChatView archived={viewingChat} initial={draftText} />;
      case "today":
        return <div className="space-pad"><Today /></div>;
      case "leads":
        return <div className="space-pad"><LeadsLedger /></div>;
      case "news":
        return <div className="space-pad"><NewsSection /></div>;
      case "settings":
        return <div className="space-pad"><Accounts /><AiSettings /><SkillsPanel /></div>;
      default:
        return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, viewingChat, draftText]);

  const showPanel = panel && current !== "chat" && current !== "home";
  return (
    <LayoutGroup>
      <div className={`app ${sidebar ? "" : "no-sidebar"} ${showPanel ? "with-panel" : ""}`}>
        <motion.nav className="sb" aria-label="Operator" animate={{ x: sidebar ? 0 : -260, opacity: sidebar ? 1 : 0 }} transition={spring} aria-hidden={!sidebar}>
          <div className="sb-drag" />
          <div className="sb-brand" ref={brandHost} />
          <div className="sb-actions">
            <button type="button" className="sb-action" onClick={newChat}>
              <Plus size={15} strokeWidth={1.8} aria-hidden="true" /> New chat <kbd>⌘N</kbd>
            </button>
            <button type="button" className="sb-action" onClick={openCommandBar}>
              <Search size={14} strokeWidth={1.8} aria-hidden="true" /> Search & run <kbd>⌘K</kbd>
            </button>
          </div>
          <p className="sb-label">Spaces</p>
          <ul className="sb-list">
            {SPACES.map((x, i) => {
              const on = current === x.id;
              const Icon = x.icon;
              return (
                <li key={x.id}>
                  <button type="button" className={`sb-item ${on ? "is-on" : ""}`} onClick={() => go(x.id)} aria-current={on ? "page" : undefined} title={`${x.label} (⌘${i + 1})`}>
                    {on && <motion.span layoutId="sb-pill" className="sb-pill" transition={spring} />}
                    <Icon size={15} strokeWidth={1.7} aria-hidden="true" />
                    <span>{x.label}</span>
                    {badges[x.id] ? <em className="sb-badge">{badges[x.id]}</em> : null}
                  </button>
                  {x.id === "desk" && current === "desk" && (
                    <ul className="sb-sub">
                      {DESK_PARTS.map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => document.getElementById(p.id)?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" })}>{p.label}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="sb-label">Chats</p>
          <ul className="sb-list sb-chats">
            {v.log.length > 0 && (
              <li>
                <button type="button" className={`sb-item ${current === "chat" && !viewing ? "is-on" : ""}`} onClick={() => go("chat")}>
                  {current === "chat" && !viewing && <motion.span layoutId="sb-pill" className="sb-pill" transition={spring} />}
                  <span className={`sb-live ${v.state !== "idle" ? "is-busy" : ""}`} aria-hidden="true" />
                  <span>{titleOf(v.log)}</span>
                </button>
              </li>
            )}
            {archive.map((a) => (
              <li key={a.id}>
                <button type="button" className={`sb-item ${viewing === a.id ? "is-on" : ""}`} onClick={() => setViewing(a.id)}>
                  {viewing === a.id && <motion.span layoutId="sb-pill" className="sb-pill" transition={spring} />}
                  <MessageSquare size={13} strokeWidth={1.7} aria-hidden="true" />
                  <span>{a.title}</span>
                </button>
              </li>
            ))}
            {!v.log.length && !archive.length && <li className="sb-none">Conversations from this session appear here.</li>}
          </ul>
          <div className="sb-foot" ref={footHost}>
            <span className="sb-model">{s.ai.ready && s.ai.provider ? s.ai.model : "NOSHX Core"}</span>
          </div>
        </motion.nav>

        <section className="op-stage" aria-label={TITLES[current]}>
          <header className="stage-bar">
            <button type="button" className="icon-button" onClick={() => setSidebar((x) => !x)} title="Sidebar (⌘\)" aria-label={sidebar ? "Hide sidebar" : "Show sidebar"}>
              <PanelLeft size={15} strokeWidth={1.8} />
            </button>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={current} className="stage-title" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring}>
                <span className="eyebrow">NOSHASHI</span> {viewingChat ? viewingChat.title : TITLES[current]}
              </motion.p>
            </AnimatePresence>
            <div className="stage-actions">
              <UpdateNotice />
              {current !== "chat" && current !== "home" && (
                <button type="button" className={`pill-button ${panel ? "is-on" : ""}`} onClick={() => setPanel((p) => !p)} title="Chat beside this (⌘E)">
                  <MessageSquare size={13} strokeWidth={1.8} aria-hidden="true" /> Chat <kbd>⌘E</kbd>
                </button>
              )}
            </div>
          </header>
          <div className="stage-scroll" ref={stage}>
            <AnimatePresence mode="wait" initial={false}>
              {current !== "desk" && (
                <motion.div
                  key={`${current}-${viewing ?? ""}`}
                  className={`space space-${current}`}
                  initial={still ? false : { opacity: 0, y: 14, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={still ? undefined : { opacity: 0, y: -8, filter: "blur(4px)" }}
                  transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  {view}
                </motion.div>
              )}
            </AnimatePresence>
            <div className="space space-desk" ref={deskHost} hidden={current !== "desk"} />
          </div>
        </section>

        <AnimatePresence>{showPanel && <Assistant space={current} onClose={() => setPanel(false)} />}</AnimatePresence>
      </div>
    </LayoutGroup>
  );
}

/* ── Saved skills ─────────────────────────────────────────────── */

function SkillsPanel() {
  const s = useStore();
  return (
    <section className="panel" aria-labelledby="skills-title">
      <div className="section-top">
        <div>
          <p className="eyebrow">Skills</p>
          <h2 id="skills-title">One keystroke, a whole request.</h2>
        </div>
        <button type="button" className="button small" onClick={openCommandBar}>New skill in ⌘K</button>
      </div>
      <p className="section-note">Type / in any composer to run one. Words after the name fill {"{input}"}. Your skills are saved on this Mac.</p>
      <ul className="skill-list">
        {[...BUILT_IN_SKILLS, ...s.prefs.skills].map((k) => (
          <li key={k.name}>
            <span className="skill-name">/{k.name}</span>
            <span className="skill-prompt">{k.hint ?? k.prompt}</span>
            {!k.builtIn ? (
              <button type="button" className="icon-button" aria-label={`Delete /${k.name}`} onClick={() => void s.setPrefs({ skills: s.prefs.skills.filter((x) => x.name !== k.name) })}>
                <Trash2 size={13} strokeWidth={1.8} />
              </button>
            ) : (
              <span className="skill-tag">Built in</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
