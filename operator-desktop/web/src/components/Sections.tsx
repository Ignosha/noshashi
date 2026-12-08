import { CloudPreview } from "@/components/noshx/CloudPreview";
/*
 * The Operator's own sections, in the window's system: cards on the canvas,
 * SF Pro, drawn icons, telemetry teal for what can be acted on, and GO /
 * HOLD / NO-GO for state. Every figure shown is read from a real source; a
 * source that is not connected says so and says where to connect it.
 *
 *   Today          greeting, the conversation and composer, the day's cards
 *   LeadsLedger    pipeline by stage and outreach correspondence
 *   NewsSection    XRP headlines and NOSHASHI releases
 *   Accounts       Google, the brief and app preferences
 *   AiSettings     the built-in model and what it did this session
 *   UpdateNotice   a downloaded update, ready to install
 *   DraftSheet     a reply draft, saved to Gmail only on request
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
import { Approvals, Composer, Conversation } from "./Voice";
import { Icon, type IconName } from "./Icon";
import { MeetingPrep } from "./MeetingPrep";
import { XrplLive } from "./XrplLive";
import { openVoiceMode } from "./VoiceMode";
import { RevenueTargets, StripeKeyCard } from "./Revenue";

const spring = { type: "spring", stiffness: 380, damping: 32 } as const;
const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const day = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
const relative = (d: Date | null) => {
  if (!d) return "";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return day(d);
};
const open = (url: string) => void call("open-link", { url }).catch(() => undefined);
const greeting = (d: Date) => (d.getHours() < 5 ? "Working late" : d.getHours() < 12 ? "Good morning" : d.getHours() < 18 ? "Good afternoon" : "Good evening");

/** Scrolls to a section without touching the URL: the app trusts only the bare page. */
export function jump(id: string) {
  const el = document.getElementById(id === "today" ? "plus-today" : id);
  el?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function SectionHead({ id, title, note, children }: { id: string; title: string; note?: string; children?: ReactNode }) {
  return (
    <>
      <div className="section-head">
        <h2 className="section-title" id={id}>{title}</h2>
        {children && <div className="toolbar">{children}</div>}
      </div>
      {note && <p className="section-note">{note}</p>}
    </>
  );
}

/** A source that isn't connected: what is missing, and the way to connect it. */
function Unconnected({ what, to, action }: { what: string; to: string; action: string }) {
  return (
    <div className="unconnected">
      <p>{what}</p>
      <button type="button" className="text-button link-button" onClick={() => jump(to)}>
        {action}
        <Icon name="chevron" />
      </button>
    </div>
  );
}

function DayCard({ icon, title, className = "", action, children }: { icon: IconName; title: string; className?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <motion.article className={`card day-card ${className}`} variants={cardIn} transition={{ type: "spring", stiffness: 300, damping: 30 }}>
      <header className="day-card-head">
        <span className="day-card-icon"><Icon name={icon} /></span>
        <h3>{title}</h3>
        {action}
      </header>
      {children}
    </motion.article>
  );
}

/* ── Today ────────────────────────────────────────────────────── */

function NextMeeting({ meetings }: { meetings: Meeting[] }) {
  const upcoming = meetingsToday(meetings, new Date());
  const next = upcoming[0];
  if (!next) return <p className="day-empty">No meetings left today.</p>;
  return (
    <>
      <p className="figure">{time(next.start)}</p>
      <p className="day-title">{next.title}</p>
      <p className="fine">
        {next.attendees > 1 ? `${next.attendees} people` : "Just you"}
        {next.location ? ` · ${next.location}` : ""}
        {upcoming.length > 1 ? ` · ${upcoming.length - 1} more today` : ""}
      </p>
      {next.link && (
        <button type="button" className="button small day-action" onClick={() => open(next.link!)}>
          <Icon name="external" />Join call
        </button>
      )}
    </>
  );
}

function Waiting() {
  const s = useStore();
  const v = useVoice();
  if (s.threads.error) return <p className="day-empty state-error">{s.threads.error}</p>;
  if (!s.threads.value) return <p className="day-empty">{s.threads.loading ? "Reading Gmail…" : "Not read yet."}</p>;
  const waiting = awaitingReplies(s.threads.value);
  return (
    <>
      <p className="figure"><Count value={waiting.length} /></p>
      {waiting.length === 0 ? (
        <p className="fine">Every outreach reply is answered.</p>
      ) : (
        <ul className="mini-list">
          {waiting.slice(0, 3).map((t) => (
            <li key={t.id}>
              <span className="mini-name">{t.from.name}</span>
              <span className="mini-sub">{t.subject}</span>
              <button type="button" className="icon-button" aria-label={`Draft a reply to ${t.from.name}`} title="Draft a reply" onClick={() => v.startDraft(t)}>
                <Icon name="reply" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Headline() {
  const { news } = useStore();
  const items = news.value?.items ?? [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % Math.min(items.length, 5)), 10000);
    return () => clearInterval(t);
  }, [items.length]);
  const h = items[i % Math.max(1, items.length)];
  if (!h) return <p className="day-empty">{news.error ?? (news.loading ? "Reading headlines…" : "No headlines available.")}</p>;
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={h.url} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22 }}>
        <button type="button" className="headline" onClick={() => open(h.url)}>{h.title}</button>
        <p className="fine">{h.publisher} · {relative(h.at)}</p>
      </motion.div>
    </AnimatePresence>
  );
}

function Shipped() {
  const { updates } = useStore();
  const u = updates.value?.[0];
  if (!u) return <p className="day-empty">{updates.error ?? (updates.loading ? "Reading updates…" : "No updates available.")}</p>;
  return (
    <>
      <p className="day-title">{u.title}</p>
      <p className="fine clamp-3">{u.body}</p>
      <p className="fine">{u.kind}{u.at ? ` · ${day(u.at)}` : ""}</p>
    </>
  );
}

/** The greeting arrives word by word, rising out of a soft blur. */
function Greeting({ text }: { text: string }) {
  const still = useReducedMotion();
  return (
    <h1 className="greeting" id="today-title" aria-label={text}>
      {text.split(" ").map((w, i) => (
        <motion.span key={`${w}${i}`} className="word" aria-hidden="true" initial={still ? false : { opacity: 0, y: 10, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.6, delay: 0.08 + i * 0.09, ease: [0.22, 1, 0.36, 1] }}>
          {i ? ` ${w}` : w}
        </motion.span>
      ))}
    </h1>
  );
}

/** A figure that counts to its value when it first appears or changes. */
function Count({ value }: { value: number }) {
  const still = useReducedMotion();
  const [shown, setShown] = useState(still ? value : 0);
  useEffect(() => {
    if (still) return setShown(value);
    const from = shown;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 700);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(from + (value - from) * e));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, still]);
  return <>{shown}</>;
}

const cardIn = { hidden: { opacity: 0, y: 14, scale: 0.985 }, shown: { opacity: 1, y: 0, scale: 1 } };

export function Today() {
  const s = useStore();
  const v = useVoice();
  const still = useReducedMotion();
  const google = s.google?.connected;
  const now = new Date();
  return (
    <section className="today" aria-labelledby="today-title">
      <header className="today-head">
        <div>
          <p className="today-date">{now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
          <Greeting text={`${greeting(now)}.`} />
        </div>
        <div className="today-actions">
          <UpdateNotice />
          <button type="button" className="talk-button" onClick={(e) => openVoiceMode(e.currentTarget)}>
            <span className="talk-glow" aria-hidden="true" />
            <Icon name="waveform" />Talk
          </button>
        </div>
      </header>

      <motion.div className={`ask-panel is-${v.state}`} initial={still ? false : { opacity: 0, y: 16, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 30, delay: 0.12 }}>
        <span className="ask-ring" aria-hidden="true" />
        <span className="ask-bloom" aria-hidden="true" />
        <Conversation />
        <Approvals />
        <Composer />
        <CloudPreview />
      </motion.div>

      <MeetingPrep />
      <motion.div className="day-grid" initial={still ? false : "hidden"} animate="shown" transition={{ staggerChildren: 0.06, delayChildren: 0.25 }}>
        <DayCard icon="calendar" title="Next meeting">
          {!google ? <Unconnected what="Calendar is not connected." to="accounts" action="Connect Google" /> : s.meetings.error ? <p className="day-empty state-error">{s.meetings.error}</p> : <NextMeeting meetings={s.meetings.value ?? []} />}
        </DayCard>
        <DayCard icon="tray" title="Waiting on you">
          {!google ? <Unconnected what="Gmail is not connected." to="accounts" action="Connect Google" /> : <Waiting />}
        </DayCard>
        <DayCard icon="news" title="XRP headlines">
          <Headline />
        </DayCard>
        <DayCard icon="chart" title="Pipeline" className="span-2" action={s.desk ? <button type="button" className="text-button" onClick={() => jump("ledger")}>Open ledger</button> : undefined}>
          {s.desk ? <PipelineBar stages={s.desk.stages} /> : <Unconnected what="The hosted operator is not connected." to="connection-panel" action="Connect the desk" />}
        </DayCard>
        <DayCard icon="box" title="What shipped">
          <Shipped />
        </DayCard>
        <DayCard icon="card" title="Revenue target" className="span-3">
          <RevenueTargets />
        </DayCard>
        <DayCard icon="globe" title="XRP Ledger · live" className="span-3">
          <XrplLive native={s.native} />
        </DayCard>
      </motion.div>
    </section>
  );
}

/* ── Leads ledger ─────────────────────────────────────────────── */

function CorrespondenceRow({ t }: { t: Thread }) {
  const v = useVoice();
  return (
    <tr>
      <td className="col-date">{t.date ? day(t.date) : ""}</td>
      <td>
        <span className="cell-main">{t.from.name}</span>
        <span className="cell-sub">{t.from.domain}</span>
      </td>
      <td className="col-subject">
        <span className="cell-main">{t.subject}</span>
        <span className="cell-sub">{t.snippet}</span>
      </td>
      <td>
        <span className={`pill ${t.awaitingYou ? "pill-hold" : "pill-go"}`}>{t.awaitingYou ? "Awaiting you" : "You replied"}</span>
      </td>
      <td className="col-actions">
        <button type="button" className="icon-button" title="Read aloud" aria-label={`Read ${t.from.name}'s message aloud`} onClick={() => void v.readThread(t)}>
          <Icon name="speaker" />
        </button>
        <button type="button" className="icon-button" title="Draft a reply" aria-label={`Draft a reply to ${t.from.name}`} onClick={() => v.startDraft(t)}>
          <Icon name="reply" />
        </button>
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
    <section id="ledger" aria-labelledby="ledger-title">
      <SectionHead id="ledger-title" title="Leads ledger" note="Pipeline stages are the hosted operator’s records. Correspondence is read from Gmail on this Mac, from threads you started or replied to. Neither proves buyer intent.">
        <button type="button" className="button" onClick={() => void s.loadThreads()} disabled={!s.google?.connected || s.threads.loading}>
          <Icon name="refresh" />
          {s.threads.loading ? "Reading Gmail…" : "Refresh Gmail"}
        </button>
      </SectionHead>

      <div className="ledger-grid">
        <article className="card" aria-labelledby="stages-title">
          <div className="card-head">
            <h2 id="stages-title">By stage</h2>
            {stages.length > 0 && <span className="pill">{total} recorded</span>}
          </div>
          {stages.length === 0 ? (
            <Unconnected what="Pipeline counts appear once the hosted operator is connected." to="connection-panel" action="Connect the desk" />
          ) : (
            <ul className="stage-rows">
              {stages.map((x) => (
                <li key={x.id}>
                  <span className="stage-name">{x.name}</span>
                  <span className="stage-meter" aria-hidden="true">
                    <motion.i initial={false} animate={{ width: `${total ? (x.count / total) * 100 : 0}%` }} transition={spring} />
                  </span>
                  <span className="stage-count">{x.count}</span>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="card" aria-labelledby="corr-title">
          <div className="card-head">
            <h2 id="corr-title">Correspondence</h2>
            {s.threads.at && <span className="fine">Read {dateLabel(s.threads.at.toISOString())}</span>}
          </div>
          {!s.google?.connected ? (
            <Unconnected what="Outreach correspondence appears once Gmail is connected." to="accounts" action="Connect Google" />
          ) : s.threads.error ? (
            <p className="empty state-error">{s.threads.error}</p>
          ) : outreach.length === 0 ? (
            <p className="empty">{s.threads.loading ? "Reading Gmail…" : "No outreach conversations in the last 14 days."}</p>
          ) : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Outreach correspondence">
              <table className="corr-table">
                <thead>
                  <tr><th scope="col">Date</th><th scope="col">Correspondent</th><th scope="col">Subject</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr>
                </thead>
                <tbody>
                  {outreach.map((t) => <CorrespondenceRow key={t.id} t={t} />)}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}

/* ── News and NOSHASHI updates ────────────────────────────────── */

export function NewsSection() {
  const { news, updates, loadFeeds } = useStore();
  return (
    <section id="news" aria-labelledby="news-title">
      <SectionHead id="news-title" title="News & updates">
        <button type="button" className="button" onClick={() => void loadFeeds()} disabled={news.loading || updates.loading}>
          <Icon name="refresh" />Refresh
        </button>
      </SectionHead>
      <div className="two-column">
        <article className="card" aria-labelledby="headlines-title">
          <div className="card-head"><h2 id="headlines-title"><Icon name="news" className="head-icon" />XRP headlines</h2></div>
          {news.value?.items.length ? (
            <ul className="feed">
              {news.value.items.slice(0, 8).map((h) => (
                <li key={h.url}>
                  <button type="button" className="feed-link" onClick={() => open(h.url)}>
                    <span>{h.title}</span>
                    <Icon name="external" />
                  </button>
                  <span className="fine">{h.publisher} · {relative(h.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">{news.error ?? (news.loading ? "Reading headlines…" : "No headlines available.")}</p>
          )}
        </article>
        <article className="card" aria-labelledby="shipped-title">
          <div className="card-head"><h2 id="shipped-title"><Icon name="box" className="head-icon" />What shipped</h2></div>
          {updates.value?.length ? (
            <ul className="feed">
              {updates.value.slice(0, 6).map((u) => (
                <li key={`${u.title}${u.at?.getTime()}`}>
                  {u.url ? (
                    <button type="button" className="feed-link" onClick={() => open(u.url!)}>
                      <span>{u.title}</span>
                      <Icon name="external" />
                    </button>
                  ) : (
                    <span className="feed-link">{u.title}</span>
                  )}
                  <span className="fine">{u.kind}{u.at ? ` · ${day(u.at)}` : ""}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">{updates.error ?? (updates.loading ? "Reading updates…" : "No updates available.")}</p>
          )}
        </article>
      </div>
    </section>
  );
}

/* ── Voice & accounts ─────────────────────────────────────────── */

function Switch({ checked, onChange, label, detail }: { checked: boolean; onChange: (v: boolean) => void; label: string; detail?: string }) {
  return (
    <label className="switch-row">
      <span className="switch-text">
        <span>{label}</span>
        {detail && <span className="fine">{detail}</span>}
      </span>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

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
  const signIn = async () => {
    setBusy(true);
    setNote({ text: "Finish signing in in your browser. This window waits up to five minutes.", error: false });
    try {
      const g = (await call("google-signin", {}, 320000)) as { email?: string };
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
    <section id="accounts" aria-labelledby="accounts-title">
      <SectionHead id="accounts-title" title="Voice & accounts" />
      <div className="two-column">
        <article className="card" aria-labelledby="google-title">
          <div className="card-head">
            <h2 id="google-title"><Icon name="calendar" className="head-icon" />Google</h2>
            <span className={`pill ${s.google?.connected ? "pill-go" : ""}`}>{s.google?.connected ? s.google.email ?? "Connected" : "Not connected"}</span>
          </div>
          <p className="section-note">Reads today’s calendar and your outreach threads with Google’s read-only scopes, and can save a reply as a Gmail draft. It never sends mail. Sign-in happens in your browser; the tokens stay in this Mac’s Keychain.</p>
          {s.google?.connected ? (
            <button type="button" className="button" onClick={() => void disconnect()} disabled={busy}>Disconnect Google</button>
          ) : s.google?.builtIn ? (
            <div className="signin">
              <button type="button" className="button primary signin-button" onClick={() => void signIn()} disabled={busy || !s.native}>
                <Icon name="lock" />Sign in with Google
              </button>
              <p className="fine">Opens your browser. Pick your account and allow Calendar and Gmail; nothing is sent from your mail.</p>
            </div>
          ) : (
            <form onSubmit={(e) => void connect(e)} className="form-stack">
              <div>
                <label htmlFor="google-client">OAuth client ID</label>
                <input id="google-client" value={clientId} onChange={(e) => setClientId(e.target.value)} required maxLength={200} pattern="[0-9]+-[A-Za-z0-9_]+\.apps\.googleusercontent\.com" autoComplete="off" spellCheck={false} placeholder="…apps.googleusercontent.com" />
              </div>
              <div>
                <label htmlFor="google-secret">Client secret</label>
                <input id="google-secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} required maxLength={200} autoComplete="off" spellCheck={false} />
              </div>
              <button type="submit" className="button primary" disabled={busy || !s.native}>
                <Icon name="external" />Connect in browser
              </button>
            </form>
          )}
          {note && <p className={`fine form-note ${note.error ? "state-error" : ""}`} role="status">{note.text}</p>}
          {!s.google?.builtIn && <details className="setup">
            <summary>One-time Google setup (free)</summary>
            <ol>
              <li>In Google Cloud Console, create a project and enable the Gmail API and the Google Calendar API.</li>
              <li>OAuth consent screen: External, and add yourself as a test user.</li>
              <li>Credentials → Create OAuth client ID → Desktop app. Paste its client ID and secret here.</li>
            </ol>
            <p className="fine">While the consent screen is in Testing, Google asks you to sign in again every 7 days.</p>
          </details>}
        </article>
        <article className="card" aria-labelledby="prefs-title">
          <div className="card-head"><h2 id="prefs-title"><Icon name="gear" className="head-icon" />Preferences</h2></div>
          <div className="switch-list">
            <Switch checked={s.prefs.briefOnWake} onChange={(v) => void s.setPrefs({ briefOnWake: v })} label="Read my brief when I come back" detail="When the Mac wakes and a brief hasn’t been read in the last hours." />
            <Switch checked={s.prefs.autoUpdate} onChange={(v) => void s.setPrefs({ autoUpdate: v })} label="Update automatically" detail={`Downloads new versions and installs when you quit${s.update?.current ? ` · this is ${s.update.current}` : ""}.`} />
            <Switch checked={s.prefs.sounds} onChange={(v) => void s.setPrefs({ sounds: v })} label="Interface sounds" />
          </div>
        </article>
      </div>
      <StripeKeyCard />
      <AiSettings />
    </section>
  );
}

/* ── The built-in AI ──────────────────────────────────────────── */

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
      setNote({ text: provider ? `${PROVIDERS[provider].label} set. Ask the Operator anything.` : "Built-in AI turned off. NOSHX Core answers instead.", error: false });
    } catch (err) {
      setNote({ text: errorText(err), error: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="card ai-card" aria-labelledby="ai-title">
      <div className="card-head">
        <h2 id="ai-title"><Icon name="sparkle" className="head-icon" />Built-in AI</h2>
        <span className={`pill ${s.ai.ready ? "pill-go" : ""}`}>{s.ai.ready && s.ai.provider ? `${PROVIDERS[s.ai.provider].label} · ${s.ai.model}` : "NOSHX Core only"}</span>
      </div>
      <p className="section-note">With a model set, requests go to it with the Operator’s tools: calendar, outreach, leads, drafts, NOSHX, the newsroom, and free web search. Emails it reads are sent to the provider you pick; choose Ollama to keep everything on this Mac. It can prepare a reply draft but never sends mail.</p>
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
            <label htmlFor="ai-key">API key{s.ai.provider === provider && s.ai.hasKey ? " · saved" : ""}</label>
            <input id="ai-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} maxLength={300} spellCheck={false} autoComplete="off" placeholder={s.ai.provider === provider && s.ai.hasKey ? "Leave blank to keep" : ""} />
          </div>
        )}
        <button type="submit" className="button primary" disabled={busy || !s.native}>Save</button>
      </form>
      {info && <p className="fine form-note">{info.note}</p>}
      {note && <p className={`fine form-note ${note.error ? "state-error" : ""}`} role="status">{note.text}</p>}
      <ActivityLog />
    </article>
  );
}

const OUTCOME: Record<string, string> = { done: "Done", asked: "Asked you", approved: "Approved", declined: "Declined", blocked: "Blocked", failed: "Failed" };

/** Every tool the AI used this session, newest first. */
function ActivityLog() {
  const v = useVoice();
  return (
    <div className="activity">
      <h3 className="activity-title">Activity this session</h3>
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
    <motion.div className="update-notice" role="status" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
      <span className="update-dot" aria-hidden="true" />
      <span>Version {update.version} is ready{update.canInstall ? "" : " · move the app to Applications to install it"}</span>
      {update.canInstall && (
        <button type="button" className="button small primary" disabled={busy} onClick={() => { setBusy(true); void call("update-install").catch(() => setBusy(false)); }}>
          Restart to update
        </button>
      )}
    </motion.div>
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
        <motion.div className="sheet-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={v.closeDraft}>
          <motion.div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-title"
            onMouseDown={(e) => e.stopPropagation()}
            initial={still ? false : { y: -18, opacity: 0, scale: 0.985 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -12, opacity: 0, scale: 0.985 }}
            transition={spring}
            onKeyDown={(e) => e.key === "Escape" && v.closeDraft()}
          >
            <header className="sheet-head">
              <h2 id="sheet-title">Reply to {d.thread.from.name}</h2>
              <span className="pill pill-hold">Not sent</span>
            </header>
            <p className="fine">{d.to}</p>
            <label htmlFor="draft-subject">Subject</label>
            <input id="draft-subject" value={d.subject} onChange={(e) => v.editDraft({ subject: e.target.value.replace(/[\r\n]/g, " ") })} maxLength={300} />
            <label htmlFor="draft-body">Message</label>
            <textarea id="draft-body" value={d.body} onChange={(e) => v.editDraft({ body: e.target.value })} rows={9} maxLength={10000} autoFocus />
            {d.thread.snippet && (
              <blockquote className="sheet-quote">
                <span className="fine">{d.thread.from.name} wrote{d.thread.date ? ` on ${day(d.thread.date)}` : ""}</span>
                <span>{d.thread.snippet}</span>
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
