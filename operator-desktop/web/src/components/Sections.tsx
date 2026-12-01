/*
 * The add-on's sections, in the desk's own language: graphite panels,
 * hairline rules, Georgia figures and monospace eyebrows. Motion follows
 * Apple's guidance: springs that settle quickly, movement that explains a
 * change, and nothing that moves under reduced motion.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { call, errorText } from "../bridge";
import { MODEL_PATTERN, PROVIDERS, isProvider, type ProviderId } from "../agent";
import { awaitingReplies, meetingsToday } from "../brief";
import { dateLabel, type Meeting, type Thread } from "../model";
import { useStore } from "../store";
import { useVoice } from "../voice";
import { PipelineBar } from "./Pipeline";
import { SplitFlap } from "./SplitFlap";
import { VoicePanel } from "./Voice";
import { openCommandBar } from "./CommandBar";

const spring = { type: "spring", stiffness: 340, damping: 30 } as const;
const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const relative = (d: Date | null) => {
  if (!d) return "";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
const open = (url: string) => void call("open-link", { url }).catch(() => undefined);

/** A bento tile. Still: the board arrives once, tiles do not dance. */
function Tile({ className = "", eyebrow, children }: { className?: string; eyebrow: string; children: ReactNode }) {
  return (
    <article className={`tile ${className}`}>
      <p className="eyebrow">{eyebrow}</p>
      {children}
    </article>
  );
}

/** What a tile shows before its source is connected: say so, and where to fix it. */
function Unconnected({ what, href = "#accounts", action }: { what: string; href?: string; action: string }) {
  return (
    <div className="unconnected">
      <p className="unconnected-state"><span className="unconnected-dot" aria-hidden="true" />{what}</p>
      <a className="text-button" href={href}>{action} <span aria-hidden="true">→</span></a>
    </div>
  );
}

function Count({ value }: { value: number | null }) {
  const still = useReducedMotion();
  return (
    <span className="tile-figure">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={value ?? "none"} initial={still ? false : { y: "60%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-60%", opacity: 0 }} transition={spring}>
          {value ?? ""}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function NextMeeting({ meetings }: { meetings: Meeting[] }) {
  const next = meetingsToday(meetings, new Date())[0];
  if (!next) return <p className="tile-note">No meetings left today.</p>;
  return (
    <>
      <span className="tile-figure">{time(next.start)}</span>
      <p className="tile-title">{next.title}</p>
      <p className="tile-note">{next.attendees > 1 ? `${next.attendees} people` : "Just you"}{next.location ? ` · ${next.location}` : ""}</p>
      {next.link && (
        <button type="button" className="text-button" onClick={() => open(next.link!)}>
          Join call <span aria-hidden="true">↗</span>
        </button>
      )}
    </>
  );
}

function Headlines() {
  const { news } = useStore();
  const items = news.value?.items ?? [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % Math.min(items.length, 6)), 9000);
    return () => clearInterval(t);
  }, [items.length]);
  const h = items[i % Math.max(1, items.length)];
  if (!h) return <p className="tile-note">{news.error ?? (news.loading ? "Reading headlines…" : "No headlines available.")}</p>;
  return (
    <>
      <SplitFlap text={h.publisher.slice(0, 14)} length={14} className="flap-sm" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.button key={h.url} type="button" className="headline" onClick={() => open(h.url)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          {h.title}
        </motion.button>
      </AnimatePresence>
      <p className="tile-note">{relative(h.at)} ago · via the NOSHASHI newsroom</p>
    </>
  );
}

function LatestUpdate() {
  const { updates } = useStore();
  const u = updates.value?.[0];
  if (!u) return <p className="tile-note">{updates.error ?? (updates.loading ? "Reading updates…" : "No updates available.")}</p>;
  return (
    <>
      <p className="tile-title tile-serif">{u.title}</p>
      <p className="tile-note">{u.body.slice(0, 180)}{u.body.length > 180 ? "…" : ""}</p>
      <p className="tile-note">{u.kind} · {u.at ? u.at.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""}</p>
    </>
  );
}

export function Today() {
  const s = useStore();
  const waiting = s.threads.value ? awaitingReplies(s.threads.value) : null;
  const google = s.google?.connected;
  const still = useReducedMotion();
  return (
    <section className="today" aria-labelledby="today-title">
      <div className="section-top">
        <div>
          <p className="eyebrow">Today / {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
          <h2 id="today-title">Your day, read aloud.</h2>
        </div>
        <div className="today-tools">
          <UpdateNotice />
          <button type="button" className="ask-anything" onClick={openCommandBar}>
            <span>Ask, run a skill, or paste a link</span>
            <kbd>⌘K</kbd>
          </button>
        </div>
      </div>
      <motion.div className="bento" initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}>
        <Tile className="tile-voice" eyebrow="Operator voice">
          <VoicePanel />
        </Tile>
        <Tile eyebrow="Next meeting">
          {!google ? <Unconnected what="Calendar not connected" action="Connect Google" /> : s.meetings.error ? <p className="tile-note state-error">{s.meetings.error}</p> : <NextMeeting meetings={s.meetings.value ?? []} />}
        </Tile>
        <Tile eyebrow="Waiting on you">
          {!google ? (
            <Unconnected what="Gmail not connected" action="Connect Google" />
          ) : (
            <>
              <Count value={waiting ? waiting.length : null} />
              <p className="tile-note">{s.threads.error ?? (waiting?.length ? waiting.slice(0, 2).map((t) => t.from.name).join(", ") : s.threads.loading ? "Reading Gmail…" : "Every outreach reply is answered.")}</p>
              {waiting && waiting.length > 0 && <a className="text-button" href="#ledger">Open the ledger</a>}
            </>
          )}
        </Tile>
        <Tile className="tile-wide" eyebrow="Pipeline flow · hosted operator">
          {s.desk ? <PipelineBar stages={s.desk.stages} /> : <Unconnected what="Hosted operator not connected" href="#connection-panel" action="Connect the operator" />}
        </Tile>
        <Tile className="tile-wide" eyebrow="XRP headlines">
          <Headlines />
        </Tile>
        <Tile className="tile-wide" eyebrow="NOSHASHI · what shipped">
          <LatestUpdate />
        </Tile>
      </motion.div>
    </section>
  );
}

/* ── Leads ledger ─────────────────────────────────────────────── */

function CorrespondenceRow({ t, n }: { t: Thread; n: number }) {
  const v = useVoice();
  return (
    <tr>
      <td className="ledger-no">{String(n).padStart(3, "0")}</td>
      <td className="ledger-date">{t.date ? t.date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—"}</td>
      <td>
        <span className="ledger-name">{t.from.name}</span>
        <span className="ledger-sub">{t.from.domain}</span>
      </td>
      <td className="ledger-subject">
        {t.subject}
        <span className="ledger-sub">{t.snippet}</span>
      </td>
      <td>
        <span className={`ledger-state ${t.awaitingYou ? "is-due" : ""}`}>{t.awaitingYou ? "Awaiting you" : "You replied"}</span>
      </td>
      <td className="ledger-actions">
        <button type="button" className="text-button" onClick={() => void v.readThread(t)}>Read aloud</button>
        <button type="button" className="text-button" onClick={() => v.startDraft(t)}>Draft reply</button>
      </td>
    </tr>
  );
}

export function LeadsLedger() {
  const s = useStore();
  const outreach = (s.threads.value ?? []).filter((t) => t.outreach);
  const stages = s.desk?.stages ?? [];
  const total = stages.reduce((a, x) => a + x.count, 0);
  return (
    <section id="ledger" className="panel" aria-labelledby="ledger-title">
      <div className="section-top">
        <div>
          <p className="eyebrow">05 / Leads ledger</p>
          <h2 id="ledger-title">Every lead, entered once.</h2>
        </div>
        <button type="button" className="button small" onClick={() => void s.loadThreads()} disabled={!s.google?.connected || s.threads.loading}>
          {s.threads.loading ? "Reading Gmail…" : "Refresh"}
        </button>
      </div>
      <p className="section-note">Correspondence comes from Gmail threads you started or replied to, read on this Mac. Pipeline stages are the hosted operator’s records. Neither proves buyer intent.</p>

      <div className="ledger-split">
        <div className="ledger-book" tabIndex={0} role="region" aria-label="Pipeline by stage">
          <table>
            <thead>
              <tr><th scope="col">Stage</th><th scope="col">Entries</th><th scope="col">Share</th></tr>
            </thead>
            <tbody>
              {stages.length === 0 && <tr><td colSpan={3} className="empty"><Unconnected what="Pipeline not loaded" href="#connection-panel" action="Connect the operator" /></td></tr>}
              {stages.map((x) => (
                <tr key={x.id}>
                  <td>{x.name}</td>
                  <td className="ledger-figure">{x.count}</td>
                  <td>
                    <span className="share"><motion.i initial={false} animate={{ width: `${total ? (x.count / total) * 100 : 0}%` }} transition={spring} /></span>
                  </td>
                </tr>
              ))}
            </tbody>
            {stages.length > 0 && (
              <tfoot>
                <tr><td>Total recorded</td><td className="ledger-figure">{total}</td><td /></tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="ledger-book" tabIndex={0} role="region" aria-label="Outreach correspondence">
          <table className="ledger-corr">
            <thead>
              <tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">Correspondent</th><th scope="col">Subject</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr>
            </thead>
            <tbody>
              {!s.google?.connected && <tr><td colSpan={6} className="empty"><Unconnected what="Gmail not connected · correspondence appears here" action="Connect Google" /></td></tr>}
              {s.google?.connected && s.threads.error && <tr><td colSpan={6} className="empty state-error">{s.threads.error}</td></tr>}
              {s.google?.connected && !s.threads.error && outreach.length === 0 && <tr><td colSpan={6} className="empty">{s.threads.loading ? "Reading Gmail…" : "No outreach conversations in the last 14 days."}</td></tr>}
              {outreach.map((t, i) => <CorrespondenceRow key={t.id} t={t} n={outreach.length - i} />)}
            </tbody>
          </table>
        </div>
      </div>
      {s.threads.at && <p className="fine">Gmail read {dateLabel(s.threads.at.toISOString())}</p>}
    </section>
  );
}

/* ── News and NOSHASHI updates ────────────────────────────────── */

export function NewsSection() {
  const { news, updates } = useStore();
  return (
    <section id="news" className="two-column" aria-label="News and updates">
      <article className="panel">
        <p className="eyebrow">06 / Headlines</p>
        <h2>XRP, from the newsroom.</h2>
        <ul className="feed">
          {(news.value?.items ?? []).slice(0, 8).map((h) => (
            <li key={h.url}>
              <button type="button" className="feed-link" onClick={() => open(h.url)}>{h.title}</button>
              <span className="feed-meta">{h.publisher} · {relative(h.at)}</span>
            </li>
          ))}
        </ul>
        {!news.value?.items.length && <p className="empty">{news.error ?? (news.loading ? "Reading headlines…" : "No headlines available.")}</p>}
      </article>
      <article className="panel">
        <p className="eyebrow">NOSHASHI updates</p>
        <h2>What shipped.</h2>
        <ul className="feed">
          {(updates.value ?? []).slice(0, 6).map((u) => (
            <li key={`${u.title}${u.at?.getTime()}`}>
              {u.url ? <button type="button" className="feed-link" onClick={() => open(u.url!)}>{u.title}</button> : <span className="feed-link">{u.title}</span>}
              <span className="feed-meta">{u.kind} · {u.at ? u.at.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""}</span>
            </li>
          ))}
        </ul>
        {!updates.value?.length && <p className="empty">{updates.error ?? (updates.loading ? "Reading updates…" : "No updates available.")}</p>}
      </article>
    </section>
  );
}

/* ── Voice & accounts ─────────────────────────────────────────── */

export function Accounts() {
  const s = useStore();
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const connect = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote({ text: "Finish signing in in your browser. This window waits up to five minutes.", error: false });
    try {
      const g = (await call("google-connect", { clientId: clientId.trim(), clientSecret: secret.trim() }, 320000)) as { email?: string };
      setClientId("");
      setSecret("");
      setNote({ text: `Connected${g?.email ? ` as ${g.email}` : ""}. Tokens are kept in this Mac’s Keychain.`, error: false });
      const status = await s.refreshGoogle();
      if (status?.connected) void Promise.all([s.loadMeetings(), s.loadThreads()]);
    } catch (err) {
      setNote({ text: errorText(err), error: true });
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    setBusy(true);
    try {
      await call("google-disconnect");
      await s.refreshGoogle();
      setNote({ text: "Google disconnected. Its tokens were removed from Keychain.", error: false });
    } catch (err) {
      setNote({ text: errorText(err), error: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section id="accounts" className="panel accounts" aria-labelledby="accounts-title">
      <div className="section-top">
        <div>
          <p className="eyebrow">07 / Voice &amp; accounts</p>
          <h2 id="accounts-title">Calendar, Gmail and your brief.</h2>
        </div>
        <span className="pill">{s.google?.connected ? `Google · ${s.google.email ?? "connected"}` : "Google not connected"}</span>
      </div>
      <div className="two-column">
        <div>
          <p className="section-note">
            The Operator reads today’s calendar and your outreach threads with Google’s read-only scopes, and can save a reply as a Gmail draft. It never sends mail. Sign-in happens in your browser; the tokens stay in this Mac’s Keychain.
          </p>
          {s.google?.connected ? (
            <button type="button" className="button" onClick={() => void disconnect()} disabled={busy}>Disconnect Google</button>
          ) : (
            <form onSubmit={(e) => void connect(e)} className="accounts-form">
              <label htmlFor="google-client">Google OAuth client ID</label>
              <input id="google-client" value={clientId} onChange={(e) => setClientId(e.target.value)} required maxLength={200} pattern="[0-9]+-[A-Za-z0-9_]+\.apps\.googleusercontent\.com" autoComplete="off" spellCheck={false} placeholder="…apps.googleusercontent.com" />
              <label htmlFor="google-secret">Client secret</label>
              <input id="google-secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} required maxLength={200} autoComplete="off" spellCheck={false} />
              <button type="submit" className="button primary" disabled={busy}>Connect in browser <span aria-hidden="true">↗</span></button>
            </form>
          )}
          {note && <p className={`fine ${note.error ? "state-error" : ""}`} role="status">{note.text}</p>}
        </div>
        <div className="boundary">
          <p className="eyebrow">One-time Google setup · free</p>
          <ol>
            <li>In Google Cloud Console, create a project and enable the Gmail API and the Google Calendar API.</li>
            <li>OAuth consent screen: External, add yourself as a test user.</li>
            <li>Credentials → Create OAuth client ID → <em>Desktop app</em>. Paste its client ID and secret here.</li>
          </ol>
          <p className="fine">While the consent screen is in Testing, Google asks you to sign in again every 7 days.</p>
          <div className="toggles">
            <label className="toggle">
              <input type="checkbox" checked={s.prefs.briefOnWake} onChange={(e) => void s.setPrefs({ briefOnWake: e.target.checked })} />
              <span>Read my brief when I come back to my Mac</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={s.prefs.autoUpdate} onChange={(e) => void s.setPrefs({ autoUpdate: e.target.checked })} />
              <span>Download updates automatically and install when I quit{s.update?.current ? ` · now ${s.update.current}` : ""}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={s.prefs.sounds} onChange={(e) => void s.setPrefs({ sounds: e.target.checked })} />
              <span>Interface sounds</span>
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── The built-in AI: a free model of your choice ─────────────── */

export function AiSettings() {
  const s = useStore();
  const [provider, setProvider] = useState<ProviderId | "">(s.ai.provider ?? "");
  const [model, setModel] = useState(s.ai.model);
  const [key, setKey] = useState("");
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setProvider(s.ai.provider ?? "");
    setModel(s.ai.model);
  }, [s.ai.provider, s.ai.model]);
  const info = provider ? PROVIDERS[provider] : null;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!isProvider(provider) && provider !== "") return;
    const m = model.trim() || (info?.model ?? "");
    if (provider && !MODEL_PATTERN.test(m)) return setNote({ text: "Model names use letters, numbers and . _ : / - only.", error: true });
    setBusy(true);
    try {
      await call("ai-config-set", { provider: provider || null, model: provider ? m : "", apiKey: key.trim() || undefined });
      setKey("");
      await s.refreshAi();
      setNote({ text: provider ? `${PROVIDERS[provider].label} set. Ask the orb anything.` : "Built-in AI turned off. NOSHX Core answers instead.", error: false });
    } catch (err) {
      setNote({ text: errorText(err), error: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel ai" aria-labelledby="ai-title">
      <div className="section-top">
        <div>
          <p className="eyebrow">Built-in AI</p>
          <h2 id="ai-title">A free model that does the work.</h2>
        </div>
        <span className="pill">{s.ai.ready && s.ai.provider ? `${PROVIDERS[s.ai.provider].label} · ${s.ai.model}` : "NOSHX Core only"}</span>
      </div>
      <p className="section-note">
        With a model set, every request goes to it with the Operator’s tools: your calendar, outreach, leads, drafts, NOSHX, the newsroom, and free web search (Wikipedia and DuckDuckGo) plus reading the pages it finds. Emails it reads are sent to the provider you pick; choose Ollama to keep everything on this Mac. It can show a reply draft but never sends mail.
      </p>
      <form className="ai-form" onSubmit={(e) => void save(e)}>
        <div>
          <label htmlFor="ai-provider">Provider</label>
          <select id="ai-provider" value={provider} onChange={(e) => { const p = e.target.value as ProviderId | ""; setProvider(p); setModel(p ? PROVIDERS[p].model : ""); }}>
            <option value="">Off · NOSHX Core only</option>
            {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => <option key={id} value={id}>{PROVIDERS[id].label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ai-model">Model</label>
          <input id="ai-model" value={model} onChange={(e) => setModel(e.target.value)} disabled={!provider} maxLength={100} spellCheck={false} autoComplete="off" />
        </div>
        {info?.key && (
          <div>
            <label htmlFor="ai-key">API key {s.ai.provider === provider && s.ai.hasKey ? "(saved · leave blank to keep)" : ""}</label>
            <input id="ai-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} maxLength={300} spellCheck={false} autoComplete="off" />
          </div>
        )}
        <button type="submit" className="button primary" disabled={busy}>Save</button>
      </form>
      {info && <p className="fine">{info.note}</p>}
      {note && <p className={`fine ${note.error ? "state-error" : ""}`} role="status">{note.text}</p>}
      <ActivityLog />
    </section>
  );
}

const OUTCOME: Record<string, string> = { done: "Done", asked: "Asked you", approved: "Approved", declined: "Declined", blocked: "Blocked", failed: "Failed" };

/** Every tool the AI used this session, newest first. */
function ActivityLog() {
  const v = useVoice();
  return (
    <div className="activity">
      <p className="eyebrow">Activity · this session</p>
      {v.activity.length === 0 ? (
        <p className="fine">Nothing yet. Every tool the Operator uses is listed here.</p>
      ) : (
        <ol>
          {v.activity.slice(0, 20).map((a, i) => (
            <li key={`${a.at.getTime()}-${i}`}>
              <time>{a.at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })}</time>
              <span className="activity-tool">{a.tool.replace(/_/g, " ")}</span>
              <span className="activity-detail">{a.detail}</span>
              <span className={`activity-outcome is-${a.outcome}`}>{OUTCOME[a.outcome]}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ── Updates ──────────────────────────────────────────────────── */

export function UpdateNotice() {
  const { update } = useStore();
  const [busy, setBusy] = useState(false);
  if (!update || update.state !== "ready" || !update.version) return null;
  return (
    <motion.p className="update-notice" role="status" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
      <span className="update-dot" aria-hidden="true" />
      Version {update.version} is ready{update.canInstall ? "" : " · move the app to Applications to install it"}.
      {update.canInstall && (
        <button type="button" className="text-button" disabled={busy} onClick={() => { setBusy(true); void call("update-install").catch(() => setBusy(false)); }}>
          Restart to update
        </button>
      )}
    </motion.p>
  );
}

/* ── Reply draft sheet ────────────────────────────────────────── */

export function DraftSheet() {
  const v = useVoice();
  const d = v.draft;
  const still = useReducedMotion();
  return (
    <AnimatePresence>
      {d && (
        <motion.div className="sheet-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={v.closeDraft}>
          <motion.div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-title"
            onClick={(e) => e.stopPropagation()}
            initial={still ? false : { y: -24, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -16, opacity: 0, scale: 0.98 }}
            transition={spring}
            onKeyDown={(e) => e.key === "Escape" && v.closeDraft()}
          >
            <p className="eyebrow">Reply draft · not sent</p>
            <h2 id="sheet-title">To {d.thread.from.name}</h2>
            <p className="fine">{d.to}</p>
            <label htmlFor="draft-subject">Subject</label>
            <input id="draft-subject" value={d.subject} onChange={(e) => v.editDraft({ subject: e.target.value.replace(/[\r\n]/g, " ") })} maxLength={300} />
            <label htmlFor="draft-body">Message</label>
            <textarea id="draft-body" value={d.body} onChange={(e) => v.editDraft({ body: e.target.value })} rows={9} maxLength={10000} autoFocus />
            {d.thread.snippet && (
              <blockquote className="sheet-quote">
                <span className="eyebrow">{d.thread.from.name} wrote{d.thread.date ? ` · ${d.thread.date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}</span>
                {d.thread.snippet}
              </blockquote>
            )}
            {d.error && <p className="fine state-error" role="alert">{d.error}</p>}
            {d.saved && <p className="fine" role="status">Saved in Gmail Drafts. Open Gmail to review and send it.</p>}
            <div className="sheet-actions">
              <button type="button" className="button" onClick={v.closeDraft}>{d.saved ? "Done" : "Cancel"}</button>
              <button type="button" className="button primary" onClick={() => void v.saveDraft()} disabled={d.saving || d.saved || !d.body.trim()}>
                {d.saving ? "Saving…" : d.saved ? "Saved" : "Save as Gmail draft"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
