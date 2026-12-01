/*
 * The Coder's space: pick a project folder, give it a task, watch it work.
 *
 * The run log reads like a terminal agent's: each step on one line (Read,
 * Searched, Edited +3 −1, Ran npm test · exit 0) with its output a click
 * away, the Coder's own words between steps, code in blocks. Every edit and
 * command waits for the owner in a native dialog; Stop ends the run after
 * the step in progress.
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { call, errorText } from "../bridge";
import { PROVIDERS, formatSearch, htmlToText, runAgent, schemaOf, untrusted, type ChatMessage } from "../agent";
import { CODER_ROUNDS, CODER_TOOLS, coderPrompt, compact, runCoderTool, type Step } from "../coder";
import { begin } from "../workers";
import { screenRequest } from "../guard";
import { useStore } from "../store";
import { Icon, type IconName } from "./Icon";
import { Bot, WORKER_BOT } from "./Bots";

type Project = { root: string | null; name: string | null; git: boolean };

const TOOL_ICON: Record<string, IconName> = {
  list_files: "box", read_file: "doc", search_code: "search", edit_file: "code", write_file: "code", run_command: "play", git_diff: "checklist", web_search: "globe", read_webpage: "globe",
};

const STARTERS = [
  "Explain how this project is structured and how to run its tests.",
  "Run the test suite and fix whatever fails.",
  "Find bugs or security issues in the most recently changed files.",
  "Add tests for the code that has none.",
];

/** Plain text with fenced code blocks shown as code. */
function Prose({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const re = /```([\w+-]*)\n?([\s\S]*?)```/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(<p key={i++} className="coder-text">{text.slice(last, m.index).trim()}</p>);
    parts.push(
      <pre key={i++} className="coder-code" data-lang={m[1] || undefined}>
        <code>{m[2].replace(/\n$/, "")}</code>
      </pre>
    );
    last = re.lastIndex;
  }
  if (last < text.length && text.slice(last).trim()) parts.push(<p key={i++} className="coder-text">{text.slice(last).trim()}</p>);
  return <>{parts}</>;
}

function StepRow({ step }: { step: Extract<Step, { kind: "tool" }> }) {
  const [open, setOpen] = useState(false);
  const canOpen = Boolean(step.detail);
  return (
    <motion.li className={`coder-step is-${step.status}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
      <button type="button" className="coder-step-head" onClick={() => canOpen && setOpen((o) => !o)} aria-expanded={canOpen ? open : undefined} disabled={!canOpen}>
        <span className="coder-step-icon">{step.status === "running" ? <Bot type={WORKER_BOT.coder} state="working" size={22} /> : <Icon name={TOOL_ICON[step.tool] ?? "sparkle"} />}</span>
        <span className="coder-step-label">{step.label}</span>
        <code className="coder-step-target">{step.target}</code>
        {step.delta && (
          <span className="coder-delta">
            <span className="add">+{step.delta.added}</span> <span className="del">−{step.delta.removed}</span>
          </span>
        )}
        {step.exitCode !== undefined && <span className={`pill ${step.exitCode === 0 ? "pill-go" : "pill-nogo"}`}>exit {step.exitCode}</span>}
        {step.status === "declined" && <span className="pill pill-hold">Declined</span>}
        {canOpen && <Icon name="chevron" className={`coder-caret ${open ? "is-open" : ""}`} />}
      </button>
      <AnimatePresence initial={false}>
        {open && step.detail && (
          <motion.pre className="coder-output" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
            {step.detail}
          </motion.pre>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

export function CoderSection({target, clearTarget}: {target: {branch: string; sha: string} | null; clearTarget: () => void}) {
  const s = useStore();
  const [project, setProject] = useState<Project>({ root: null, name: null, git: false });
  const [steps, setSteps] = useState<Step[]>([]);
  const [running, setRunning] = useState(false);
  const [task, setTask] = useState("");
  const history = useRef<ChatMessage[]>([]);
  const stopped = useRef(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!s.native) return;
    void call("coder-status").then((p) => setProject(p as Project)).catch(() => undefined);
  }, [s.native]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [steps.length]);

  const [targetError, setTargetError] = useState("");
  useEffect(() => {
    setTargetError("");
    if (target) setTask("Diagnose the failing CI at commit " + target.sha + " and propose a fix.");
  }, [target]);

  const openFolder = async () => {
    const p = (await call("coder-open", {}, 600000).catch(() => null)) as Project | null;
    if (p && p.root !== project.root) {
      history.current = [];
      setSteps([]);
    }
    if (p) setProject(p);
  };

  const closeFolder = async () => {
    const p = (await call("coder-close").catch(() => null)) as Project | null;
    history.current = [];
    setSteps([]);
    if (p) setProject(p);
  };

  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = task.trim();
    if (!text || running || !project.root || !s.ai.ready || !s.ai.provider) return;
    if (target) {
      try {
        const result = await call<{matches: boolean}>("coder-matches-run", target);
        if (!result.matches) { setTargetError("Open the worktree at the branch and commit shown above."); return; }
      } catch (e) { setTargetError(errorText(e)); return; }
    }
    setTask("");
    setSteps((st) => [...st, { kind: "you", text }]);
    const refusal = screenRequest(text);
    if (refusal) return setSteps((st) => [...st, { kind: "say", text: refusal.reason }]);
    stopped.current = false;
    const finish = begin("coder");
    setRunning(true);
    const hooks = {
      onStep: (update: (steps: Step[]) => Step[]) => setSteps(update),
      webSearch: async (q: string) => untrusted(`web search: ${q}`, formatSearch(await call("web-search", { query: q.slice(0, 200) }))),
      webRead: async (url: string) => {
        const page = (await call("web-read", { url })) as { html?: unknown; url?: unknown };
        return untrusted(`web page ${typeof page?.url === "string" ? page.url : url}`, htmlToText(typeof page?.html === "string" ? page.html : ""));
      },
    };
    const base: ChatMessage[] = [{ role: "system", content: coderPrompt({ name: project.name ?? "project", root: project.root, git: project.git }, new Date()) }, ...history.current, { role: "user", content: text }];
    try {
      const { text: answer, messages } = await runAgent(
        base,
        (messages) => call("ai-chat", { provider: s.ai.provider, model: s.ai.model, messages, tools: schemaOf(CODER_TOOLS), maxTokens: 4096, temperature: 0.2 }, 180000),
        (name, args) => runCoderTool(name, args, hooks),
        undefined,
        {
          maxRounds: CODER_ROUNDS,
          prepare: (m) => compact(m),
          stopped: () => stopped.current,
          onTurn: (content, calls) => {
            if (content?.trim() && calls.length) setSteps((st) => [...st, { kind: "say", text: content.trim() }]);
          },
        }
      );
      setSteps((st) => [...st, { kind: "say", text: answer }]);
      finish(true);
      history.current = compact(messages.slice(1), 120_000);
    } catch (err) {
      finish(false);
      setSteps((st) => [...st, { kind: "say", text: errorText(err) }]);
    } finally {
      setRunning(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || !e.shiftKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void run();
    }
  };

  const model = s.ai.ready && s.ai.provider ? `${PROVIDERS[s.ai.provider].label} · ${s.ai.model}` : null;

  return (
    <section id="coder" aria-labelledby="coder-title">
      <div className="section-head">
        <h2 className="section-title" id="coder-title">Coder</h2>
        <div className="toolbar">
          {project.root && (
            <span className="pill coder-folder" title={project.root}>
              <Icon name="box" />
              {project.name}
              {project.git ? " · git" : ""}
            </span>
          )}
          <button type="button" className="button" onClick={() => void openFolder()} disabled={!s.native || running}>
            <Icon name="box" />
            {project.root ? "Change folder" : "Open folder"}
          </button>
          {project.root && (
            <button type="button" className="button" onClick={() => void closeFolder()} disabled={running}>Close</button>
          )}
        </div>
      </div>
      {target && <div className="card"><strong>Failing CI</strong> <code>{target.branch} · {target.sha.slice(0, 8)}</code>
        <button className="text-button" onClick={clearTarget}>Clear target</button>
        {targetError && <p role="alert">{targetError}</p>}</div>}
      <p className="section-note">
        An engineering agent for one project: it reads, searches, edits, runs your tests and checks its own work. Every file change and every command waits for you in a macOS dialog showing exactly what it will do.
      </p>

      {!s.native ? (
        <article className="card"><p className="empty">Open NOSHASHI Operator for Mac to use the Coder.</p></article>
      ) : !model ? (
        <article className="card coder-setup">
          <h3>Choose a model that can code</h3>
          <p className="fine">The Coder needs a model with tool calling. Free options, strongest first for coding:</p>
          <ul>
            <li><strong>Ollama on this Mac</strong>: a Qwen coder model, for example <code>qwen2.5-coder:32b</code> (or <code>:14b</code> with 16 GB of memory). Private: code never leaves your Mac.</li>
            <li><strong>Groq free tier</strong>: <code>llama-3.3-70b-versatile</code>. Fast; free limits apply to long sessions.</li>
            <li><strong>OpenRouter</strong>: any model ending in <code>:free</code> that supports tools.</li>
          </ul>
          <button type="button" className="text-button link-button" onClick={() => document.getElementById("ai-title")?.scrollIntoView({ block: "center" })}>
            Set it in Built-in AI<Icon name="chevron" />
          </button>
        </article>
      ) : !project.root ? (
        <article className="card coder-empty">
          <span className="coder-empty-icon"><Icon name="code" /></span>
          <h3>Open a project to start</h3>
          <p className="fine">The Coder works inside the folder you choose and nowhere else.</p>
          <button type="button" className="button primary" onClick={() => void openFolder()}>
            <Icon name="box" />Open folder
          </button>
        </article>
      ) : (
        <article className="card coder-run">
          {steps.length === 0 ? (
            <div className="coder-starters">
              <p className="fine">Try</p>
              {STARTERS.map((t) => (
                <button key={t} type="button" className="chip" onClick={() => setTask(t)}>{t}</button>
              ))}
            </div>
          ) : (
            <ol className="coder-log">
              {steps.map((st, i) =>
                st.kind === "tool" ? (
                  <StepRow key={`t${st.id}`} step={st} />
                ) : st.kind === "you" ? (
                  <li key={i} className="coder-you">{st.text}</li>
                ) : (
                  <li key={i} className="coder-say"><Prose text={st.text} /></li>
                )
              )}
              {running && <li className="coder-working shimmer">Working…</li>}
              <div ref={end} />
            </ol>
          )}
          <form className="coder-composer" onSubmit={(e) => void run(e)}>
            <label htmlFor="coder-task" className="visually-hidden">Task for the Coder</label>
            <textarea id="coder-task" rows={2} value={task} onChange={(e) => setTask(e.target.value)} onKeyDown={onKey} maxLength={4000} placeholder={`Give the Coder a task in ${project.name}…`} spellCheck={false} disabled={running} />
            <div className="coder-bar">
              <span className="model-chip"><Icon name="sparkle" /><span>{model}</span></span>
              <span className="composer-hint">Each edit and command asks you first</span>
              {running ? (
                <button type="button" className="button small" onClick={() => (stopped.current = true)}>
                  <Icon name="stop" />Stop
                </button>
              ) : (
                <button type="submit" className="button small primary" disabled={!task.trim()}>
                  <Icon name="play" />Run
                </button>
              )}
            </div>
          </form>
        </article>
      )}
    </section>
  );
}
