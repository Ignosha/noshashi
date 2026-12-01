/*
 * The menu bar panel: the desk in a glance. The voice, the next meeting,
 * who is waiting on a reply, the pipeline and the latest headline.
 *
 * This page stays loaded while the app runs, so it is the one that reads
 * the brief aloud when the Mac wakes (handlesBrief).
 */
import { createRoot } from "react-dom/client";
import { MotionConfig, motion } from "framer-motion";
import { call, dispatchEvent, receive } from "./bridge";
import { awaitingReplies, meetingsToday } from "./brief";
import { StoreProvider, useStore } from "./store";
import { VoiceProvider, useVoice } from "./voice";
import { DraftSheet, UpdateNotice } from "./components/Sections";
import { PipelineBar } from "./components/Pipeline";
import { VoicePanel } from "./components/Voice";

const w = window as unknown as Record<string, unknown>;
w.operatorReceive = receive;
w.operatorEvent = dispatchEvent;

const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function Panel() {
  const s = useStore();
  const v = useVoice();
  const google = s.google?.connected;
  const meetings = s.meetings.value ? meetingsToday(s.meetings.value, new Date()) : [];
  const waiting = s.threads.value ? awaitingReplies(s.threads.value) : [];
  const headline = s.news.value?.items[0];
  return (
    <div className="mb">
      <header className="mb-head">
        <span className="mb-brand">NOSHASHI<span className="brand-sub">Operator</span></span>
        <span className="mb-date">{new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
      </header>
      <VoicePanel compact />
      <section className="mb-block" aria-labelledby="mb-meet">
        <p className="eyebrow" id="mb-meet">Meetings today</p>
        {!google ? <p className="fine">Connect Google in the Operator window.</p> : meetings.length === 0 ? <p className="fine">Nothing left today.</p> : (
          <ul className="mb-list">
            {meetings.slice(0, 3).map((m) => (
              <li key={m.id}><span className="mb-time">{time(m.start)}</span><span className="mb-text">{m.title}</span></li>
            ))}
          </ul>
        )}
      </section>
      <section className="mb-block" aria-labelledby="mb-wait">
        <p className="eyebrow" id="mb-wait">Waiting on you{google ? ` · ${waiting.length}` : ""}</p>
        {google && waiting.length === 0 && <p className="fine">Outreach replies are answered.</p>}
        <ul className="mb-list">
          {waiting.slice(0, 4).map((t) => (
            <motion.li key={t.id} layout="position">
              <span className="mb-text"><strong>{t.from.name}</strong> {t.subject}</span>
              <span className="mb-row-actions">
                <button type="button" className="text-button" onClick={() => void v.readThread(t)} aria-label={`Read ${t.from.name}'s message aloud`}>Read</button>
                <button type="button" className="text-button" onClick={() => v.startDraft(t)} aria-label={`Draft a reply to ${t.from.name}`}>Reply</button>
              </span>
            </motion.li>
          ))}
        </ul>
      </section>
      {s.desk && (
        <section className="mb-block">
          <p className="eyebrow">Pipeline</p>
          <PipelineBar stages={s.desk.stages} />
        </section>
      )}
      {headline && (
        <section className="mb-block">
          <p className="eyebrow">{headline.publisher}</p>
          <button type="button" className="feed-link" onClick={() => void call("open-link", { url: headline.url }).catch(() => undefined)}>{headline.title}</button>
        </section>
      )}
      <UpdateNotice />
      <footer className="mb-foot">
        <button type="button" className="text-button" onClick={() => void call("show-main-window").catch(() => undefined)}>Open Operator desk</button>
      </footer>
    </div>
  );
}

const root = document.getElementById("menubar");
if (root)
  createRoot(root).render(
    <MotionConfig reducedMotion="user">
      <StoreProvider readsDesk>
        <VoiceProvider handlesBrief>
          <Panel />
          <DraftSheet />
        </VoiceProvider>
      </StoreProvider>
    </MotionConfig>
  );
